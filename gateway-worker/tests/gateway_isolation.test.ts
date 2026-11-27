import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { b64UrlEncode, sha256B64Url } from "../src/crypto.ts";
import { GatewayHubCore, HttpError } from "../src/hub_core.ts";
import workerDefault, { GatewayHubDO } from "../src/index.ts";
import { parseGatewayConfig, type SqlCursorLike, type SqlStorageLike } from "../src/types.ts";

function makeSqliteAdapter(): SqlStorageLike {
  const db = new DatabaseSync(":memory:");
  return {
    exec(query: string, ...bindings: unknown[]): SqlCursorLike {
      const trimmed = query.trim();
      const upper = trimmed.toUpperCase();
      if (upper.startsWith("SELECT") || /\bRETURNING\b/.test(upper)) {
        const stmt = db.prepare(trimmed);
        const rows = stmt.all(...(bindings as never[])) as Record<string, unknown>[];
        return {
          toArray: () => rows,
          one: () => rows[0] ?? {},
        };
      }
      if (bindings.length > 0) {
        db.prepare(trimmed).run(...(bindings as never[]));
      } else {
        db.exec(trimmed);
      }
      return { toArray: () => [] };
    },
  };
}

async function generateEd25519Identity() {
  const kp = (await webcrypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  const rawPub = new Uint8Array(await webcrypto.subtle.exportKey("raw", kp.publicKey));
  return {
    publicKeyB64: b64UrlEncode(rawPub),
    async sign(message: string): Promise<string> {
      const sig = await webcrypto.subtle.sign("Ed25519", kp.privateKey, new TextEncoder().encode(message));
      return b64UrlEncode(new Uint8Array(sig));
    },
  };
}

async function registerAndPair(
  hub: GatewayHubCore,
  deviceId: string,
  label: string,
  correlationId: string,
) {
  const id = await generateEd25519Identity();
  const ch = hub.createChallenge(deviceId);
  const sig = await id.sign(`mcp-zf-register:${deviceId}:${ch.nonce}`);
  const reg = await hub.registerDevice(
    { device_id: deviceId, public_key_b64: id.publicKeyB64, nonce: ch.nonce, signature_b64: sig, label },
    correlationId,
  );
  const pairing = await hub.createPairingCode(deviceId, reg.relay_ticket, 300, correlationId);
  const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
  const dcr = hub.registerClient([redirectUri], "ChatGPT");
  const verifier = "pkce_verifier_sample_0123456789abcdefghijklmnopqrstuvwxyz";
  const challenge = await sha256B64Url(verifier);
  const auth = await hub.authorizeWithPairingCode(
    {
      client_id: dcr.client_id,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      pairing_code: pairing.code,
    },
    correlationId,
  );
  const tokens = await hub.exchangeToken(
    {
      grant_type: "authorization_code",
      code: auth.code,
      client_id: dcr.client_id,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    },
    correlationId,
  );
  return { id, reg, pairing, dcr, redirectUri, verifier, challenge, auth, tokens };
}

test("P2-M1 isolation: foreign user/device, replay, expiry, brute-force lock, revoke, traversal, rate & concurrency limits, audit hygiene", async () => {
  let now = 1_700_000_000_000;
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "test",
    HMAC_SECRET: "unit-test-hmac-secret-32-bytes-minimum",
    PAIRING_TTL_SECONDS: "300",
    PAIRING_MAX_ATTEMPTS: "3",
    RELAY_TICKET_TTL_SECONDS: "600",
    MAX_BODY_BYTES: "4096",
    MAX_READ_BYTES: "320",
    RATE_LIMIT_IP_PER_MIN: "50",
    RATE_LIMIT_USER_PER_MIN: "11",
    RATE_LIMIT_DEVICE_PER_MIN: "11",
    MAX_CONCURRENT_PER_USER: "1",
    MAX_CONCURRENT_PER_DEVICE: "1",
  });
  const hub = new GatewayHubCore(sql, config, () => now);

  // 1. Pair User A <-> Device A and User B <-> Device B
  const devA = await registerAndPair(hub, "dev_a", "Laptop A", "corr_setup_a");
  const devB = await registerAndPair(hub, "dev_b", "Laptop B", "corr_setup_b");
  assert.notEqual(devA.auth.user_id, devB.auth.user_id);

  // 2. Foreign device cannot hijack Device A with a different Ed25519 key
  const attackerId = await generateEd25519Identity();
  const chAtt = hub.createChallenge("dev_a");
  const sigAtt = await attackerId.sign(`mcp-zf-register:dev_a:${chAtt.nonce}`);
  await assert.rejects(
    () =>
      hub.registerDevice(
        { device_id: "dev_a", public_key_b64: attackerId.publicKeyB64, nonce: chAtt.nonce, signature_b64: sigAtt },
        "corr_hijack",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === "device_key_mismatch",
  );

  // 3. Pairing code replay & OAuth auth code replay are rejected
  await assert.rejects(
    () =>
      hub.authorizeWithPairingCode(
        {
          client_id: devA.dcr.client_id,
          redirect_uri: devA.redirectUri,
          code_challenge: devA.challenge,
          code_challenge_method: "S256",
          pairing_code: devA.pairing.code,
        },
        "corr_replay_pair",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "pairing_used",
  );
  await assert.rejects(
    () =>
      hub.exchangeToken(
        {
          grant_type: "authorization_code",
          code: devA.auth.code,
          client_id: devA.dcr.client_id,
          redirect_uri: devA.redirectUri,
          code_verifier: devA.verifier,
        },
        "corr_replay_authcode",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "invalid_grant",
  );

  // 4. Expired pairing code is rejected, and brute-force pairing attempts lock out caller IP
  const expCode = await hub.createPairingCode("dev_a", devA.reg.relay_ticket, 30, "corr_exp_issue");
  now += 31_000;
  await assert.rejects(
    () =>
      hub.authorizeWithPairingCode(
        {
          client_id: devA.dcr.client_id,
          redirect_uri: devA.redirectUri,
          code_challenge: devA.challenge,
          code_challenge_method: "S256",
          pairing_code: expCode.code,
        },
        "corr_exp_use",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "pairing_expired",
  );

  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(
      () =>
        hub.authorizeWithPairingCode(
          {
            client_id: devA.dcr.client_id,
            redirect_uri: devA.redirectUri,
            code_challenge: devA.challenge,
            code_challenge_method: "S256",
            pairing_code: "BBBBCCCCDDDD",
          },
          `corr_bf_${i}`,
          "198.51.100.42",
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "invalid_pairing_code",
    );
  }
  await assert.rejects(
    () =>
      hub.authorizeWithPairingCode(
        {
          client_id: devA.dcr.client_id,
          redirect_uri: devA.redirectUri,
          code_challenge: devA.challenge,
          code_challenge_method: "S256",
          pairing_code: "BBBBCCCCDDDD",
        },
        "corr_bf_locked",
        "198.51.100.42",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 429 && err.code === "pairing_locked",
  );

  // 5. Cross-tenant checks: foreign user/device cannot steal or answer Device A's command
  const grantA = await hub.verifyAccessToken(devA.tokens.access_token, "corr_verify_a");
  const grantB = await hub.verifyAccessToken(devB.tokens.access_token, "corr_verify_b");
  assert.equal(grantA.device_id, "dev_a");
  assert.equal(grantB.device_id, "dev_b");

  // Smuggled device_id in tool arguments is rejected
  const smuggleRes = await hub.handleMcpRpc(
    grantB,
    {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "read_file", arguments: { path: "README.md", device_id: "dev_a" } },
    },
    "203.0.113.20",
    "corr_smuggle",
    500,
  );
  assert.equal((smuggleRes?.result as Record<string, unknown>).isError, true);

  // Concurrency limit: second concurrent command for Device A is rejected with 429 concurrency_limit_exceeded
  const readPromise = hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_file", arguments: { path: "README.md" } } },
    "203.0.113.10",
    "corr_read_a",
    2000,
  );
  await new Promise((r) => setTimeout(r, 10));

  await assert.rejects(
    () =>
      hub.handleMcpRpc(
        grantA,
        { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "list_files", arguments: { path: "." } } },
        "203.0.113.10",
        "corr_concurrent",
        500,
      ),
    (err: unknown) => err instanceof HttpError && err.status === 429 && err.code === "concurrency_limit_exceeded",
  );

  const polledA = await hub.pollPendingCommand("dev_a", devA.reg.relay_ticket);
  assert.ok(polledA);
  assert.equal(polledA.tool_name, "read_file");

  // Foreign Device B tries to respond to Device A's command -> 403
  await assert.rejects(
    () =>
      hub.submitCommandResult(
        "dev_b",
        devB.reg.relay_ticket,
        polledA.cmd_id,
        { ok: true, result: { content: "spoofed" } },
        "corr_spoof",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === "foreign_device",
  );

  // Legitimate Device A responds
  const secretMarker = "SAMPLE_CONTENT_NEVER_LOGGED_88421";
  await hub.submitCommandResult(
    "dev_a",
    devA.reg.relay_ticket,
    polledA.cmd_id,
    { ok: true, result: { content: secretMarker } },
    "corr_resp_a",
  );
  const readResult = await readPromise;
  const resObj = readResult?.result as Record<string, unknown>;
  assert.equal(resObj.isError, false);
  assert.equal((resObj.structuredContent as Record<string, unknown>).content, secretMarker);

  // 6. Traversal, secret files, and write tools are blocked
  for (const unsafePath of ["../.env", "..\\secret.txt", "/etc/passwd", "C:\\Windows\\win.ini", ".git/config", "certs/server.key"]) {
    const travRes = await hub.handleMcpRpc(
      grantA,
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_file", arguments: { path: unsafePath } } },
      "203.0.113.10",
      "corr_trav",
      500,
    );
    assert.equal((travRes?.result as Record<string, unknown>).isError, true, `Path should be blocked: ${unsafePath}`);
  }

  const writeRes = await hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "write_file", arguments: { path: "x.txt", content: "bad" } } },
    "203.0.113.10",
    "corr_write",
    500,
  );
  assert.equal((writeRes?.result as Record<string, unknown>).isError, true);
  assert.ok(String(((writeRes?.result as Record<string, unknown>).content as Array<Record<string, unknown>>)[0].text).includes("local desktop approval"));

  // 7. Oversized read_file/list_files response is blocked by MAX_READ_BYTES (320 bytes)
  const bigRead = hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_files", arguments: { path: "." } } },
    "203.0.113.10",
    "corr_big",
    2000,
  );
  await new Promise((r) => setTimeout(r, 10));
  const polledBig = await hub.pollPendingCommand("dev_a", devA.reg.relay_ticket);
  assert.ok(polledBig);
  await hub.submitCommandResult(
    "dev_a",
    devA.reg.relay_ticket,
    polledBig.cmd_id,
    { ok: true, result: { content: "X".repeat(1500) } },
    "corr_big_resp",
  );
  const bigRes = await bigRead;
  assert.equal((bigRes?.result as Record<string, unknown>).isError, true);

  // 8. Rate limit kicks in after 10 user/device calls in the same minute, then resets after 60s
  await hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 5, method: "tools/list" }, "203.0.113.10", "corr_rl1", 500);
  await assert.rejects(
    () => hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 6, method: "tools/list" }, "203.0.113.10", "corr_rl2", 500),
    (err: unknown) => err instanceof HttpError && err.status === 429 && err.code === "rate_limit_exceeded",
  );
  now += 61_000;
  const afterWindow = await hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 7, method: "ping" }, "203.0.113.10", "corr_after_rl", 500);
  assert.deepEqual(afterWindow, { jsonrpc: "2.0", id: 7, result: {} });

  // 9. Relay ticket expiry + access token expiry + refresh token reuse family revocation
  const rotatedB = await hub.exchangeToken(
    { grant_type: "refresh_token", refresh_token: devB.tokens.refresh_token, client_id: devB.dcr.client_id },
    "corr_rot_b",
  );
  // Reusing old rotated refresh_token revokes the newly issued family!
  await assert.rejects(
    () =>
      hub.exchangeToken(
        { grant_type: "refresh_token", refresh_token: devB.tokens.refresh_token, client_id: devB.dcr.client_id },
        "corr_reuse_b",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "invalid_grant",
  );
  await assert.rejects(
    () => hub.verifyAccessToken(rotatedB.access_token, "corr_after_reuse_b"),
    (err: unknown) => err instanceof HttpError && err.status === 401 && err.code === "token_revoked",
  );

  // Advance past relayTicketTtlSeconds (600s) and access token TTL (3600s)
  now += 3_700_000;
  await assert.rejects(
    () => hub.authenticateDevice("dev_a", devA.reg.relay_ticket),
    (err: unknown) => err instanceof HttpError && err.status === 401 && err.code === "ticket_expired",
  );
  await assert.rejects(
    () => hub.verifyAccessToken(devA.tokens.access_token, "corr_exp_tok"),
    (err: unknown) => err instanceof HttpError && err.status === 401 && err.code === "token_expired",
  );

  // Re-register Device A with fresh challenge to test explicit disconnectDevice revocation
  const chA2 = hub.createChallenge("dev_a");
  const sigA2 = await devA.id.sign(`mcp-zf-register:dev_a:${chA2.nonce}`);
  const regA2 = await hub.registerDevice(
    { device_id: "dev_a", public_key_b64: devA.id.publicKeyB64, nonce: chA2.nonce, signature_b64: sigA2, label: "Laptop A" },
    "corr_rereg_a",
  );
  await hub.disconnectDevice("dev_a", regA2.relay_ticket, "corr_disc_a");
  await assert.rejects(
    () => hub.authenticateDevice("dev_a", regA2.relay_ticket),
    (err: unknown) => err instanceof HttpError && err.status === 401 && err.code === "device_revoked",
  );

  // 10. Explicit audit hygiene: tool names, user_id, device_id, decision, http_status, correlation_id present; no secrets/content/paths
  const audits = hub.listAuditRecords(100);
  const serialized = JSON.stringify(audits);
  assert.ok(
    audits.some(
      (r) =>
        r.tool_name === "read_file" &&
        r.correlation_id === "corr_read_a" &&
        r.decision === "allow" &&
        r.http_status === 200 &&
        r.user_id === devA.auth.user_id &&
        r.device_id === "dev_a",
    ),
  );
  assert.ok(audits.some((r) => r.tool_name === "list_files" && r.correlation_id === "corr_big"));
  assert.ok(audits.some((r) => r.tool_name === "write_file" && r.decision === "deny" && r.http_status === 403));
  assert.ok(audits.some((r) => r.decision === "rate_limit" && r.http_status === 429));
  for (const forbidden of [
    secretMarker,
    "README.md",
    "../.env",
    devA.pairing.code,
    devA.tokens.access_token,
    devA.reg.relay_ticket,
    regA2.relay_ticket,
  ]) {
    assert.equal(serialized.includes(forbidden), false, `Audit log leaked sensitive value: ${forbidden}`);
  }
});

