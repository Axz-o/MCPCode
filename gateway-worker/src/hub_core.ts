import {
  constantTimeEqual,
  generatePairingCode,
  hmacSha256Hex,
  normalizePairingCode,
  randomToken,
  sha256B64Url,
  sha256Hex,
  verifyEd25519Signature,
} from "./crypto.ts";
import {
  APP_CHAT_WIDGET_MIME_TYPE,
  APP_CHAT_WIDGET_URI,
  renderAppChatBridgeWidgetHtml,
} from "./app_chat_widget.ts";
import { isAllowedRedirectUri, isChatReplyToolAllowed, isReadOnlyToolAllowed, isStagedWriteToolAllowed, sanitizeToolArguments } from "./security.ts";
import type { AuditDecision, AuditEntryInput, AuditRecord, GatewayConfig, SqlStorageLike } from "./types.ts";

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface CommandOutcome {
  ok: boolean;
  result?: Record<string, unknown>;
  error?: string;
}

export interface DispatchedCommand {
  cmd_id: string;
  tool_name: string;
  arguments: Record<string, unknown>;
}

export class GatewayHubCore {
  private schemaReady = false;
  private lastPruneMs = 0;
  private readonly waiters = new Map<string, (outcome: CommandOutcome) => void>();
  private readonly sql: SqlStorageLike;
  private readonly config: GatewayConfig;
  private readonly nowMs: () => number;
  private readonly onCommandEnqueued?: (deviceId: string, cmd: DispatchedCommand) => boolean;
  private readonly isWsConnected?: (deviceId: string) => boolean;

  constructor(
    sql: SqlStorageLike,
    config: GatewayConfig,
    nowMs: () => number = () => Date.now(),
    onCommandEnqueued?: (deviceId: string, cmd: DispatchedCommand) => boolean,
    isWsConnected?: (deviceId: string) => boolean,
  ) {
    this.sql = sql;
    this.config = config;
    this.nowMs = nowMs;
    this.onCommandEnqueued = onCommandEnqueued;
    this.isWsConnected = isWsConnected;
  }

