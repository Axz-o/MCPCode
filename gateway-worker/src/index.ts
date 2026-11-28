import { GatewayHubCore, HttpError, type CommandOutcome, type DispatchedCommand } from "./hub_core.ts";
import { escapeHtml, makeCorrelationId, validateOrigin } from "./security.ts";
import { parseGatewayConfig, type Env } from "./types.ts";

export function buildMcpObservabilityLog(entry: {
  correlationId: string;
  httpMethod: string;
  rpcMethod?: string | null;
  toolName?: string | null;
  hasMcpSessionId: boolean;
  hasOrigin: boolean;
  httpStatus: number;
  reasonCode: string;
}): Record<string, unknown> {
  return {
    event: "mcp_http",
    correlation_id: entry.correlationId,
    http_method: entry.httpMethod,
    rpc_method: entry.rpcMethod ?? null,
    tool_name: entry.toolName ?? null,
    has_mcp_session_id: entry.hasMcpSessionId,
    has_origin: entry.hasOrigin,
    http_status: entry.httpStatus,
    reason_code: entry.reasonCode,
  };
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com https://platform.openai.com; frame-ancestors 'none'",
    },
  });
}

function renderAuthorizeHtml(opts: {
  actionUrl: string;
  txId: string;
  csrfToken: string;
  clientName: string;
  scope: string;
  errorMessage?: string;
}): string {
  const errBlock = opts.errorMessage
    ? `<div class="error" role="alert">${escapeHtml(opts.errorMessage)}</div>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Connect MCP Code</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f1115; color: #f1f5f9; margin: 0; padding: 24px; }
    .card { max-width: 440px; margin: 40px auto; background: #181b22; border: 1px solid #2b3140; border-radius: 12px; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p, li { font-size: 14px; color: #cbd5e1; line-height: 1.5; }
    label { display: block; font-size: 13px; margin: 16px 0 6px; font-weight: 600; }
    input[type=text] { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #3b4254; background: #0d1016; color: #fff; font-family: monospace; font-size: 16px; letter-spacing: 1px; }
    .consent { display: flex; gap: 8px; align-items: flex-start; margin: 16px 0; font-size: 13px; color: #e2e8f0; }
    .actions { display: flex; gap: 10px; margin-top: 20px; }
    button { padding: 10px 16px; border-radius: 8px; border: 0; font-weight: 600; cursor: pointer; }
    .primary { background: #2563eb; color: #fff; flex: 1; }
    .secondary { background: #2b3140; color: #e2e8f0; }
    .error { background: #7f1d1d; border: 1px solid #ef4444; color: #fee2e2; padding: 10px; border-radius: 8px; font-size: 13px; margin-bottom: 12px; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Pair MCP Code with ${escapeHtml(opts.clientName)}</h1>
    <p>Enter the one-time pairing code displayed in your local MCP Code desktop app.</p>
    <ul>
      <li><strong>Scope:</strong> <code>${escapeHtml(opts.scope)}</code> (read-only)</li>
      <li><strong>Writes / edits:</strong> disabled; future writes require explicit local desktop approval</li>
    </ul>
    ${errBlock}
    <form method="post" action="${escapeHtml(opts.actionUrl)}">
      <input type="hidden" name="tx_id" value="${escapeHtml(opts.txId)}" />
      <input type="hidden" name="csrf_token" value="${escapeHtml(opts.csrfToken)}" />
      <label for="pairing_code">One-time pairing code (12 chars)</label>
      <input id="pairing_code" name="pairing_code" type="text" autocomplete="one-time-code" required placeholder="XXXX-XXXX-XXXX" />
      <label class="consent">
        <input type="checkbox" name="consent" value="yes" required />
        <span>I authorize this connection to read only my selected project folder while my desktop relay is connected.</span>
      </label>
      <div class="actions">
        <button class="primary" type="submit" name="decision" value="approve">Authorize Read-Only Access</button>
        <button class="secondary" type="submit" name="decision" value="deny" formnovalidate>Cancel</button>
      </div>
    </form>
  </main>
</body>
</html>`;
}

