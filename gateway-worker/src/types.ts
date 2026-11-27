export interface RateLimitOutcome {
  success: boolean;
}

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<RateLimitOutcome>;
}

export interface Env {
  GATEWAY_DO: DurableObjectNamespace;
  EDGE_IP_LIMITER?: RateLimitBinding;
  HMAC_SECRET?: string;
  ENVIRONMENT?: string;
  GATEWAY_MODE?: string;
  ALLOW_LOOPBACK_REDIRECTS?: string;
  PAIRING_TTL_SECONDS?: string;
  PAIRING_MAX_ATTEMPTS?: string;
  RELAY_TICKET_TTL_SECONDS?: string;
  MAX_BODY_BYTES?: string;
  MAX_READ_BYTES?: string;
  RATE_LIMIT_IP_PER_MIN?: string;
  RATE_LIMIT_USER_PER_MIN?: string;
  RATE_LIMIT_DEVICE_PER_MIN?: string;
  MAX_CONCURRENT_PER_USER?: string;
  MAX_CONCURRENT_PER_DEVICE?: string;
  COMMAND_TIMEOUT_MS?: string;
  AUDIT_RETENTION_ROWS?: string;
  ALLOWED_ORIGINS?: string;
}

export interface GatewayConfig {
  environment: string;
  hmacSecret: string;
  allowLoopbackRedirects: boolean;
  pairingTtlSeconds: number;
  pairingMaxAttempts: number;
  relayTicketTtlSeconds: number;
  maxBodyBytes: number;
  maxReadBytes: number;
  rateLimitIpPerMin: number;
  rateLimitUserPerMin: number;
  rateLimitDevicePerMin: number;
  maxConcurrentPerUser: number;
  maxConcurrentPerDevice: number;
  commandTimeoutMs: number;
  auditRetentionRows: number;
  allowedOrigins: string[];
}

export interface SqlCursorLike {
  toArray(): Record<string, unknown>[];
  one?(): Record<string, unknown>;
}

export interface SqlStorageLike {
  exec(query: string, ...bindings: unknown[]): SqlCursorLike;
}

export type AuditDecision = "allow" | "deny" | "rate_limit" | "error";

export interface AuditEntryInput {
  correlationId: string;
  action: string;
  toolName?: string | null;
  userId?: string | null;
  deviceId?: string | null;
  decision: AuditDecision;
  httpStatus: number;
  reasonCode: string;
}

export interface AuditRecord {
  id: number;
  ts_ms: number;
  correlation_id: string;
  action: string;
  tool_name: string | null;
  user_id: string | null;
  device_id: string | null;
  decision: AuditDecision;
  http_status: number;
  reason_code: string;
}

export function parseGatewayConfig(env: Partial<Env>): GatewayConfig {
  const clampInt = (raw: string | undefined, fallback: number, min: number, max: number): number => {
    const parsed = Number.parseInt(raw ?? "", 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  const environment = (env.ENVIRONMENT ?? "production").trim().toLowerCase();
  const rawSecret = env.HMAC_SECRET?.trim() ?? "";
  if (environment === "production" && rawSecret.length < 32) {
    throw new Error("gateway_misconfigured: HMAC_SECRET (>= 32 chars) is required in production");
  }
  const hmacSecret = rawSecret || "local-test-only-hmac-secret-minimum-32-bytes";

  const originsRaw =
    env.ALLOWED_ORIGINS ?? "https://chatgpt.com,https://chat.openai.com,https://platform.openai.com";
  const allowedOrigins = originsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    environment,
    hmacSecret,
    allowLoopbackRedirects:
      environment !== "production" && (env.ALLOW_LOOPBACK_REDIRECTS ?? "false").trim().toLowerCase() === "true",
    pairingTtlSeconds: clampInt(env.PAIRING_TTL_SECONDS, 300, 30, 300),
    pairingMaxAttempts: clampInt(env.PAIRING_MAX_ATTEMPTS, 5, 1, 10),
    relayTicketTtlSeconds: clampInt(env.RELAY_TICKET_TTL_SECONDS, 3600, 60, 86_400),
    maxBodyBytes: clampInt(env.MAX_BODY_BYTES, 65_536, 1024, 1_048_576),
    maxReadBytes: clampInt(env.MAX_READ_BYTES, 262_144, 1024, 1_048_576),
    rateLimitIpPerMin: clampInt(env.RATE_LIMIT_IP_PER_MIN, 60, 1, 1000),
    rateLimitUserPerMin: clampInt(env.RATE_LIMIT_USER_PER_MIN, 30, 1, 1000),
    rateLimitDevicePerMin: clampInt(env.RATE_LIMIT_DEVICE_PER_MIN, 30, 1, 1000),
    maxConcurrentPerUser: clampInt(env.MAX_CONCURRENT_PER_USER, 2, 1, 20),
    maxConcurrentPerDevice: clampInt(env.MAX_CONCURRENT_PER_DEVICE, 2, 1, 20),
    commandTimeoutMs: clampInt(env.COMMAND_TIMEOUT_MS, 15_000, 500, 60_000),
    auditRetentionRows: clampInt(env.AUDIT_RETENTION_ROWS, 5000, 100, 50_000),
    allowedOrigins,
  };
}