test("P2-M1 HTTP boundary, fail-closed prod secret, redirect allowlist, OAuth HTML/CSRF, and edge rate limiter", async () => {
  // 1. Production mode MUST fail closed without HMAC_SECRET
  assert.throws(() => parseGatewayConfig({ ENVIRONMENT: "production" }), /gateway_misconfigured/);

  // 2. Edge IP limiter in default fetch short-circuits before DO invocation
  const limitedResp = await workerDefault.fetch(
    new Request("https://gw.example/healthz"),
    {
      GATEWAY_DO: {} as DurableObjectNamespace,
      EDGE_IP_LIMITER: { limit: async () => ({ success: false }) },
    },
  );
  assert.equal(limitedResp.status, 429);
  assert.equal(limitedResp.headers.get("retry-after"), "60");

  // 3. Untrusted origin, missing bearer, oversized body, redirect allowlist, and GET /oauth/authorize CSRF
  const sql = makeSqliteAdapter();
  const fakeCtx = {
    storage: { sql },
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
  } as unknown as DurableObjectState;
  const doInstance = new GatewayHubDO(fakeCtx, {
    GATEWAY_DO: {} as DurableObjectNamespace,
    ENVIRONMENT: "production",
    HMAC_SECRET: "prod-test-secret-with-at-least-32-characters",
    MAX_BODY_BYTES: "1024",
    ALLOWED_ORIGINS: "https://chatgpt.com",
  });

  const badOrigin = await doInstance.fetch(
    new Request("https://gw.example/mcp", {
      method: "POST",
      headers: { Origin: "https://evil.example", Authorization: "Bearer dummy" },
      body: "{}",
    }),
  );
  assert.equal(badOrigin.status, 403);

  const noAuth = await doInstance.fetch(new Request("https://gw.example/mcp", { method: "POST", body: "{}" }));
  assert.equal(noAuth.status, 401);
  assert.ok(noAuth.headers.get("www-authenticate")?.includes("oauth-protected-resource"));

  const oversized = await doInstance.fetch(
    new Request("https://gw.example/relay/challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: "x".repeat(1500) }),
    }),
  );
  assert.equal(oversized.status, 413);

  // Untrusted redirect URI in DCR is rejected in production
  const badRedirect = await doInstance.fetch(
    new Request("https://gw.example/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://evil.example/cb"] }),
    }),
  );
  assert.equal(badRedirect.status, 400);

  // Valid ChatGPT redirect URI succeeds and GET /oauth/authorize renders CSRF-protected consent form
  const goodDcrResp = await doInstance.fetch(
    new Request("https://gw.example/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"] }),
    }),
  );
  assert.equal(goodDcrResp.status, 201);
  const goodDcr = (await goodDcrResp.json()) as { client_id: string };
  const challenge = await sha256B64Url("pkce_verifier_sample_0123456789abcdefghijklmnopqrstuvwxyz");
  const authGet = await doInstance.fetch(
    new Request(
      `https://gw.example/oauth/authorize?response_type=code&client_id=${encodeURIComponent(goodDcr.client_id)}&redirect_uri=${encodeURIComponent("https://chatgpt.com/connector_platform_oauth_redirect")}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`,
      { method: "GET" },
    ),
  );
  assert.equal(authGet.status, 200);
  const html = await authGet.text();
  assert.ok(html.includes('name="csrf_token"'));
  assert.equal(authGet.headers.get("x-frame-options"), "DENY");
});