  ensureSchema(): void {
    if (this.schemaReady) return;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS devices (
        device_id TEXT PRIMARY KEY,
        public_key_b64 TEXT NOT NULL,
        label TEXT NOT NULL,
        owner_user_id TEXT,
        allow_staged_writes INTEGER NOT NULL DEFAULT 0,
        session_gen INTEGER NOT NULL DEFAULT 1,
        ticket_sha256 TEXT NOT NULL,
        ticket_expires_at_ms INTEGER NOT NULL DEFAULT 0,
        last_seen_ms INTEGER NOT NULL,
        revoked_at_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS relay_challenges (
        device_id TEXT PRIMARY KEY,
        nonce TEXT NOT NULL,
        expires_at_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pairing_codes (
        code_hmac TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        expires_at_ms INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        consumed_at_ms INTEGER,
        locked_at_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS pairing_failures (
        bucket_key TEXT PRIMARY KEY,
        failures INTEGER NOT NULL,
        window_start_ms INTEGER NOT NULL,
        locked_until_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id TEXT PRIMARY KEY,
        redirect_uris_json TEXT NOT NULL,
        client_name TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_transactions (
        tx_id TEXT PRIMARY KEY,
        csrf_token TEXT NOT NULL,
        client_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        code_challenge TEXT NOT NULL,
        resource TEXT,
        scope TEXT NOT NULL,
        state TEXT,
        expires_at_ms INTEGER NOT NULL,
        consumed_at_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS oauth_auth_codes (
        code_sha256 TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        code_challenge TEXT NOT NULL,
        resource TEXT,
        expires_at_ms INTEGER NOT NULL,
        used_at_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        token_sha256 TEXT PRIMARY KEY,
        token_type TEXT NOT NULL,
        family_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        expires_at_ms INTEGER NOT NULL,
        revoked_at_ms INTEGER
      );
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket_key TEXT PRIMARY KEY,
        window_start_ms INTEGER NOT NULL,
        count INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts_ms INTEGER NOT NULL,
        correlation_id TEXT NOT NULL,
        action TEXT NOT NULL,
        tool_name TEXT,
        user_id TEXT,
        device_id TEXT,
        decision TEXT NOT NULL,
        http_status INTEGER NOT NULL DEFAULT 200,
        reason_code TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS relay_commands (
        cmd_id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        args_json TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_chat_dispatch (
        tenant_key TEXT NOT NULL,
        command_id TEXT NOT NULL,
        status TEXT NOT NULL,
        lease_until_ms INTEGER NOT NULL,
        forwarded_at_ms INTEGER,
        updated_at_ms INTEGER NOT NULL,
        PRIMARY KEY (tenant_key, command_id)
      );
    `);
    try {
      this.sql.exec(`ALTER TABLE devices ADD COLUMN allow_staged_writes INTEGER NOT NULL DEFAULT 0`);
    } catch {
      // Column already exists on fresh or migrated schemas.
    }
    this.schemaReady = true;
  }

  private pruneExpiredState(now: number): void {
    if (now - this.lastPruneMs < 30_000) return;
    this.lastPruneMs = now;
    this.sql.exec(`DELETE FROM relay_challenges WHERE expires_at_ms < ?`, now);
    this.sql.exec(`DELETE FROM oauth_transactions WHERE expires_at_ms < ?`, now - 60_000);
    this.sql.exec(`DELETE FROM oauth_auth_codes WHERE expires_at_ms < ?`, now - 60_000);
    this.sql.exec(`DELETE FROM pairing_codes WHERE expires_at_ms < ?`, now - 300_000);
    this.sql.exec(`DELETE FROM rate_limits WHERE window_start_ms < ?`, now - 120_000);
    this.sql.exec(`DELETE FROM oauth_clients WHERE created_at_ms < ?`, now - 30 * 86_400_000);
  }

  recordAudit(entry: AuditEntryInput): void {
    this.ensureSchema();
    const now = this.nowMs();
    this.sql.exec(
      `INSERT INTO audit_log (ts_ms, correlation_id, action, tool_name, user_id, device_id, decision, http_status, reason_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      now,
      entry.correlationId,
      entry.action,
      entry.toolName ?? null,
      entry.userId ?? null,
      entry.deviceId ?? null,
      entry.decision,
      entry.httpStatus,
      entry.reasonCode,
    );
    this.sql.exec(
      `DELETE FROM audit_log WHERE id <= COALESCE((SELECT MAX(id) FROM audit_log), 0) - ?`,
      this.config.auditRetentionRows,
    );
  }

  listAuditRecords(limit = 50): AuditRecord[] {
    this.ensureSchema();
    const rows = this.sql
      .exec(
        `SELECT id, ts_ms, correlation_id, action, tool_name, user_id, device_id, decision, http_status, reason_code
         FROM audit_log ORDER BY id DESC LIMIT ?`,
        limit,
      )
      .toArray();
    return rows as unknown as AuditRecord[];
  }

  checkRateLimit(
    bucketKey: string,
    limitPerMin: number,
    correlationId: string,
    meta: { action: string; userId?: string | null; deviceId?: string | null; toolName?: string | null },
  ): void {
    this.ensureSchema();
    const now = this.nowMs();
    const windowMs = 60_000;
    const rows = this.sql
      .exec(`SELECT window_start_ms, count FROM rate_limits WHERE bucket_key = ?`, bucketKey)
      .toArray();
    if (rows.length === 0) {
      this.sql.exec(
        `INSERT INTO rate_limits (bucket_key, window_start_ms, count) VALUES (?, ?, 1)`,
        bucketKey,
        now,
      );
      return;
    }
    const row = rows[0];
    const windowStart = Number(row.window_start_ms);
    const count = Number(row.count);
    if (now - windowStart >= windowMs) {
      this.sql.exec(
        `UPDATE rate_limits SET window_start_ms = ?, count = 1 WHERE bucket_key = ?`,
        now,
        bucketKey,
      );
      return;
    }
    if (count >= limitPerMin) {
      this.recordAudit({
        correlationId,
        action: meta.action,
        toolName: meta.toolName,
        userId: meta.userId,
        deviceId: meta.deviceId,
        decision: "rate_limit",
        httpStatus: 429,
        reasonCode: `rate_limit_${bucketKey.split(":")[0]}`,
      });
      throw new HttpError(429, "rate_limit_exceeded", "Rate limit exceeded");
    }
    this.sql.exec(`UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?`, bucketKey);
  }

  private assertConcurrencyWithinLimit(
    userId: string,
    deviceId: string,
    toolName: string,
    correlationId: string,
  ): void {
    // Never let read/polling concurrency starve chat replies back to the desktop app.
    if (toolName === "reply_app_chat") {
      return;
    }
    if (this.waiters.size >= 50) {
      this.recordAudit({
        correlationId,
        action: "mcp_tool_call",
        toolName,
        userId,
        deviceId,
        decision: "rate_limit",
        httpStatus: 429,
        reasonCode: "gateway_global_capacity_limit",
      });
      throw new HttpError(429, "gateway_capacity_exceeded", "Gateway concurrency capacity reached");
    }

    const now = this.nowMs();
    const staleCutoff = now - this.config.commandTimeoutMs - 1000;
    this.sql.exec(`DELETE FROM relay_commands WHERE created_at_ms < ?`, staleCutoff);

    const userRows = this.sql
      .exec(`SELECT COUNT(*) AS cnt FROM relay_commands WHERE user_id = ?`, userId)
      .toArray();
    const userCount = Number(userRows[0]?.cnt ?? 0);
    if (userCount >= this.config.maxConcurrentPerUser) {
      this.recordAudit({
        correlationId,
        action: "mcp_tool_call",
        toolName,
        userId,
        deviceId,
        decision: "rate_limit",
        httpStatus: 429,
        reasonCode: "concurrency_limit_user",
      });
      throw new HttpError(429, "concurrency_limit_exceeded", "User concurrency limit exceeded");
    }

    const devRows = this.sql
      .exec(`SELECT COUNT(*) AS cnt FROM relay_commands WHERE device_id = ?`, deviceId)
      .toArray();
    const devCount = Number(devRows[0]?.cnt ?? 0);
    if (devCount >= this.config.maxConcurrentPerDevice) {
      this.recordAudit({
        correlationId,
        action: "mcp_tool_call",
        toolName,
        userId,
        deviceId,
        decision: "rate_limit",
        httpStatus: 429,
        reasonCode: "concurrency_limit_device",
      });
      throw new HttpError(429, "concurrency_limit_exceeded", "Device concurrency limit exceeded");
    }
  }

  // --- Relay endpoints ---

  createChallenge(deviceId: string): { nonce: string; expires_in: number } {
    this.ensureSchema();
    if (!deviceId || deviceId.length > 128) {
      throw new HttpError(400, "invalid_device_id", "Invalid device_id");
    }
    const now = this.nowMs();
    this.pruneExpiredState(now);
    const nonce = randomToken(24);
    const expiresAt = now + 120_000;
    this.sql.exec(
      `INSERT INTO relay_challenges (device_id, nonce, expires_at_ms) VALUES (?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET nonce = excluded.nonce, expires_at_ms = excluded.expires_at_ms`,
      deviceId,
      nonce,
      expiresAt,
    );
    return { nonce, expires_in: 120 };
  }

  async registerDevice(
    input: {
      device_id: string;
      public_key_b64: string;
      nonce: string;
      signature_b64: string;
      label?: string;
      allow_staged_writes?: boolean;
    },
    correlationId: string,
  ): Promise<{ device_id: string; relay_ticket: string; session_gen: number; expires_in: number }> {
    this.ensureSchema();
    const now = this.nowMs();
    const chRows = this.sql
      .exec(`SELECT nonce, expires_at_ms FROM relay_challenges WHERE device_id = ?`, input.device_id)
      .toArray();
    if (chRows.length === 0) {
      throw new HttpError(400, "missing_challenge", "Challenge not found");
    }
    const ch = chRows[0];
    this.sql.exec(`DELETE FROM relay_challenges WHERE device_id = ?`, input.device_id);
    if (now > Number(ch.expires_at_ms) || !constantTimeEqual(String(ch.nonce), input.nonce)) {
      throw new HttpError(400, "invalid_challenge", "Challenge invalid or expired");
    }

    const msg = `mcp-zf-register:${input.device_id}:${input.nonce}`;
    const validSig = await verifyEd25519Signature(input.public_key_b64, msg, input.signature_b64);
    if (!validSig) {
      this.recordAudit({
        correlationId,
        action: "relay_register",
        deviceId: input.device_id,
        decision: "deny",
        httpStatus: 403,
        reasonCode: "invalid_ed25519_signature",
      });
      throw new HttpError(403, "invalid_signature", "Invalid device signature");
    }

    const existing = this.sql
      .exec(`SELECT public_key_b64, session_gen FROM devices WHERE device_id = ?`, input.device_id)
      .toArray();
    if (existing.length > 0 && !constantTimeEqual(String(existing[0].public_key_b64), input.public_key_b64)) {
      this.recordAudit({
        correlationId,
        action: "relay_register",
        deviceId: input.device_id,
        decision: "deny",
        httpStatus: 403,
        reasonCode: "device_key_mismatch",
      });
      throw new HttpError(403, "device_key_mismatch", "Device public key mismatch");
    }

    const ticket = `zf_rtk_${randomToken(32)}`;
    const ticketSha = await sha256Hex(ticket);
    const ticketExpiresAt = now + this.config.relayTicketTtlSeconds * 1000;
    const nextGen = existing.length > 0 ? Number(existing[0].session_gen) + 1 : 1;
    const label = (input.label ?? "Desktop Device").slice(0, 48);
    const allowStagedWrites = input.allow_staged_writes === true ? 1 : 0;

    this.sql.exec(
      `INSERT INTO devices (device_id, public_key_b64, label, owner_user_id, allow_staged_writes, session_gen, ticket_sha256, ticket_expires_at_ms, last_seen_ms, revoked_at_ms)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL)
       ON CONFLICT(device_id) DO UPDATE SET
         label = excluded.label,
         allow_staged_writes = excluded.allow_staged_writes,
         session_gen = excluded.session_gen,
         ticket_sha256 = excluded.ticket_sha256,
         ticket_expires_at_ms = excluded.ticket_expires_at_ms,
         last_seen_ms = excluded.last_seen_ms,
         revoked_at_ms = NULL`,
      input.device_id,
      input.public_key_b64,
      label,
      allowStagedWrites,
      nextGen,
      ticketSha,
      ticketExpiresAt,
      now,
    );

    this.recordAudit({
      correlationId,
      action: "relay_register",
      deviceId: input.device_id,
      decision: "allow",
      httpStatus: 200,
      reasonCode: "registered",
    });
    return {
      device_id: input.device_id,
      relay_ticket: ticket,
      session_gen: nextGen,
      expires_in: this.config.relayTicketTtlSeconds,
    };
  }

  async authenticateDevice(deviceId: string, ticket: string): Promise<Record<string, unknown>> {
    this.ensureSchema();
    if (!deviceId || !ticket) {
      throw new HttpError(401, "invalid_ticket", "Missing device credentials");
    }
    const rows = this.sql
      .exec(
        `SELECT device_id, owner_user_id, session_gen, ticket_sha256, ticket_expires_at_ms, last_seen_ms, revoked_at_ms
         FROM devices WHERE device_id = ?`,
        deviceId,
      )
      .toArray();
    if (rows.length === 0) {
      throw new HttpError(401, "unknown_device", "Unknown device");
    }
    const dev = rows[0];
    if (dev.revoked_at_ms !== null && dev.revoked_at_ms !== undefined) {
      throw new HttpError(401, "device_revoked", "Device revoked");
    }
    const now = this.nowMs();
    if (now > Number(dev.ticket_expires_at_ms)) {
      throw new HttpError(401, "ticket_expired", "Relay ticket expired");
    }
    const presentedSha = await sha256Hex(ticket);
    if (!constantTimeEqual(String(dev.ticket_sha256), presentedSha)) {
      throw new HttpError(401, "invalid_ticket", "Invalid device ticket");
    }
    this.sql.exec(`UPDATE devices SET last_seen_ms = ? WHERE device_id = ?`, now, deviceId);
    return dev;
  }

  touchDeviceLastSeen(deviceId: string): void {
    this.ensureSchema();
    this.sql.exec(`UPDATE devices SET last_seen_ms = ? WHERE device_id = ?`, this.nowMs(), deviceId);
  }

  async createPairingCode(
    deviceId: string,
    ticket: string,
    requestedTtlSeconds: number | undefined,
    correlationId: string,
  ): Promise<{ code: string; expires_in: number }> {
    await this.authenticateDevice(deviceId, ticket);
    const now = this.nowMs();
    this.pruneExpiredState(now);
    const ttl = Math.min(this.config.pairingTtlSeconds, Math.max(30, requestedTtlSeconds ?? this.config.pairingTtlSeconds));
    const code = generatePairingCode(12);
    const codeHmac = await hmacSha256Hex(this.config.hmacSecret, code);
    const expiresAt = now + ttl * 1000;
    // Invalidate any prior unconsumed pairing codes for this device to avoid dangling active codes.
    this.sql.exec(
      `UPDATE pairing_codes SET locked_at_ms = ? WHERE device_id = ? AND consumed_at_ms IS NULL AND locked_at_ms IS NULL`,
      now,
      deviceId,
    );
    this.sql.exec(
      `INSERT INTO pairing_codes (code_hmac, device_id, expires_at_ms, attempts, consumed_at_ms, locked_at_ms)
       VALUES (?, ?, ?, 0, NULL, NULL)`,
      codeHmac,
      deviceId,
      expiresAt,
    );
    this.recordAudit({
      correlationId,
      action: "pairing_issue",
      deviceId,
      decision: "allow",
      httpStatus: 200,
      reasonCode: "issued_60bit",
    });
    return { code, expires_in: ttl };
  }

  async pollPendingCommand(deviceId: string, ticket: string): Promise<DispatchedCommand | null> {
    await this.authenticateDevice(deviceId, ticket);
    const rows = this.sql
      .exec(
        `UPDATE relay_commands
         SET status = 'dispatched'
         WHERE cmd_id = (
           SELECT cmd_id FROM relay_commands
           WHERE device_id = ? AND status = 'pending'
           ORDER BY created_at_ms ASC LIMIT 1
         )
         RETURNING cmd_id, tool_name, args_json`,
        deviceId,
      )
      .toArray();
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      cmd_id: String(row.cmd_id),
      tool_name: String(row.tool_name),
      arguments: JSON.parse(String(row.args_json)) as Record<string, unknown>,
    };
  }

  async submitCommandResult(
    deviceId: string,
    ticket: string,
    cmdId: string,
    outcome: CommandOutcome,
    correlationId: string,
  ): Promise<void> {
    await this.authenticateDevice(deviceId, ticket);
    const rows = this.sql
      .exec(`SELECT cmd_id, device_id FROM relay_commands WHERE cmd_id = ?`, cmdId)
      .toArray();
    if (rows.length === 0) {
      throw new HttpError(404, "unknown_command", "Command not found");
    }
    if (String(rows[0].device_id) !== deviceId) {
      this.recordAudit({
        correlationId,
        action: "relay_respond",
        deviceId,
        decision: "deny",
        httpStatus: 403,
        reasonCode: "foreign_device_command_response",
      });
      throw new HttpError(403, "foreign_device", "Command does not belong to this device");
    }
    this.sql.exec(`DELETE FROM relay_commands WHERE cmd_id = ?`, cmdId);

    const serializedSize = new TextEncoder().encode(JSON.stringify(outcome)).byteLength;
    const boundedOutcome: CommandOutcome =
      serializedSize > this.config.maxReadBytes
        ? { ok: false, error: "Response exceeds maximum allowed read size" }
        : outcome;

    const waiter = this.waiters.get(cmdId);
    if (waiter) {
      this.waiters.delete(cmdId);
      waiter(boundedOutcome);
    }
  }

  async disconnectDevice(deviceId: string, ticket: string, correlationId: string): Promise<void> {
    const dev = await this.authenticateDevice(deviceId, ticket);
    const now = this.nowMs();
    this.sql.exec(`UPDATE devices SET revoked_at_ms = ?, owner_user_id = NULL WHERE device_id = ?`, now, deviceId);
    this.sql.exec(`UPDATE oauth_tokens SET revoked_at_ms = ? WHERE device_id = ? AND revoked_at_ms IS NULL`, now, deviceId);
    const pending = this.sql
      .exec(`SELECT cmd_id FROM relay_commands WHERE device_id = ?`, deviceId)
      .toArray();
    this.sql.exec(`DELETE FROM relay_commands WHERE device_id = ?`, deviceId);
    for (const row of pending) {
      const waiter = this.waiters.get(String(row.cmd_id));
      if (waiter) {
        this.waiters.delete(String(row.cmd_id));
        waiter({ ok: false, error: "Device disconnected" });
      }
    }
    this.recordAudit({
      correlationId,
      action: "device_disconnect",
      userId: dev.owner_user_id ? String(dev.owner_user_id) : null,
      deviceId,
      decision: "allow",
      httpStatus: 200,
      reasonCode: "revoked_device_and_tokens",
    });
  }

  // --- OAuth 2.1 + Pairing ---

  registerClient(
    redirectUris: string[],
    clientName = "ChatGPT",
  ): { client_id: string; redirect_uris: string[]; client_name: string } {
    this.ensureSchema();
    if (!Array.isArray(redirectUris) || redirectUris.length === 0) {
      throw new HttpError(400, "invalid_client_metadata", "redirect_uris required");
    }
    for (const uri of redirectUris) {
      if (typeof uri !== "string" || !isAllowedRedirectUri(uri, this.config.allowLoopbackRedirects)) {
        throw new HttpError(400, "invalid_redirect_uri", "Redirect URI not allowlisted");
      }
    }
    const clientId = `dcr_${randomToken(12)}`;
    this.sql.exec(
      `INSERT INTO oauth_clients (client_id, redirect_uris_json, client_name, created_at_ms) VALUES (?, ?, ?, ?)`,
      clientId,
      JSON.stringify(redirectUris),
      clientName.slice(0, 64),
      this.nowMs(),
    );
    return { client_id: clientId, redirect_uris: redirectUris, client_name: clientName.slice(0, 64) };
  }

  private validateClientRedirect(clientId: string, redirectUri: string): { clientName: string } {
    this.ensureSchema();
    if (!isAllowedRedirectUri(redirectUri, this.config.allowLoopbackRedirects)) {
      throw new HttpError(400, "invalid_redirect_uri", "Redirect URI not allowlisted");
    }
    const rows = this.sql
      .exec(`SELECT redirect_uris_json, client_name FROM oauth_clients WHERE client_id = ?`, clientId)
      .toArray();
    if (rows.length === 0) {
      throw new HttpError(400, "invalid_client", "Unknown client_id");
    }
    const uris = JSON.parse(String(rows[0].redirect_uris_json)) as string[];
    if (!uris.includes(redirectUri)) {
      throw new HttpError(400, "invalid_redirect_uri", "redirect_uri mismatch");
    }
    return { clientName: String(rows[0].client_name ?? "ChatGPT") };
  }

  startAuthorizeTransaction(input: {
    client_id: string;
    redirect_uri: string;
    response_type: string;
    code_challenge: string;
    code_challenge_method: string;
    scope?: string;
    state?: string;
    resource?: string;
  }): { tx_id: string; csrf_token: string; client_name: string; scope: string } {
    this.ensureSchema();
    const { clientName } = this.validateClientRedirect(input.client_id, input.redirect_uri);
    if (input.response_type !== "code") {
      throw new HttpError(400, "unsupported_response_type", "Only response_type=code is supported");
    }
    if (input.code_challenge_method !== "S256" || !input.code_challenge || input.code_challenge.length < 32) {
      throw new HttpError(400, "invalid_request", "PKCE S256 required");
    }
    const scope = (input.scope ?? "mcp:read").trim() || "mcp:read";
    if (scope !== "mcp:read") {
      throw new HttpError(400, "invalid_scope", "Only mcp:read scope is supported");
    }
    const txId = `tx_${randomToken(16)}`;
    const csrfToken = randomToken(24);
    const now = this.nowMs();
    this.sql.exec(
      `INSERT INTO oauth_transactions (tx_id, csrf_token, client_id, redirect_uri, code_challenge, resource, scope, state, expires_at_ms, consumed_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      txId,
      csrfToken,
      input.client_id,
      input.redirect_uri,
      input.code_challenge,
      input.resource ?? null,
      scope,
      input.state ?? null,
      now + 300_000,
    );
    return { tx_id: txId, csrf_token: csrfToken, client_name: clientName, scope };
  }

  consumeAuthorizeTransaction(
    txId: string,
    csrfToken: string,
  ): {
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    code_challenge_method: string;
    resource?: string;
    state?: string;
  } {
    this.ensureSchema();
    const now = this.nowMs();
    const rows = this.sql
      .exec(
        `UPDATE oauth_transactions
         SET consumed_at_ms = ?
         WHERE tx_id = ? AND consumed_at_ms IS NULL AND expires_at_ms >= ?
         RETURNING csrf_token, client_id, redirect_uri, code_challenge, resource, state`,
        now,
        txId,
        now,
      )
      .toArray();
    if (rows.length === 0) {
      throw new HttpError(400, "invalid_request", "Authorize transaction missing, expired, or already used");
    }
    const row = rows[0];
    if (!constantTimeEqual(String(row.csrf_token), csrfToken)) {
      throw new HttpError(403, "invalid_csrf", "Invalid CSRF token");
    }
    return {
      client_id: String(row.client_id),
      redirect_uri: String(row.redirect_uri),
      code_challenge: String(row.code_challenge),
      code_challenge_method: "S256",
      resource: row.resource ? String(row.resource) : undefined,
      state: row.state ? String(row.state) : undefined,
    };
  }

  private assertPairingNotLocked(bucketKey: string, now: number, correlationId: string): void {
    const rows = this.sql
      .exec(`SELECT failures, window_start_ms, locked_until_ms FROM pairing_failures WHERE bucket_key = ?`, bucketKey)
      .toArray();
    if (rows.length === 0) return;
    const lockedUntil = rows[0].locked_until_ms;
    if (lockedUntil !== null && lockedUntil !== undefined && now < Number(lockedUntil)) {
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        decision: "deny",
        httpStatus: 429,
        reasonCode: "pairing_bruteforce_locked",
      });
      throw new HttpError(429, "pairing_locked", "Too many failed pairing attempts");
    }
  }

  private recordPairingFailure(bucketKey: string, now: number): void {
    const windowMs = this.config.pairingTtlSeconds * 1000;
    const rows = this.sql
      .exec(`SELECT failures, window_start_ms FROM pairing_failures WHERE bucket_key = ?`, bucketKey)
      .toArray();
    if (rows.length === 0 || now - Number(rows[0].window_start_ms) >= windowMs) {
      const locked = 1 >= this.config.pairingMaxAttempts ? now + windowMs : null;
      this.sql.exec(
        `INSERT INTO pairing_failures (bucket_key, failures, window_start_ms, locked_until_ms)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET failures = 1, window_start_ms = excluded.window_start_ms, locked_until_ms = excluded.locked_until_ms`,
        bucketKey,
        now,
        locked,
      );
      return;
    }
    const nextFailures = Number(rows[0].failures) + 1;
    const locked = nextFailures >= this.config.pairingMaxAttempts ? now + windowMs : null;
    this.sql.exec(
      `UPDATE pairing_failures SET failures = ?, locked_until_ms = ? WHERE bucket_key = ?`,
      nextFailures,
      locked,
      bucketKey,
    );
  }

  async authorizeWithPairingCode(
    input: {
      client_id: string;
      redirect_uri: string;
      code_challenge: string;
      code_challenge_method: string;
      pairing_code: string;
      resource?: string;
    },
    correlationId: string,
    callerIp = "unknown",
  ): Promise<{ code: string; user_id: string; device_id: string }> {
    this.ensureSchema();
    this.validateClientRedirect(input.client_id, input.redirect_uri);
    if (input.code_challenge_method !== "S256" || !input.code_challenge) {
      throw new HttpError(400, "invalid_request", "PKCE S256 required");
    }

    const now = this.nowMs();
    const failBucket = `pair_ip:${callerIp}`;
    this.assertPairingNotLocked(failBucket, now, correlationId);

    const normalized = normalizePairingCode(input.pairing_code);
    if (normalized.length < 12) {
      this.recordPairingFailure(failBucket, now);
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        decision: "deny",
        httpStatus: 400,
        reasonCode: "invalid_pairing_code_format",
      });
      throw new HttpError(400, "invalid_pairing_code", "Invalid pairing code");
    }

    const codeHmac = await hmacSha256Hex(this.config.hmacSecret, normalized);
    const rows = this.sql
      .exec(
        `SELECT code_hmac, device_id, expires_at_ms, attempts, consumed_at_ms, locked_at_ms
         FROM pairing_codes WHERE code_hmac = ?`,
        codeHmac,
      )
      .toArray();
    if (rows.length === 0) {
      this.recordPairingFailure(failBucket, now);
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        decision: "deny",
        httpStatus: 400,
        reasonCode: "unknown_pairing_code",
      });
      throw new HttpError(400, "invalid_pairing_code", "Invalid pairing code");
    }
    const row = rows[0];
    const deviceId = String(row.device_id);
    if (row.locked_at_ms !== null && row.locked_at_ms !== undefined) {
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        deviceId,
        decision: "deny",
        httpStatus: 400,
        reasonCode: "pairing_code_locked",
      });
      throw new HttpError(400, "pairing_locked", "Pairing code locked");
    }
    if (row.consumed_at_ms !== null && row.consumed_at_ms !== undefined) {
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        deviceId,
        decision: "deny",
        httpStatus: 400,
        reasonCode: "pairing_code_replay",
      });
      throw new HttpError(400, "pairing_used", "Pairing code already used");
    }
    if (now > Number(row.expires_at_ms)) {
      this.recordAudit({
        correlationId,
        action: "pairing_consume",
        deviceId,
        decision: "deny",
        httpStatus: 400,
        reasonCode: "pairing_code_expired",
      });
      throw new HttpError(400, "pairing_expired", "Pairing code expired");
    }

    const devRows = this.sql
      .exec(`SELECT device_id, owner_user_id, revoked_at_ms FROM devices WHERE device_id = ?`, deviceId)
      .toArray();
    if (devRows.length === 0 || (devRows[0].revoked_at_ms !== null && devRows[0].revoked_at_ms !== undefined)) {
      throw new HttpError(400, "device_unavailable", "Device unavailable or revoked");
    }

    // Atomic one-time consume
    const consumedRows = this.sql
      .exec(
        `UPDATE pairing_codes SET consumed_at_ms = ?, attempts = attempts + 1
         WHERE code_hmac = ? AND consumed_at_ms IS NULL AND locked_at_ms IS NULL AND expires_at_ms >= ?
         RETURNING code_hmac`,
        now,
        codeHmac,
        now,
      )
      .toArray();
    if (consumedRows.length !== 1) {
      throw new HttpError(400, "pairing_used", "Pairing code already used");
    }

    this.sql.exec(`DELETE FROM pairing_failures WHERE bucket_key = ?`, failBucket);

    const existingOwner = devRows[0].owner_user_id ? String(devRows[0].owner_user_id) : null;
    const userId = existingOwner ?? `usr_${randomToken(12)}`;
    if (!existingOwner) {
      this.sql.exec(`UPDATE devices SET owner_user_id = ? WHERE device_id = ?`, userId, deviceId);
    }

    const authCode = randomToken(24);
    const authCodeSha = await sha256Hex(authCode);
    this.sql.exec(
      `INSERT INTO oauth_auth_codes (code_sha256, client_id, user_id, device_id, redirect_uri, code_challenge, resource, expires_at_ms, used_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      authCodeSha,
      input.client_id,
      userId,
      deviceId,
      input.redirect_uri,
      input.code_challenge,
      input.resource ?? null,
      now + 120_000,
    );

    this.recordAudit({
      correlationId,
      action: "pairing_consume",
      userId,
      deviceId,
      decision: "allow",
      httpStatus: 302,
      reasonCode: "paired_and_auth_code_issued",
    });
    return { code: authCode, user_id: userId, device_id: deviceId };
  }

  async exchangeToken(
    input: {
      grant_type: string;
      code?: string;
      client_id: string;
      redirect_uri?: string;
      code_verifier?: string;
      refresh_token?: string;
    },
    correlationId: string,
  ): Promise<{ access_token: string; refresh_token: string; token_type: "Bearer"; expires_in: number }> {
    this.ensureSchema();
    const now = this.nowMs();

    if (input.grant_type === "authorization_code") {
      if (!input.code || !input.redirect_uri || !input.code_verifier) {
        throw new HttpError(400, "invalid_request", "Missing code, redirect_uri, or code_verifier");
      }
      const codeSha = await sha256Hex(input.code);
      const rows = this.sql
        .exec(
          `SELECT code_sha256, client_id, user_id, device_id, redirect_uri, code_challenge, expires_at_ms, used_at_ms
           FROM oauth_auth_codes WHERE code_sha256 = ?`,
          codeSha,
        )
        .toArray();
      if (rows.length === 0) {
        throw new HttpError(400, "invalid_grant", "Invalid authorization code");
      }
      const row = rows[0];
      if (row.used_at_ms !== null && row.used_at_ms !== undefined) {
        throw new HttpError(400, "invalid_grant", "Authorization code already used");
      }
      if (now > Number(row.expires_at_ms)) {
        throw new HttpError(400, "invalid_grant", "Authorization code expired");
      }
      if (String(row.client_id) !== input.client_id || String(row.redirect_uri) !== input.redirect_uri) {
        throw new HttpError(400, "invalid_grant", "client_id or redirect_uri mismatch");
      }
      const computedChallenge = await sha256B64Url(input.code_verifier);
      if (!constantTimeEqual(computedChallenge, String(row.code_challenge))) {
        throw new HttpError(400, "invalid_grant", "PKCE verification failed");
      }
      const consumed = this.sql
        .exec(
          `UPDATE oauth_auth_codes SET used_at_ms = ?
           WHERE code_sha256 = ? AND used_at_ms IS NULL AND expires_at_ms >= ?
           RETURNING code_sha256`,
          now,
          codeSha,
          now,
        )
        .toArray();
      if (consumed.length !== 1) {
        throw new HttpError(400, "invalid_grant", "Authorization code already used");
      }

      const familyId = `fam_${randomToken(10)}`;
      return await this.issueTokenPair(
        familyId,
        String(row.user_id),
        String(row.device_id),
        input.client_id,
        correlationId,
      );
    }

    if (input.grant_type === "refresh_token") {
      if (!input.refresh_token) {
        throw new HttpError(400, "invalid_request", "Missing refresh_token");
      }
      const refSha = await sha256Hex(input.refresh_token);
      const rows = this.sql
        .exec(
          `SELECT token_sha256, token_type, family_id, user_id, device_id, client_id, expires_at_ms, revoked_at_ms
           FROM oauth_tokens WHERE token_sha256 = ?`,
          refSha,
        )
        .toArray();
      if (rows.length === 0 || String(rows[0].token_type) !== "refresh") {
        throw new HttpError(400, "invalid_grant", "Invalid refresh_token");
      }
      const row = rows[0];
      if (row.revoked_at_ms !== null && row.revoked_at_ms !== undefined) {
        // Refresh token reuse detection -> revoke entire token family immediately.
        this.sql.exec(
          `UPDATE oauth_tokens SET revoked_at_ms = ? WHERE family_id = ? AND revoked_at_ms IS NULL`,
          now,
          String(row.family_id),
        );
        this.recordAudit({
          correlationId,
          action: "oauth_token_refresh",
          userId: String(row.user_id),
          deviceId: String(row.device_id),
          decision: "deny",
          httpStatus: 400,
          reasonCode: "refresh_token_reuse_revoked_family",
        });
        throw new HttpError(400, "invalid_grant", "Refresh token revoked");
      }
      if (now > Number(row.expires_at_ms) || String(row.client_id) !== input.client_id) {
        throw new HttpError(400, "invalid_grant", "Refresh token expired or client mismatch");
      }
      // Rotate refresh token atomically
      const rotated = this.sql
        .exec(
          `UPDATE oauth_tokens SET revoked_at_ms = ?
           WHERE token_sha256 = ? AND revoked_at_ms IS NULL
           RETURNING token_sha256`,
          now,
          refSha,
        )
        .toArray();
      if (rotated.length !== 1) {
        throw new HttpError(400, "invalid_grant", "Refresh token already rotated");
      }
      return await this.issueTokenPair(
        String(row.family_id),
        String(row.user_id),
        String(row.device_id),
        input.client_id,
        correlationId,
      );
    }

    throw new HttpError(400, "unsupported_grant_type", "Unsupported grant_type");
  }

  private async issueTokenPair(
    familyId: string,
    userId: string,
    deviceId: string,
    clientId: string,
    correlationId: string,
  ): Promise<{ access_token: string; refresh_token: string; token_type: "Bearer"; expires_in: number }> {
    const devRows = this.sql
      .exec(`SELECT owner_user_id, revoked_at_ms FROM devices WHERE device_id = ?`, deviceId)
      .toArray();
    if (
      devRows.length === 0 ||
      (devRows[0].revoked_at_ms !== null && devRows[0].revoked_at_ms !== undefined) ||
      String(devRows[0].owner_user_id) !== userId
    ) {
      throw new HttpError(400, "invalid_grant", "Device revoked or tenant mismatch");
    }

    const now = this.nowMs();
    const accessToken = `zf_at_${randomToken(32)}`;
    const refreshToken = `zf_rt_${randomToken(32)}`;
    const accessSha = await sha256Hex(accessToken);
    const refreshSha = await sha256Hex(refreshToken);

    this.sql.exec(
      `INSERT INTO oauth_tokens (token_sha256, token_type, family_id, user_id, device_id, client_id, expires_at_ms, revoked_at_ms)
       VALUES (?, 'access', ?, ?, ?, ?, ?, NULL), (?, 'refresh', ?, ?, ?, ?, ?, NULL)`,
      accessSha,
      familyId,
      userId,
      deviceId,
      clientId,
      now + 3600_000,
      refreshSha,
      familyId,
      userId,
      deviceId,
      clientId,
      now + 7 * 86_400_000,
    );

    this.recordAudit({
      correlationId,
      action: "oauth_token_issue",
      userId,
      deviceId,
      decision: "allow",
      httpStatus: 200,
      reasonCode: "token_pair_issued",
    });
    return { access_token: accessToken, refresh_token: refreshToken, token_type: "Bearer", expires_in: 3600 };
  }

  async revokeToken(token: string, correlationId: string): Promise<void> {
    this.ensureSchema();
    const tokenSha = await sha256Hex(token);
    const rows = this.sql
      .exec(`SELECT family_id, user_id, device_id FROM oauth_tokens WHERE token_sha256 = ?`, tokenSha)
      .toArray();
    if (rows.length === 0) return;
    const now = this.nowMs();
    const row = rows[0];
    this.sql.exec(
      `UPDATE oauth_tokens SET revoked_at_ms = ? WHERE family_id = ? AND revoked_at_ms IS NULL`,
      now,
      String(row.family_id),
    );
    this.recordAudit({
      correlationId,
      action: "oauth_revoke",
      userId: String(row.user_id),
      deviceId: String(row.device_id),
      decision: "allow",
      httpStatus: 200,
      reasonCode: "token_family_revoked",
    });
  }

  async verifyAccessToken(
    bearerToken: string,
    correlationId: string,
  ): Promise<{ user_id: string; device_id: string; client_id: string; allow_staged_writes: boolean }> {
    this.ensureSchema();
    const tokenSha = await sha256Hex(bearerToken);
    const rows = this.sql
      .exec(
        `SELECT token_type, user_id, device_id, client_id, expires_at_ms, revoked_at_ms
         FROM oauth_tokens WHERE token_sha256 = ?`,
        tokenSha,
      )
      .toArray();
    if (rows.length === 0 || String(rows[0].token_type) !== "access") {
      throw new HttpError(401, "invalid_token", "Invalid access token");
    }
    const row = rows[0];
    if (row.revoked_at_ms !== null && row.revoked_at_ms !== undefined) {
      throw new HttpError(401, "token_revoked", "Token revoked");
    }
    if (this.nowMs() > Number(row.expires_at_ms)) {
      throw new HttpError(401, "token_expired", "Token expired");
    }

    const userId = String(row.user_id);
    const deviceId = String(row.device_id);
    const devRows = this.sql
      .exec(`SELECT owner_user_id, allow_staged_writes, revoked_at_ms FROM devices WHERE device_id = ?`, deviceId)
      .toArray();
    if (devRows.length === 0 || (devRows[0].revoked_at_ms !== null && devRows[0].revoked_at_ms !== undefined)) {
      throw new HttpError(401, "device_revoked", "Bound device revoked");
    }
    if (String(devRows[0].owner_user_id) !== userId) {
      this.recordAudit({
        correlationId,
        action: "mcp_auth",
        userId,
        deviceId,
        decision: "deny",
        httpStatus: 403,
        reasonCode: "cross_tenant_binding_mismatch",
      });
      throw new HttpError(403, "tenant_mismatch", "User not bound to target device");
    }
    return {
      user_id: userId,
      device_id: deviceId,
      client_id: String(row.client_id),
      allow_staged_writes: Number(devRows[0].allow_staged_writes ?? 0) === 1,
    };
  }

  // --- MCP Streamable HTTP JSON-RPC ---

  async handleMcpRpc(
    grant: { user_id: string; device_id: string; allow_staged_writes?: boolean },
    rpc: Record<string, unknown>,
    clientIp: string,
    correlationId: string,
    dispatchTimeoutMs = this.config.commandTimeoutMs,
  ): Promise<Record<string, unknown> | null> {
    this.checkRateLimit(`ip:${clientIp}`, this.config.rateLimitIpPerMin, correlationId, {
      action: "mcp_rpc",
      userId: grant.user_id,
      deviceId: grant.device_id,
    });
    this.checkRateLimit(`user:${grant.user_id}`, this.config.rateLimitUserPerMin, correlationId, {
      action: "mcp_rpc",
      userId: grant.user_id,
      deviceId: grant.device_id,
    });
    this.checkRateLimit(`device:${grant.device_id}`, this.config.rateLimitDevicePerMin, correlationId, {
      action: "mcp_rpc",
      userId: grant.user_id,
      deviceId: grant.device_id,
    });

    if (rpc.id === undefined) {
      return null;
    }

    const rpcId = rpc.id ?? null;
    const method = String(rpc.method ?? "");

    if (method === "ping") {
      return { jsonrpc: "2.0", id: rpcId, result: {} };
    }

    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false, subscribe: false },
          },
          serverInfo: { name: "mcp-code-zero-friction-gateway", version: "0.3.0" },
        },
      };
    }

    if (method === "resources/list") {
      return {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          resources: [
            {
              uri: APP_CHAT_WIDGET_URI,
              name: "app_chat_bridge_widget",
              title: "MCP Code App Chat Bridge",
              description:
                "Interactive ChatGPT widget that polls read_app_chat while mounted and forwards each new desktop message once via window.openai.sendFollowUpMessage.",
              mimeType: APP_CHAT_WIDGET_MIME_TYPE,
              _meta: {
                "openai/widgetPrefersBorder": true,
                "openai/widgetDescription":
                  "Auto-forwards new MCP Code Desktop messages into the active ChatGPT conversation while mounted.",
              },
            },
          ],
        },
      };
    }

    if (method === "resources/templates/list") {
      return {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          resourceTemplates: [],
        },
      };
    }

