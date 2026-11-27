import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { b64UrlEncode, sha256B64Url } from "../src/crypto.ts";
import { GatewayHubCore, HttpError } from "../src/hub_core.ts";
import { GatewayHubDO } from "../src/index.ts";
import { parseGatewayConfig, type SqlCursorLike, type SqlStorageLike } from "../src/types.ts";

function makeSqliteAdapter(): SqlStorageLike {
  const db = new DatabaseSync(":memory:");
  return {
    exec(query: string, ...bindings: unknown[]): SqlCursorLike {
      const trimmed = query.trim();
      const upper = trimmed.toUpperCase();
      if (upper.startsWith("SELECT")) {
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
  const dcr = hub.registerClient(["https://chatgpt.com/oauth/cb"], "ChatGPT");
  const verifier = "pkce_verifier_sample_0123456789abcdefghijklmnopqrstuvwxyz";
  const challenge = await sha256B64Url(verifier);
  const auth = await hub.authorizeWithPairingCode(
    {
      client_id: dcr.client_id,
      redirect_uri: "https://chatgpt.com/oauth/cb",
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
      redirect_uri: "https://chatgpt.com/oauth/cb",
      code_verifier: verifier,
    },
    correlationId,
  );
  return { id, reg, pairing, dcr, auth, tokens };
}

test("P2-M1 isolation: foreign user, foreign device, replay, expired code, revoke, traversal, rate limit, oversized, audit hygiene", async () => {
  let now = 1_700_000_000_000;
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    HMAC_SECRET: "unit-test-hmac-secret-32-bytes-minimum",
    PAIRING_TTL_SECONDS: "300",
    MAX_BODY_BYTES: "4096",
    MAX_READ_BYTES: "256",
    RATE_LIMIT_IP_PER_MIN: "50",
    RATE_LIMIT_USER_PER_MIN: "6",
    RATE_LIMIT_DEVICE_PER_MIN: "6",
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

  // 3. Pairing code replay is rejected
  await assert.rejects(
    () =>
      hub.authorizeWithPairingCode(
        {
          client_id: devA.dcr.client_id,
          redirect_uri: "https://chatgpt.com/oauth/cb",
          code_challenge: "abc",
          code_challenge_method: "S256",
          pairing_code: devA.pairing.code,
        },
        "corr_replay",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "pairing_used",
  );

  // 4. Expired pairing code is rejected
  const expCode = await hub.createPairingCode("dev_a", devA.reg.relay_ticket, 30, "corr_exp_issue");
  now += 31_000;
  await assert.rejects(
    () =>
      hub.authorizeWithPairingCode(
        {
          client_id: devA.dcr.client_id,
          redirect_uri: "https://chatgpt.com/oauth/cb",
          code_challenge: "abc",
          code_challenge_method: "S256",
          pairing_code: expCode.code,
        },
        "corr_exp_use",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === "pairing_expired",
  );

  // 5. Foreign device cannot answer Device A's queued command, and User A reads Device A's file
  const grantA = await hub.verifyAccessToken(devA.tokens.access_token, "corr_verify_a");
  const grantB = await hub.verifyAccessToken(devB.tokens.access_token, "corr_verify_b");
  assert.equal(grantA.device_id, "dev_a");
  assert.equal(grantB.device_id, "dev_b");

  const readPromise = hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_file", arguments: { path: "README.md" } } },
    "203.0.113.10",
    "corr_read_a",
    2000,
  );
  await new Promise((r) => setTimeout(r, 10));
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
  const resObj = readResult.result as Record<string, unknown>;
  assert.equal(resObj.isError, false);
  assert.equal((resObj.structuredContent as Record<string, unknown>).content, secretMarker);

  // 6. Traversal, secret files, and write tools are blocked
  const travRes = await hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_file", arguments: { path: "../.env" } } },
    "203.0.113.10",
    "corr_trav",
    500,
  );
  assert.equal((travRes.result as Record<string, unknown>).isError, true);

  const writeRes = await hub.handleMcpRpc(
    grantA,
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "write_file", arguments: { path: "x.txt", content: "bad" } } },
    "203.0.113.10",
    "corr_write",
    500,
  );
  assert.equal((writeRes.result as Record<string, unknown>).isError, true);

  // 7. Oversized read_file response is blocked by MAX_READ_BYTES (256 bytes)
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
  assert.equal((bigRes.result as Record<string, unknown>).isError, true);

  // 8. Rate limit kicks in after 6 user/device calls in the same minute
  await hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 5, method: "tools/list" }, "203.0.113.10", "corr_rl1", 500);
  await hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 6, method: "tools/list" }, "203.0.113.10", "corr_rl2", 500);
  await assert.rejects(
    () => hub.handleMcpRpc(grantA, { jsonrpc: "2.0", id: 7, method: "tools/list" }, "203.0.113.10", "corr_rl3", 500),
    (err: unknown) => err instanceof HttpError && err.status === 429 && err.code === "rate_limit_exceeded",
  );

  // 9. Revocation: disconnectDevice immediately invalidates Device A's access + refresh tokens
  await hub.disconnectDevice("dev_a", devA.reg.relay_ticket, "corr_disc_a");
  await assert.rejects(
    () => hub.verifyAccessToken(devA.tokens.access_token, "corr_after_disc"),
    (err: unknown) => err instanceof HttpError && err.status === 401,
  );
  await assert.rejects(
    () =>
      hub.exchangeToken(
        { grant_type: "refresh_token", refresh_token: devA.tokens.refresh_token, client_id: devA.dcr.client_id },
        "corr_ref_after_disc",
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400,
  );

  // Explicit /oauth/revoke invalidates User B's token family
  await hub.revokeToken(devB.tokens.refresh_token, "corr_rev_b");
  await assert.rejects(
    () => hub.verifyAccessToken(devB.tokens.access_token, "corr_after_rev_b"),
    (err: unknown) => err instanceof HttpError && err.status === 401,
  );

  // 10. Explicit audit hygiene: tool names, user_id, device_id, decision, correlation_id present; no secrets/content/paths
  const audits = hub.listAuditRecords(100);
  const serialized = JSON.stringify(audits);
  assert.ok(audits.some((r) => r.tool_name === "read_file" && r.correlation_id === "corr_read_a" && r.decision === "allow"));
  assert.ok(audits.some((r) => r.tool_name === "list_files" && r.correlation_id === "corr_big"));
  assert.ok(audits.some((r) => r.tool_name === "write_file" && r.decision === "deny"));
  assert.ok(audits.some((r) => r.decision === "rate_limit" && r.correlation_id === "corr_rl3"));
  for (const forbidden of [secretMarker, "README.md", "../.env", devA.pairing.code, devA.tokens.access_token, devA.reg.relay_ticket]) {
    assert.equal(serialized.includes(forbidden), false, `Audit log leaked sensitive value: ${forbidden}`);
  }
});