test("P2-M1 WebSocket Hibernation push callback delivers command immediately", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "test",
    HMAC_SECRET: "unit-test-hmac-secret-32-bytes-minimum",
  });
  const pushed: Array<{ deviceId: string; cmdId: string }> = [];
  let hub!: GatewayHubCore;
  hub = new GatewayHubCore(sql, config, () => 1_700_000_000_000, (deviceId, cmd) => {
    pushed.push({ deviceId, cmdId: cmd.cmd_id });
    return true;
  });

  const dev = await registerAndPair(hub, "dev_ws", "WS Laptop", "corr_ws_setup");
  const grant = await hub.verifyAccessToken(dev.tokens.access_token, "corr_ws_verify");
  const rpcPromise = hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_files", arguments: { path: "." } } },
    "203.0.113.50",
    "corr_ws_call",
    2000,
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].deviceId, "dev_ws");

  await hub.submitCommandResult(
    "dev_ws",
    dev.reg.relay_ticket,
    pushed[0].cmdId,
    { ok: true, result: { entries: ["README.md"] } },
    "corr_ws_resp",
  );
  const res = await rpcPromise;
  assert.equal((res?.result as Record<string, unknown>).isError, false);
});

test("P2-M4 & P2-M5: WS heartbeat keeps device online, CSRF tx_id required, bounded formData, and O(1) audit retention", async () => {
  let now = 1_700_000_000_000;
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "production",
    HMAC_SECRET: "prod-test-secret-with-at-least-32-characters",
    MAX_BODY_BYTES: "1024",
    AUDIT_RETENTION_ROWS: "100",
  });
  let wsConnected = false;
  const hub = new GatewayHubCore(sql, config, () => now, undefined, () => wsConnected);
  const dev = await registerAndPair(hub, "dev_hb", "HB Laptop", "corr_hb_setup");
  const grant = await hub.verifyAccessToken(dev.tokens.access_token, "corr_hb_verify");

  // Advance 40s (> 35s) without heartbeat -> offline when WS disconnected
  now += 40_000;
  const offlineRes = await hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "device_status", arguments: {} } },
    "203.0.113.60",
    "corr_hb_off",
    500,
  );
  assert.equal(((offlineRes?.result as Record<string, unknown>).structuredContent as Record<string, unknown>).connected, false);

  // WS ping updates last_seen_ms -> online
  hub.touchDeviceLastSeen("dev_hb");
  const onlineByPing = await hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "device_status", arguments: {} } },
    "203.0.113.60",
    "corr_hb_ping",
    500,
  );
  assert.equal(((onlineByPing?.result as Record<string, unknown>).structuredContent as Record<string, unknown>).connected, true);

  // Even after 40s, live WS connection keeps device_status connected: true
  now += 40_000;
  wsConnected = true;
  const onlineByWs = await hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "device_status", arguments: {} } },
    "203.0.113.60",
    "corr_hb_ws",
    500,
  );
  assert.equal(((onlineByWs?.result as Record<string, unknown>).structuredContent as Record<string, unknown>).connected, true);

  // DO HTTP boundary: POST /oauth/authorize without tx_id is rejected (no CSRF bypass)
  const fakeCtx = {
    storage: { sql },
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
  } as unknown as DurableObjectState;
  const doInstance = new GatewayHubDO(fakeCtx, {
    GATEWAY_DO: {} as DurableObjectNamespace,
    ENVIRONMENT: "production",
    HMAC_SECRET: "prod-test-secret-with-at-least-32-characters",
    MAX_BODY_BYTES: "1024",
  });
  const missingTx = await doInstance.fetch(
    new Request("https://gw.example/oauth/authorize", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "pairing_code=AAAABBBBCCCC&consent=yes",
    }),
  );
  assert.equal(missingTx.status, 400);

  // Oversized formData is rejected with 413
  const oversizedForm = await doInstance.fetch(
    new Request("https://gw.example/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=authorization_code&code=${"a".repeat(1500)}`,
    }),
  );
  assert.equal(oversizedForm.status, 413);

  // Audit retention cap (100 rows)
  for (let i = 0; i < 120; i += 1) {
    hub.recordAudit({
      correlationId: `corr_ret_${i}`,
      action: "test_retention",
      decision: "allow",
      httpStatus: 200,
      reasonCode: "ok",
    });
  }
  const retained = hub.listAuditRecords(200);
  assert.equal(retained.length, 100);

  // Revocation severs owner_user_id: re-registering device does not restore old OAuth access
  await hub.disconnectDevice("dev_hb", dev.reg.relay_ticket, "corr_hb_disc");
  const chHb2 = hub.createChallenge("dev_hb");
  const sigHb2 = await dev.id.sign(`mcp-zf-register:dev_hb:${chHb2.nonce}`);
  await hub.registerDevice(
    { device_id: "dev_hb", public_key_b64: dev.id.publicKeyB64, nonce: chHb2.nonce, signature_b64: sigHb2, label: "HB Laptop" },
    "corr_hb_rereg",
  );
  await assert.rejects(
    () => hub.verifyAccessToken(dev.tokens.access_token, "corr_hb_old_tok"),
    (err: unknown) => err instanceof HttpError && err.status === 401 && err.code === "token_revoked",
  );
  await assert.rejects(
    () =>
      hub.exchangeToken(
        { grant_type: "refresh_token", refresh_token: dev.tokens.refresh_token, client_id: dev.dcr.client_id },
        "corr_hb_old_ref",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "invalid_grant",
  );
});

