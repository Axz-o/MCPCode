# MCP Code Zero Friction Gateway — Limits & Threat Model (P2-M1)

**Verified:** 2026-11-27  
**Target Budget:** 0 PLN (Cloudflare Workers Free Plan only, no paid add-ons)

---

## 1. Verified Cloudflare Workers Free Plan Limits (2026-11-27)

| Component | Official Free Plan Limit | Source |
|---|---|---|
| **Workers Free** | 100,000 requests/day (reset 00:00 UTC), 10 ms CPU/invocation, 128 MB memory, 50 subrequests/invocation, hard stop (no overage fees) | https://developers.cloudflare.com/workers/platform/limits/ |
| **Durable Objects (SQLite-backed, `new_sqlite_classes`)** | Available on Free plan; 100,000 requests/day, 13,000 GB-s/day compute, 5 GB storage/account, max 100 DO classes/account, max 8 MB string/BLOB/row; WebSocket Hibernation keeps idle connections at 0 GB-s | https://developers.cloudflare.com/durable-objects/platform/limits/ & https://developers.cloudflare.com/durable-objects/platform/pricing/ |
| **Workers KV (Free)** | 100,000 reads/day, **1,000 writes/day**, 1,000 deletes/day, 1,000 lists/day, 1 GB storage, eventual consistency | https://developers.cloudflare.com/kv/platform/limits/ |
| **Cloudflare D1 (Free)** | 5,000,000 rows read/day, 100,000 rows written/day, 500 MB/DB, 5 GB/account, 10 DBs, 50 queries/invocation | https://developers.cloudflare.com/d1/platform/limits/ |
| **Workers Rate Limiting Binding (`ratelimits`)** | Available on Free plan with $0 separate usage fees; periods 10 s or 60 s; requires Wrangler >= 4.36.0 | https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ |

### Architecture Selection Rationale (0 PLN)
- **Chosen:** Workers Free + Edge `ratelimits` binding (`EDGE_IP_LIMITER`) + SQLite-backed Durable Object (`GatewayHubDO` via `new_sqlite_classes`) with WebSocket Hibernation (`acceptWebSocket`).
- **Rejected as primary store:** Workers KV Free (1,000 writes/day hard cap and eventual consistency cannot safely enforce atomic one-time pairing codes, token rotation, or Fair Use rate/concurrency counters). D1 lacks integrated WebSocket hibernation coordination, whereas DO SQLite provides strongly consistent atomic SQL transactions and hibernating outbound relay in one binding.

---

## 2. Threat Model & Mitigations

| Threat | Mitigation Implemented in `gateway-worker` | Test / Code Reference |
|---|---|---|
| **Cross-tenant / Foreign user access** | `devices.owner_user_id` binds OAuth `user_id` to `device_id`. `verifyAccessToken` verifies `owner_user_id === token.user_id` (`403 tenant_mismatch`). Tool routing uses server-side `grant.device_id` only; client-supplied `device_id` in tool args is rejected (`unexpected_tool_arguments`). | `hub_core.ts`, `security.ts`, `gateway_isolation.test.ts` |
| **Foreign device hijacking / spoofing** | Device registration requires Ed25519 challenge-response (`mcp-zf-register:<device_id>:<nonce>`). Public key is pinned per `device_id` (`403 device_key_mismatch`). `submitCommandResult` rejects commands owned by another device (`403 foreign_device`). | `hub_core.ts`, `gateway_isolation.test.ts` |
| **Pairing code brute-force / replay / expiry** | 60-bit Base32 code (zero modulo bias), stored solely as `HMAC-SHA256`, TTL <= 300 s (`PAIRING_TTL_SECONDS`), atomic `UPDATE ... WHERE consumed_at_ms IS NULL AND locked_at_ms IS NULL AND expires_at_ms >= ? RETURNING`, and brute-force lockout after `PAIRING_MAX_ATTEMPTS` (5) failures. | `crypto.ts`, `hub_core.ts` |
| **OAuth code / Refresh token replay & open redirect** | Strict ChatGPT/OpenAI `redirect_uri` allowlist (`ALLOW_LOOPBACK_REDIRECTS=false` in prod), PKCE S256 required, atomic auth-code single-use consume, refresh token rotation, and **full token family revocation** on refresh token reuse. `GET /oauth/authorize` uses CSRF token + CSP (`frame-ancestors 'none'`). | `security.ts`, `hub_core.ts`, `index.ts` |
| **Token / Ticket expiration & immediate revoke** | Access tokens expire (3600 s), auth codes expire (120 s), relay tickets expire (`RELAY_TICKET_TTL_SECONDS=3600`), pairing codes expire (<= 300 s). `disconnectDevice` and `/oauth/revoke` immediately revoke device + token family (`401`/`400`) and fail pending commands. | `hub_core.ts`, `gateway_isolation.test.ts` |
| **Hardcoded secret fallback in production** | `parseGatewayConfig` fails closed (`500 gateway_misconfigured`) in `ENVIRONMENT=production` if `HMAC_SECRET` is missing or < 32 chars. | `types.ts`, `index.ts` |
| **Path traversal & secret file exfiltration** | `validateReadOnlyPath` blocks `..`, `\`, leading `/`, drive letters (`C:`), NUL bytes, `.env*`, `.git`, `.ssh`, `.aws`, `id_rsa`, `id_ed25519`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`. | `security.ts`, `gateway_isolation.test.ts` |
| **Unauthorized file writes** | Gateway exposes `device_status`, `list_files`, `read_file` only (`readOnlyHint: true`, `destructiveHint: false`). Any write/unknown tool (`write_file`, etc.) is rejected and audited (`deny`), requiring explicit future local desktop approval. | `hub_core.ts`, `gateway_isolation.test.ts` |
| **Fair Use / Denial-of-Wallet / Oversized payloads** | Edge IP rate limiter (`EDGE_IP_LIMITER`) + DO SQLite rate limits per IP (`60/min`), per user (`30/min`), per device (`30/min`) -> `429` + `Retry-After`; concurrency limits per user (`2`) and per device (`2`); `MAX_BODY_BYTES=65536` (`413`); `MAX_READ_BYTES=262144` on response & reply; `AUDIT_RETENTION_ROWS=5000`. | `wrangler.jsonc`, `hub_core.ts`, `index.ts` |
| **Sensitive data in logs / zero file retention** | `relay_commands` rows are deleted on completion/timeout/disconnect. `audit_log` stores metadata only (`ts_ms`, `correlation_id`, `action`, `tool_name`, `user_id`, `device_id`, `decision`, `http_status`, `reason_code`) — never file contents, paths, tokens, pairing codes, or secrets. | `hub_core.ts`, `gateway_isolation.test.ts` |
