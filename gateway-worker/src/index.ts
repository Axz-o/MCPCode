import { GatewayHubCore, HttpError, type CommandOutcome } from "./hub_core.ts";
import { makeCorrelationId, validateOrigin } from "./security.ts";
import { parseGatewayConfig, type Env } from "./types.ts";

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

export class GatewayHubDO implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly core: GatewayHubCore;
  private readonly config;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.config = parseGatewayConfig(env);
    this.core = new GatewayHubCore(this.ctx.storage.sql, this.config);
    void this.ctx.blockConcurrencyWhile(async () => {
      this.core.ensureSchema();
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const correlationId = request.headers.get("x-correlation-id") || makeCorrelationId();
    const clientIp = request.headers.get("cf-connecting-ip") || "unknown";
    const baseUrl = `${url.protocol}//${url.host}`;

    try {
      if (path === "/healthz" && request.method === "GET") {
        return jsonResponse({ ok: true, mode: "readonly_files", runtime: "cloudflare_workers_free" });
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

      if (path === "/.well-known/oauth-authorization-server" && request.method === "GET") {
        return jsonResponse({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/oauth/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          registration_endpoint: `${baseUrl}/oauth/register`,
          revocation_endpoint: `${baseUrl}/oauth/revoke`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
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

      if (path === "/oauth/authorize" && request.method === "POST") {
        this.core.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
          action: "oauth_authorize",
        });
        const form = await request.formData();
        const result = await this.core.authorizeWithPairingCode(
          {
            client_id: String(form.get("client_id") ?? ""),
            redirect_uri: String(form.get("redirect_uri") ?? ""),
            code_challenge: String(form.get("code_challenge") ?? ""),
            code_challenge_method: String(form.get("code_challenge_method") ?? ""),
            pairing_code: String(form.get("pairing_code") ?? ""),
            resource: form.get("resource") ? String(form.get("resource")) : undefined,
          },
          correlationId,
        );
        const redirect = new URL(String(form.get("redirect_uri")));
        redirect.searchParams.set("code", result.code);
        redirect.searchParams.set("iss", baseUrl);
        if (form.get("state")) redirect.searchParams.set("state", String(form.get("state")));
        return Response.redirect(redirect.toString(), 302);
      }

      if (path === "/oauth/token" && request.method === "POST") {
        const form = await request.formData();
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
        return jsonResponse(tok, 200);
      }

      if (path === "/oauth/revoke" && request.method === "POST") {
        const form = await request.formData();
        const token = String(form.get("token") ?? "");
        if (token) {
          await this.core.revokeToken(token, correlationId);
        }
        return jsonResponse({ ok: true }, 200);
      }

      if (path === "/relay/challenge" && request.method === "POST") {
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        return jsonResponse(this.core.createChallenge(String(body.device_id ?? "")), 200);
      }

      if (path === "/relay/register" && request.method === "POST") {
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const res = await this.core.registerDevice(
          {
            device_id: String(body.device_id ?? ""),
            public_key_b64: String(body.public_key_b64 ?? ""),
            nonce: String(body.nonce ?? ""),
            signature_b64: String(body.signature_b64 ?? ""),
            label: typeof body.label === "string" ? body.label : undefined,
          },
          correlationId,
        );
        return jsonResponse(res, 200);
      }

      if (path === "/relay/pairing-code" && request.method === "POST") {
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
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        const cmd = await this.core.pollPendingCommand(String(body.device_id ?? ""), String(body.relay_ticket ?? ""));
        return jsonResponse({ command: cmd }, 200);
      }

      if (path === "/relay/respond" && request.method === "POST") {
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
        const body = await readBoundedJson(request, this.config.maxBodyBytes);
        await this.core.disconnectDevice(String(body.device_id ?? ""), String(body.relay_ticket ?? ""), correlationId);
        return jsonResponse({ ok: true }, 200);
      }

      if (path === "/mcp" && request.method === "POST") {
        if (!validateOrigin(request.headers.get("origin"), this.config.allowedOrigins)) {
          return jsonResponse({ error: "forbidden_origin" }, 403);
        }
        const auth = request.headers.get("authorization") ?? "";
        if (!auth.startsWith("Bearer ")) {
          return jsonResponse(
            { error: "unauthorized" },
            401,
            { "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"` },
          );
        }
        const grant = await this.core.verifyAccessToken(auth.slice(7).trim(), correlationId);
        const rpc = await readBoundedJson(request, this.config.maxBodyBytes);
        const reply = await this.core.handleMcpRpc(grant, rpc, clientIp, correlationId);
        return jsonResponse(reply, 200, { "X-Correlation-Id": correlationId });
      }

      return jsonResponse({ error: "not_found" }, 404);
    } catch (err) {
      if (err instanceof HttpError) {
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
    const id = env.GATEWAY_DO.idFromName("global-hub-v1");
    const stub = env.GATEWAY_DO.get(id);
    return stub.fetch(request);
  },
};