    if (method === "resources/read") {
      const params = (rpc.params ?? {}) as Record<string, unknown>;
      const uri = String(params.uri ?? "");
      if (uri !== APP_CHAT_WIDGET_URI) {
        return {
          jsonrpc: "2.0",
          id: rpcId,
          error: { code: -32602, message: `Unknown resource URI: ${uri}` },
        };
      }
      return {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          contents: [
            {
              uri: APP_CHAT_WIDGET_URI,
              mimeType: APP_CHAT_WIDGET_MIME_TYPE,
              text: renderAppChatBridgeWidgetHtml(),
            },
          ],
        },
      };
    }

    if (method === "tools/list") {
      const readAnnotations = {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      };
      return {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          tools: [
            {
              name: "device_status",
              description: "Check whether the bound local desktop device is online.",
              inputSchema: { type: "object", properties: {}, additionalProperties: false },
              annotations: readAnnotations,
              _meta: {
                "openai/outputTemplate": APP_CHAT_WIDGET_URI,
                "openai/widgetAccessible": true,
                "openai/toolInvocation/invoking": "Checking MCP Code Desktop status…",
                "openai/toolInvocation/invoked": "MCP Code Desktop bridge active",
              },
            },
            {
              name: "list_files",
              description: "List files in the bound local project (read-only).",
              inputSchema: {
                type: "object",
                properties: {
                  path: { type: "string", default: "." },
                  offset: { type: "integer", minimum: 0, default: 0 },
                  limit: { type: "integer", minimum: 1, maximum: 100, default: 50 },
                },
                additionalProperties: false,
              },
              annotations: readAnnotations,
            },
            {
              name: "read_file",
              description: "Read a UTF-8 file from the bound local project (read-only).",
              inputSchema: {
                type: "object",
                properties: {
                  path: { type: "string" },
                  start_line: { type: "integer", minimum: 1, default: 1 },
                  max_lines: { type: "integer", minimum: 1, maximum: 200, default: 120 },
                },
                required: ["path"],
                additionalProperties: false,
              },
              annotations: readAnnotations,
            },
            {
              name: "read_app_chat",
              description: "Read recent messages and any pending user messages/commands sent from the MCP Code Desktop app chat.",
              inputSchema: {
                type: "object",
                properties: {
                  limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
                },
                additionalProperties: false,
              },
              annotations: readAnnotations,
              _meta: {
                "openai/outputTemplate": APP_CHAT_WIDGET_URI,
                "openai/widgetAccessible": true,
                "openai/toolInvocation/invoking": "Checking MCP Code Desktop chat…",
                "openai/toolInvocation/invoked": "MCP Code Desktop chat bridge active",
              },
            },
            {
              name: "reply_app_chat",
              description: "Send a reply back to a pending user command (command_id) in the MCP Code Desktop app chat.",
              inputSchema: {
                type: "object",
                properties: {
                  command_id: { type: "string" },
                  text: { type: "string" },
                },
                required: ["command_id", "text"],
                additionalProperties: false,
              },
              annotations: {
                readOnlyHint: false,
                destructiveHint: false,
                idempotentHint: false,
                openWorldHint: false,
              },
              _meta: {
                "openai/widgetAccessible": true,
                "openai/toolInvocation/invoking": "Sending reply to MCP Code Desktop…",
                "openai/toolInvocation/invoked": "Reply delivered to MCP Code Desktop",
              },
            },
            {
              name: "write_file",
              description:
                "Propose creating or replacing a UTF-8 file in the bound local project. Stages a pending diff that requires explicit local desktop approval before touching disk (requires 'Allow staged edits' enabled in MCP Code Desktop Settings → Connections).",
              inputSchema: {
                type: "object",
                properties: {
                  path: { type: "string" },
                  content: { type: "string" },
                },
                required: ["path", "content"],
                additionalProperties: false,
              },
              annotations: {
                readOnlyHint: false,
                destructiveHint: false,
                idempotentHint: false,
                openWorldHint: false,
              },
            },
          ],
        },
      };
    }

    if (method === "tools/call") {
      const params = (rpc.params ?? {}) as Record<string, unknown>;
      const toolName = String(params.name ?? "");
      const rawArgs = params.arguments ?? {};
      if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
        return this.mcpToolError(rpcId, "Tool arguments must be an object");
      }
      const args = rawArgs as Record<string, unknown>;

      const isReadOnly = isReadOnlyToolAllowed(toolName);
      const isChatReply = isChatReplyToolAllowed(toolName);
      const isStagedWrite = isStagedWriteToolAllowed(toolName);
      if (!isReadOnly && !isChatReply && !isStagedWrite) {
        this.recordAudit({
          correlationId,
          action: "mcp_tool_call",
          toolName,
          userId: grant.user_id,
          deviceId: grant.device_id,
          decision: "deny",
          httpStatus: 403,
          reasonCode: "write_or_unknown_tool_blocked",
        });
        return this.mcpToolError(
          rpcId,
          "Tool blocked: Gateway is read-only; any future write operation requires explicit local desktop approval.",
        );
      }

      if (isStagedWrite && !grant.allow_staged_writes) {
        this.recordAudit({
          correlationId,
          action: "mcp_tool_call",
          toolName,
          userId: grant.user_id,
          deviceId: grant.device_id,
          decision: "deny",
          httpStatus: 403,
          reasonCode: "read_only_mode_write_blocked",
        });
        return this.mcpToolError(
          rpcId,
          "Tool blocked: Gateway is in Read-only mode. Enable 'Allow staged edits' in MCP Code Desktop Settings → Connections (and reconnect) to propose staged diffs for local desktop approval.",
        );
      }

      if (toolName === "device_status") {
        const argCheck = sanitizeToolArguments(toolName, args);
        if (!argCheck.ok) {
          this.recordAudit({
            correlationId,
            action: "mcp_tool_call",
            toolName,
            userId: grant.user_id,
            deviceId: grant.device_id,
            decision: "deny",
            httpStatus: 400,
            reasonCode: argCheck.reason,
          });
          return this.mcpToolError(rpcId, `Rejected tool arguments (${argCheck.reason})`);
        }
        const devRows = this.sql
          .exec(`SELECT label, last_seen_ms, revoked_at_ms FROM devices WHERE device_id = ?`, grant.device_id)
          .toArray();
        const notRevoked =
          devRows.length > 0 && (devRows[0].revoked_at_ms === null || devRows[0].revoked_at_ms === undefined);
        const wsLive = this.isWsConnected ? this.isWsConnected(grant.device_id) : false;
        const active = notRevoked && (wsLive || this.nowMs() - Number(devRows[0].last_seen_ms) < 35_000);
        this.recordAudit({
          correlationId,
          action: "mcp_tool_call",
          toolName: "device_status",
          userId: grant.user_id,
          deviceId: grant.device_id,
          decision: "allow",
          httpStatus: 200,
          reasonCode: active ? "device_online" : "device_offline",
        });
        return {
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            content: [{ type: "text", text: JSON.stringify({ connected: active, device_id: grant.device_id }) }],
            structuredContent: { connected: active, device_id: grant.device_id },
            isError: false,
          },
        };
      }

      const argCheck = sanitizeToolArguments(toolName, args);
      if (!argCheck.ok) {
        this.recordAudit({
          correlationId,
          action: "mcp_tool_call",
          toolName,
          userId: grant.user_id,
          deviceId: grant.device_id,
          decision: "deny",
          httpStatus: 400,
          reasonCode: argCheck.reason,
        });
        return this.mcpToolError(rpcId, `Rejected unsafe path or arguments (${argCheck.reason})`);
      }

      if (toolName === "read_app_chat" && (argCheck.cleanArgs.ack_command_id || argCheck.cleanArgs.release_command_id)) {
        const tenantKey = `${grant.user_id}:${grant.device_id}`;
        const now = this.nowMs();
        if (typeof argCheck.cleanArgs.ack_command_id === "string") {
          const ackId = argCheck.cleanArgs.ack_command_id;
          this.sql.exec(
            `INSERT INTO app_chat_dispatch (tenant_key, command_id, status, lease_until_ms, forwarded_at_ms, updated_at_ms)
             VALUES (?, ?, 'forwarded', ?, ?, ?)
             ON CONFLICT(tenant_key, command_id) DO UPDATE SET
               status = 'forwarded',
               lease_until_ms = excluded.lease_until_ms,
               forwarded_at_ms = excluded.forwarded_at_ms,
               updated_at_ms = excluded.updated_at_ms`,
            tenantKey,
            ackId,
            now + 300_000,
            now,
            now,
          );
          return {
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [{ type: "text", text: JSON.stringify({ ok: true, ack_command_id: ackId, status: "forwarded" }) }],
              structuredContent: { ok: true, ack_command_id: ackId, status: "forwarded" },
              isError: false,
            },
          };
        }
        if (typeof argCheck.cleanArgs.release_command_id === "string") {
          const relId = argCheck.cleanArgs.release_command_id;
          this.sql.exec(
            `DELETE FROM app_chat_dispatch WHERE tenant_key = ? AND command_id = ? AND status = 'leased'`,
            tenantKey,
            relId,
          );
          return {
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [{ type: "text", text: JSON.stringify({ ok: true, release_command_id: relId, released: true }) }],
              structuredContent: { ok: true, release_command_id: relId, released: true },
              isError: false,
            },
          };
        }
      }

      this.assertConcurrencyWithinLimit(grant.user_id, grant.device_id, toolName, correlationId);

      const claimFreshOnly = toolName === "read_app_chat" && argCheck.cleanArgs.claim_fresh_only === true;
      const relayArgs =
        toolName === "read_app_chat" ? { limit: argCheck.cleanArgs.limit } : argCheck.cleanArgs;

      const cmdId = `cmd_${randomToken(12)}`;
      const now = this.nowMs();
      this.sql.exec(
        `INSERT INTO relay_commands (cmd_id, device_id, user_id, tool_name, args_json, status, created_at_ms)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
        cmdId,
        grant.device_id,
        grant.user_id,
        toolName,
        JSON.stringify(relayArgs),
        now,
      );

      if (this.onCommandEnqueued) {
        const pushed = this.onCommandEnqueued(grant.device_id, {
          cmd_id: cmdId,
          tool_name: toolName,
          arguments: relayArgs,
        });
        if (pushed) {
          this.sql.exec(`UPDATE relay_commands SET status = 'dispatched' WHERE cmd_id = ?`, cmdId);
        }
      }

      const outcome = await new Promise<CommandOutcome>((resolve) => {
        const timer = setTimeout(() => {
          this.waiters.delete(cmdId);
          this.sql.exec(`DELETE FROM relay_commands WHERE cmd_id = ?`, cmdId);
          resolve({ ok: false, error: "Bound desktop device is offline or timed out" });
        }, dispatchTimeoutMs);
        this.waiters.set(cmdId, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
      });

      const decision: AuditDecision = outcome.ok ? "allow" : "error";
      this.recordAudit({
        correlationId,
        action: "mcp_tool_call",
        toolName,
        userId: grant.user_id,
        deviceId: grant.device_id,
        decision,
        httpStatus: outcome.ok ? 200 : 503,
        reasonCode: outcome.ok ? "ok" : "relay_error_or_offline",
      });

      if (!outcome.ok) {
        return this.mcpToolError(rpcId, outcome.error ?? "Device offline");
      }

      let finalResult = outcome.result ?? {};
      if (claimFreshOnly && finalResult && typeof finalResult === "object") {
        finalResult = this.claimNewestFreshAppChatCommand(grant.user_id, grant.device_id, finalResult as Record<string, unknown>);
      }

      const reply: Record<string, unknown> = {
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          content: [{ type: "text", text: JSON.stringify(finalResult) }],
          structuredContent: finalResult,
          isError: false,
        },
      };
      const replyBytes = new TextEncoder().encode(JSON.stringify(reply)).byteLength;
      if (replyBytes > this.config.maxReadBytes) {
        this.recordAudit({
          correlationId,
          action: "mcp_tool_call",
          toolName,
          userId: grant.user_id,
          deviceId: grant.device_id,
          decision: "deny",
          httpStatus: 413,
          reasonCode: "response_exceeds_max_read_bytes",
        });
        return this.mcpToolError(rpcId, "Response exceeds maximum allowed read size");
      }
      return reply;
    }

    return {
      jsonrpc: "2.0",
      id: rpcId,
      error: { code: -32601, message: "Method not found" },
    };
  }

  private claimNewestFreshAppChatCommand(
    userId: string,
    deviceId: string,
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const now = this.nowMs();
    const freshTtlMs = 300_000; // 5 minutes TTL: catches commands queued before mount without replaying old backlog
    const leaseMs = 20_000;
    const tenantKey = `${userId}:${deviceId}`;
    this.sql.exec(`DELETE FROM app_chat_dispatch WHERE updated_at_ms < ?`, now - 86_400_000);

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const repliedIds = new Set<string>();
    for (const msg of messages) {
      if (msg && typeof msg === "object") {
        const rec = msg as Record<string, unknown>;
        if (rec.role === "assistant" && typeof rec.command_id === "string" && rec.command_id.trim()) {
          repliedIds.add(rec.command_id.trim());
        }
      }
    }

    const pending = Array.isArray(payload.pending_commands) ? payload.pending_commands : [];
    let chosen: Record<string, unknown> | null = null;
    let chosenCreatedMs = -1;

    for (const item of pending) {
      if (!item || typeof item !== "object") continue;
      const cmd = item as Record<string, unknown>;
      const cid = typeof cmd.command_id === "string" ? cmd.command_id.trim() : "";
      const text = typeof cmd.text === "string" ? cmd.text.trim() : "";
      const status = typeof cmd.status === "string" ? cmd.status : "waiting";
      if (!cid || !text) continue;
      if (status !== "queued" && status !== "waiting" && status !== "dispatched") continue;
      if (repliedIds.has(cid)) continue;

      const rawTs = typeof cmd.created_at === "string" ? cmd.created_at.trim() : "";
      if (!rawTs) continue;
      const iso = !rawTs.includes("T") && rawTs.includes(" ") ? `${rawTs.replace(" ", "T")}Z` : rawTs;
      const createdMs = Date.parse(iso);
      if (!Number.isFinite(createdMs) || now - createdMs > freshTtlMs) continue;

      const existing = this.sql
        .exec(`SELECT status, lease_until_ms FROM app_chat_dispatch WHERE tenant_key = ? AND command_id = ?`, tenantKey, cid)
        .toArray();
      if (existing.length > 0) {
        const st = String(existing[0].status ?? "");
        const leaseUntil = Number(existing[0].lease_until_ms ?? 0);
        if (st === "forwarded") continue;
        if (st === "leased" && leaseUntil > now) continue;
      }

      if (createdMs >= chosenCreatedMs) {
        chosen = cmd;
        chosenCreatedMs = createdMs;
      }
    }

    if (!chosen) {
      return { ...payload, pending_commands: [] };
    }

    const chosenId = String(chosen.command_id).trim();
    this.sql.exec(
      `INSERT INTO app_chat_dispatch (tenant_key, command_id, status, lease_until_ms, forwarded_at_ms, updated_at_ms)
       VALUES (?, ?, 'leased', ?, NULL, ?)
       ON CONFLICT(tenant_key, command_id) DO UPDATE SET
         status = 'leased',
         lease_until_ms = excluded.lease_until_ms,
         forwarded_at_ms = NULL,
         updated_at_ms = excluded.updated_at_ms`,
      tenantKey,
      chosenId,
      now + leaseMs,
      now,
    );

    return { ...payload, pending_commands: [chosen], claimed_command_id: chosenId };
  }

  private mcpToolError(rpcId: unknown, message: string): Record<string, unknown> {
    return {
      jsonrpc: "2.0",
      id: rpcId,
      result: {
        content: [{ type: "text", text: message }],
        isError: true,
      },
    };
  }
}