test("P2-M8: staged writes are opt-in (default read-only) and block unsafe paths", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "test",
    HMAC_SECRET: "unit-test-hmac-secret-32-bytes-minimum",
  });
  const hub = new GatewayHubCore(sql, config, () => 1_700_000_000_000);

  // Device registered with allow_staged_writes: true
  const id = await generateEd25519Identity();
  const ch = hub.createChallenge("dev_sw");
  const sig = await id.sign(`mcp-zf-register:dev_sw:${ch.nonce}`);
  const reg = await hub.registerDevice(
    {
      device_id: "dev_sw",
      public_key_b64: id.publicKeyB64,
      nonce: ch.nonce,
      signature_b64: sig,
      label: "Staged Write Laptop",
      allow_staged_writes: true,
    },
    "corr_sw_reg",
  );
  const pairing = await hub.createPairingCode("dev_sw", reg.relay_ticket, 300, "corr_sw_pair");
  const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
  const dcr = hub.registerClient([redirectUri], "ChatGPT");
  const verifier = "pkce_verifier_sample_0123456789abcdefghijklmnopqrstuvwxyz";
  const challenge = await sha256B64Url(verifier);
  const auth = await hub.authorizeWithPairingCode(
    {
      client_id: dcr.client_id,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      pairing_code: pairing.code,
    },
    "corr_sw_auth",
  );
  const tokens = await hub.exchangeToken(
    {
      grant_type: "authorization_code",
      code: auth.code,
      client_id: dcr.client_id,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    },
    "corr_sw_tok",
  );
  const grant = await hub.verifyAccessToken(tokens.access_token, "corr_sw_verify");
  assert.equal(grant.allow_staged_writes, true);

  // tools/list includes write_file when allow_staged_writes is true
  const toolsRes = await hub.handleMcpRpc(grant, { jsonrpc: "2.0", id: 1, method: "tools/list" }, "203.0.113.70", "corr_sw_list");
  const toolNames = ((toolsRes?.result as Record<string, unknown>).tools as Array<{ name: string }>).map((t) => t.name);
  assert.ok(toolNames.includes("write_file"));

  // Unsafe path write_file (.env) is still blocked
  const envWrite = await hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "write_file", arguments: { path: ".env", content: "X=1" } } },
    "203.0.113.70",
    "corr_sw_env",
  );
  assert.equal((envWrite?.result as Record<string, unknown>).isError, true);

  // Safe path write_file is dispatched to desktop agent for local staging
  const rpcPromise = hub.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "write_file", arguments: { path: "notes.txt", content: "hello" } } },
    "203.0.113.70",
    "corr_sw_ok",
    2000,
  );
  await new Promise((r) => setTimeout(r, 10));
  const polled = await hub.pollPendingCommand("dev_sw", reg.relay_ticket);
  assert.ok(polled);
  assert.equal(polled.tool_name, "write_file");
  await hub.submitCommandResult(
    "dev_sw",
    reg.relay_ticket,
    polled.cmd_id,
    { ok: true, result: { id: 42, status: "pending" } },
    "corr_sw_resp",
  );
  const res = await rpcPromise;
  assert.equal((res?.result as Record<string, unknown>).isError, false);
  assert.equal(((res?.result as Record<string, unknown>).structuredContent as Record<string, unknown>).status, "pending");
});