test("P2-M1 HTTP boundary: oversized request (413), untrusted origin (403), missing bearer (401)", async () => {
  const sql = makeSqliteAdapter();
  const fakeCtx = {
    storage: { sql },
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
  } as unknown as DurableObjectState;
  const doInstance = new GatewayHubDO(fakeCtx, {
    GATEWAY_DO: {} as DurableObjectNamespace,
    MAX_BODY_BYTES: "1024",
    ALLOWED_ORIGINS: "https://chatgpt.com",
  });

  // 1. Untrusted browser Origin -> 403
  const badOrigin = await doInstance.fetch(
    new Request("https://gw.example/mcp", {
      method: "POST",
      headers: { Origin: "https://evil.example", Authorization: "Bearer dummy" },
      body: "{}",
    }),
  );
  assert.equal(badOrigin.status, 403);

  // 2. Missing Bearer -> 401 with WWW-Authenticate
  const noAuth = await doInstance.fetch(
    new Request("https://gw.example/mcp", { method: "POST", body: "{}" }),
  );
  assert.equal(noAuth.status, 401);
  assert.ok(noAuth.headers.get("www-authenticate")?.includes("oauth-protected-resource"));

  // 3. Oversized body (> MAX_BODY_BYTES=1024) -> 413
  const oversized = await doInstance.fetch(
    new Request("https://gw.example/relay/challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: "x".repeat(1500) }),
    }),
  );
  assert.equal(oversized.status, 413);
});