async function readBoundedJson(request: Request, maxBodyBytes: number): Promise<Record<string, unknown>> {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader) {
    const parsed = Number.parseInt(lenHeader, 10);
    if (Number.isFinite(parsed) && parsed > maxBodyBytes) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds MAX_BODY_BYTES");
    }
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBodyBytes) {
    throw new HttpError(413, "payload_too_large", "Request body exceeds MAX_BODY_BYTES");
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "invalid_json", "JSON object required");
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "invalid_json", "Malformed JSON");
  }
}

async function readBoundedFormData(request: Request, maxBodyBytes: number): Promise<FormData> {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader) {
    const parsed = Number.parseInt(lenHeader, 10);
    if (Number.isFinite(parsed) && parsed > maxBodyBytes) {
      throw new HttpError(413, "payload_too_large", "Request body exceeds MAX_BODY_BYTES");
    }
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBodyBytes) {
    throw new HttpError(413, "payload_too_large", "Request body exceeds MAX_BODY_BYTES");
  }
  const cloned = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: buf,
  });
  try {
    return await cloned.formData();
  } catch {
    throw new HttpError(400, "invalid_form_data", "Malformed form data");
  }
}

export class GatewayHubDO implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private readonly core: GatewayHubCore | null = null;
  private readonly configError: string | null = null;
  private readonly config;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    try {
      this.config = parseGatewayConfig(env);
      this.core = new GatewayHubCore(
        this.ctx.storage.sql,
        this.config,
        () => Date.now(),
        (deviceId, cmd) => this.pushOverHibernatedWebSocket(deviceId, cmd),
        (deviceId) => (typeof this.ctx.getWebSockets === "function" ? this.ctx.getWebSockets(deviceId).length > 0 : false),
      );
      if (
        typeof this.ctx.setWebSocketAutoResponse === "function" &&
        typeof WebSocketRequestResponsePair === "function"
      ) {
        this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
      }
      void this.ctx.blockConcurrencyWhile(async () => {
        this.core?.ensureSchema();
      });
    } catch (err) {
      this.config = null;
      this.configError = err instanceof Error ? err.message : "gateway_misconfigured";
    }
  }

  private pushOverHibernatedWebSocket(deviceId: string, cmd: DispatchedCommand): boolean {
    if (typeof this.ctx.getWebSockets !== "function") return false;
    const sockets = this.ctx.getWebSockets(deviceId);
    if (!sockets || sockets.length === 0) return false;
    const payload = JSON.stringify({ type: "command", command: cmd });
    let delivered = false;
    for (const ws of sockets) {
      try {
        ws.send(payload);
        delivered = true;
      } catch {
        // Ignore stale closed socket; relay_commands remains for fallback poll.
      }
    }
    return delivered;
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.core || !this.config) return;
    const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
    if (new TextEncoder().encode(raw).byteLength > this.config.maxReadBytes) {
      ws.close(1009, "Message exceeds MAX_READ_BYTES");
      return;
    }
    const tags = typeof this.ctx.getTags === "function" ? this.ctx.getTags(ws) : [];
    const deviceId = tags[0];
    if (!deviceId) {
      ws.close(1008, "Missing device tag");
      return;
    }
    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;
      if (msg.type === "ping") {
        this.core.touchDeviceLastSeen(deviceId);
        ws.send(JSON.stringify({ type: "pong" }));
        return;
      }
      if (msg.type === "response") {
        const attachment = (ws.deserializeAttachment?.() ?? {}) as { ticket?: string };
        const ticket = String(attachment.ticket ?? msg.relay_ticket ?? "");
        await this.core.submitCommandResult(
          deviceId,
          ticket,
          String(msg.cmd_id ?? ""),
          msg.outcome as CommandOutcome,
          makeCorrelationId(),
        );
      }
    } catch {
      ws.send(JSON.stringify({ type: "error", code: "invalid_ws_message" }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "closed");
    } catch {
      // Already closed.
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "error");
    } catch {
      // Already closed.
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const correlationId = request.headers.get("x-correlation-id") || makeCorrelationId();
    const clientIp = request.headers.get("cf-connecting-ip") || "unknown";
    const baseUrl = `${url.protocol}//${url.host}`;

    if (!this.core || !this.config) {
      return jsonResponse(
        { error: "gateway_misconfigured", message: this.configError ?? "Missing configuration" },
        500,
        { "X-Correlation-Id": correlationId },
      );
    }

    try {
      if (path === "/healthz" && request.method === "GET") {
        return jsonResponse({
          ok: true,
          mode: this.env.GATEWAY_MODE ?? "readonly_files",
          runtime: "cloudflare_workers_free",
          hibernation: true,
        });
      }

      if (
        (path === "/.well-known/oauth-protected-resource" ||
          path === "/.well-known/oauth-protected-resource/mcp") &&
        request.method === "GET"
      ) {
        return jsonResponse({
          resource: `${baseUrl}/mcp`,
          authorization_servers: [baseUrl],
          scopes_supported: ["mcp:read"],
          bearer_methods_supported: ["header"],
        });
      }

      if (
        (path === "/.well-known/oauth-authorization-server" ||
          path === "/.well-known/openid-configuration") &&
        request.method === "GET"
      ) {
        return jsonResponse({
          issuer: baseUrl,
          authorization_response_iss_parameter_supported: true,
          authorization_endpoint: `${baseUrl}/oauth/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          registration_endpoint: `${baseUrl}/oauth/register`,
          revocation_endpoint: `${baseUrl}/oauth/revoke`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
          scopes_supported: ["mcp:read"],
        });
      }

      if (path === "/oauth/register" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_register",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const created = this.core.registerClient(
          (body.redirect_uris as string[]) ?? [],
          typeof body.client_name === "string" ? body.client_name : "ChatGPT",
        );
        return jsonResponse(created, 201);
      }

      if (path === "/oauth/authorize" && request.method === "GET") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_authorize_get",
        });
        const qp = url.searchParams;
        const tx = this.core.startAuthorizeTransaction({
          client_id: qp.get("client_id") ?? "",
          redirect_uri: qp.get("redirect_uri") ?? "",
          response_type: qp.get("response_type") ?? "",
          code_challenge: qp.get("code_challenge") ?? "",
          code_challenge_method: qp.get("code_challenge_method") ?? "",
          scope: qp.get("scope") ?? undefined,
          state: qp.get("state") ?? undefined,
          resource: qp.get("resource") ?? undefined,
        });
        return htmlResponse(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            txId: tx.tx_id,
            csrfToken: tx.csrf_token,
            clientName: tx.client_name,
            scope: tx.scope,
          }),
        );
      }

      if (path === "/oauth/authorize" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_authorize",
        });
        const form = await readBoundedFormData(request, this.config.maxBodyBytes);
        const txId = form.get("tx_id") ? String(form.get("tx_id")) : "";
        if (!txId) {
          throw new HttpError(400, "invalid_request", "Missing authorize transaction");
        }
        const authParams = this.core.consumeAuthorizeTransaction(txId, String(form.get("csrf_token") ?? ""));
        const decision = String(form.get("decision") ?? "approve");
        if (decision === "deny" || String(form.get("consent") ?? "") !== "yes") {
          const denyUrl = new URL(authParams.redirect_uri);
          denyUrl.searchParams.set("error", "access_denied");
          denyUrl.searchParams.set("iss", baseUrl);
          if (authParams.state) denyUrl.searchParams.set("state", authParams.state);
          return Response.redirect(denyUrl.toString(), 302);
        }

        const result = await this.core.authorizeWithPairingCode(
          {
            ...authParams,
            pairing_code: String(form.get("pairing_code") ?? ""),
          },
          correlationId,
          clientIp,
        );
        const redirect = new URL(authParams.redirect_uri);
        redirect.searchParams.set("code", result.code);
        redirect.searchParams.set("iss", baseUrl);
        if (authParams.state) redirect.searchParams.set("state", authParams.state);
        return Response.redirect(redirect.toString(), 302);
      }

      if (path === "/oauth/token" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_token",
        });
        const form = await readBoundedFormData(request, this.config.maxBodyBytes);
        const tok = await this.core.exchangeToken(
          {
            grant_type: String(form.get("grant_type") ?? ""),
            code: form.get("code") ? String(form.get("code")) : undefined,
            client_id: String(form.get("client_id") ?? ""),
            redirect_uri: form.get("redirect_uri") ? String(form.get("redirect_uri")) : undefined,
            code_verifier: form.get("code_verifier") ? String(form.get("code_verifier")) : undefined,
            refresh_token: form.get("refresh_token") ? String(form.get("refresh_token")) : undefined,
          },
          correlationId,
        );
        return jsonResponse(tok, 200, { Pragma: "no-cache" });
      }

      if (path === "/oauth/revoke" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_revoke",
        });
        const form = await readBoundedFormData(request, this.config.maxBodyBytes);
        const token = String(form.get("token") ?? "");
        if (token) {
          await this.core.revokeToken(token, correlationId);
        }
        return jsonResponse({ ok: true }, 200);
      }

      if (path === "/relay/challenge" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_challenge",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        return jsonResponse(this.core.createChallenge(String(body.device_id ?? "")), 200);
      }

      if (path === "/relay/register" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_register",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const res = await this.core.registerDevice(
          {
            device_id: String(body.device_id ?? ""),
            public_key_b64: String(body.public_key_b64 ?? ""),
            nonce: String(body.nonce ?? ""),
            signature_b64: String(body.signature_b64 ?? ""),
            label: typeof body.label === "string" ? body.label : undefined,
            allow_staged_writes: body.allow_staged_writes === true,
          },
          correlationId,
        );
        return jsonResponse(res, 200);
      }

      if (path === "/relay/ws" && request.method === "GET") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_ws",
        });
        if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
          throw new HttpError(426, "upgrade_required", "WebSocket upgrade required");
        }
        const deviceId = request.headers.get("x-device-id") ?? "";
        const ticket = request.headers.get("x-relay-ticket") ?? "";
        await this.core.authenticateDevice(deviceId, ticket);
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        server.serializeAttachment?.({ ticket });
        this.ctx.acceptWebSocket(server, [deviceId]);
        return new Response(null, { status: 101, webSocket: client });
      }

      if (path === "/relay/pairing-code" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_pairing_code",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const res = await this.core.createPairingCode(
          String(body.device_id ?? ""),
          String(body.relay_ticket ?? ""),
          typeof body.ttl_seconds === "number" ? body.ttl_seconds : undefined,
          correlationId,
        );
        return jsonResponse(res, 200);
      }

      if (path === "/relay/poll" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_poll",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const cmd = await this.core.pollPendingCommand(String(body.device_id ?? ""), String(body.relay_ticket ?? ""));
        return jsonResponse({ command: cmd }, 200);
      }

      if (path === "/relay/respond" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_respond",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        await this.core.submitCommandResult(
          String(body.device_id ?? ""),
          String(body.relay_ticket ?? ""),
          String(body.cmd_id ?? ""),
          body.outcome as CommandOutcome,
          correlationId,
        );
        return jsonResponse({ ok: true }, 200);
      }

      if (path === "/relay/disconnect" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "relay_disconnect",
        });
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        await this.core.disconnectDevice(String(body.device_id ?? ""), String(body.relay_ticket ?? ""), correlationId);
        return jsonResponse({ ok: true }, 200);
      }

      if (path === "/mcp" && request.method === "OPTIONS") {
        const origin = request.headers.get("origin");
        if (!validateOrigin(origin, this.config.allowedOrigins)) {
          return jsonResponse({ error: "forbidden_origin" }, 403);
        }
        return new Response(null, {
          status: 204,
          headers: {
            ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
            "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Last-Event-ID",
            "Access-Control-Expose-Headers": "Mcp-Session-Id, X-Correlation-Id",
            "X-Correlation-Id": correlationId,
          },
        });
      }

      if (path === "/mcp" && request.method === "GET") {
        console.log(
          JSON.stringify(
            buildMcpObservabilityLog({
              correlationId,
              httpMethod: "GET",
              hasMcpSessionId: Boolean(request.headers.get("mcp-session-id")),
              hasOrigin: Boolean(request.headers.get("origin")),
              httpStatus: 405,
              reasonCode: "method_not_allowed",
            }),
          ),
        );
        return jsonResponse(
          { error: "method_not_allowed", message: "SSE stream not offered; use POST /mcp" },
          405,
          { Allow: "POST, DELETE, OPTIONS", "X-Correlation-Id": correlationId },
        );
      }

      if (path === "/mcp" && request.method === "DELETE") {
        console.log(
          JSON.stringify(
            buildMcpObservabilityLog({
              correlationId,
              httpMethod: "DELETE",
              hasMcpSessionId: Boolean(request.headers.get("mcp-session-id")),
              hasOrigin: Boolean(request.headers.get("origin")),
              httpStatus: 204,
              reasonCode: "session_closed",
            }),
          ),
        );
        return new Response(null, { status: 204, headers: { "X-Correlation-Id": correlationId } });
      }

      if (path === "/mcp" && request.method === "POST") {
        const hasOrigin = Boolean(request.headers.get("origin"));
        const hasMcpSessionId = Boolean(request.headers.get("mcp-session-id")?.trim());
        if (!validateOrigin(request.headers.get("origin"), this.config.allowedOrigins)) {
          console.log(
            JSON.stringify(
              buildMcpObservabilityLog({
                correlationId,
                httpMethod: "POST",
                hasMcpSessionId,
                hasOrigin,
                httpStatus: 403,
                reasonCode: "forbidden_origin",
              }),
            ),
          );
          return jsonResponse({ error: "forbidden_origin" }, 403);
        }
        const auth = request.headers.get("authorization") ?? "";
        if (!auth.startsWith("Bearer ")) {
          console.log(
            JSON.stringify(
              buildMcpObservabilityLog({
                correlationId,
                httpMethod: "POST",
                hasMcpSessionId,
                hasOrigin,
                httpStatus: 401,
                reasonCode: "missing_bearer",
              }),
            ),
          );
          return jsonResponse(
            { error: "unauthorized" },
            401,
            { "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"` },
          );
        }
        const grant = await this.core.verifyAccessToken(auth.slice(7).trim(), correlationId);
        const rpc = await readBoundedJson(request, this.config.maxBodyBytes);
        const rpcMethod = String(rpc.method ?? "");
        const rpcParams = (rpc.params && typeof rpc.params === "object" ? rpc.params : {}) as Record<string, unknown>;
        const toolName = rpcMethod === "tools/call" ? String(rpcParams.name ?? "") : null;
        const incomingSessionId = request.headers.get("mcp-session-id")?.trim() || "";
        const isInit = rpcMethod === "initialize";
        const sessionId = incomingSessionId || (isInit ? `sess_${crypto.randomUUID().replace(/-/g, "")}` : "");
        const responseHeaders: Record<string, string> = {
          "X-Correlation-Id": correlationId,
          ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
        };
        const reply = await this.core.handleMcpRpc(grant, rpc, clientIp, correlationId);
        const replyErr =
          reply && typeof reply.result === "object" && reply.result && (reply.result as Record<string, unknown>).isError === true;
        console.log(
          JSON.stringify(
            buildMcpObservabilityLog({
              correlationId,
              httpMethod: "POST",
              rpcMethod,
              toolName,
              hasMcpSessionId,
              hasOrigin,
              httpStatus: reply === null ? 202 : 200,
              reasonCode: reply === null ? "notification_accepted" : replyErr ? "tool_error" : "ok",
            }),
          ),
        );
        if (reply === null) {
          return new Response(null, { status: 202, headers: responseHeaders });
        }
        return jsonResponse(reply, 200, responseHeaders);
      }

      return jsonResponse({ error: "not_found" }, 404);
    } catch (err) {
      if (err instanceof HttpError) {
        if (path === "/mcp") {
          console.log(
            JSON.stringify(
              buildMcpObservabilityLog({
                correlationId,
                httpMethod: request.method,
                hasMcpSessionId: Boolean(request.headers.get("mcp-session-id")),
                hasOrigin: Boolean(request.headers.get("origin")),
                httpStatus: err.status,
                reasonCode: err.code,
              }),
            ),
          );
        }
        const headers: Record<string, string> = { "X-Correlation-Id": correlationId };
        if (err.status === 429) headers["Retry-After"] = "60";
        if (err.status === 401) {
          headers["WWW-Authenticate"] = `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`;
        }
        return jsonResponse({ error: err.code, message: err.message }, err.status, headers);
      }
      return jsonResponse({ error: "internal_error" }, 500, { "X-Correlation-Id": correlationId });
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (env.EDGE_IP_LIMITER) {
      const clientIp = request.headers.get("cf-connecting-ip") || "unknown";
      const { success } = await env.EDGE_IP_LIMITER.limit({ key: `ip:${clientIp}` });
      if (!success) {
        return jsonResponse(
          { error: "rate_limit_exceeded", message: "Edge IP rate limit exceeded" },
          429,
          { "Retry-After": "60" },
        );
      }
    }
    const id = env.GATEWAY_DO.idFromName("global-hub-v1");
    const stub = env.GATEWAY_DO.get(id);
    return stub.fetch(request);
  },
};
