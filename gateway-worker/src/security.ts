const FORBIDDEN_SEGMENTS = new Set([
  ".env",
  ".git",
  ".ssh",
  ".aws",
  ".npmrc",
  ".pypirc",
  "id_rsa",
  "id_ed25519",
  "secrets.json",
  "credentials.json",
]);

const FORBIDDEN_SUFFIXES = [".pem", ".key", ".pfx", ".p12", ".kdbx"];

export function validateOrigin(originHeader: string | null, allowedOrigins: string[]): boolean {
  // Non-browser clients (e.g. desktop / server-to-server) omit Origin.
  if (!originHeader) return true;
  return allowedOrigins.includes(originHeader.trim());
}

export function isAllowedRedirectUri(uri: string, allowLoopback: boolean): boolean {
  if (!uri || /\s/.test(uri)) return false;
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }
  if (parsed.hash) return false;
  if (parsed.protocol === "https:" && parsed.hostname === "chatgpt.com") {
    if (parsed.pathname === "/connector_platform_oauth_redirect") return true;
    if (parsed.pathname.startsWith("/connector/oauth/") && parsed.pathname.length > "/connector/oauth/".length) {
      return true;
    }
    return false;
  }
  if (parsed.protocol === "https:" && parsed.hostname === "platform.openai.com") {
    return parsed.pathname.length > 1;
  }
  if (
    allowLoopback &&
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
    parsed.port !== ""
  ) {
    return true;
  }
  return false;
}

export function validateReadOnlyPath(
  rawPath: unknown,
): { ok: true; normalized: string } | { ok: false; reason: string } {
  if (typeof rawPath !== "string") {
    return { ok: false, reason: "invalid_path_type" };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed === ".") {
    return { ok: true, normalized: "." };
  }
  if (trimmed.length > 512) {
    return { ok: false, reason: "path_too_long" };
  }
  if (trimmed.includes("\0") || trimmed.includes("\\") || trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed)) {
    return { ok: false, reason: "path_traversal_or_absolute" };
  }
  const segments = trimmed.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      return { ok: false, reason: "path_traversal" };
    }
    const lower = seg.toLowerCase();
    if (FORBIDDEN_SEGMENTS.has(lower) || lower.startsWith(".env.")) {
      return { ok: false, reason: "secret_file_blocked" };
    }
    for (const suffix of FORBIDDEN_SUFFIXES) {
      if (lower.endsWith(suffix)) {
        return { ok: false, reason: "secret_file_blocked" };
      }
    }
  }
  return { ok: true, normalized: segments.join("/") };
}

export function isReadOnlyToolAllowed(toolName: string): boolean {
  return toolName === "device_status" || toolName === "list_files" || toolName === "read_file" || toolName === "read_app_chat";
}

export function isChatReplyToolAllowed(toolName: string): boolean {
  return toolName === "reply_app_chat";
}

export function isStagedWriteToolAllowed(toolName: string): boolean {
  return toolName === "write_file";
}

export function sanitizeToolArguments(
  toolName: string,
  args: Record<string, unknown>,
  maxWriteBytes = 49_152,
): { ok: true; cleanArgs: Record<string, unknown> } | { ok: false; reason: string } {
  const keys = Object.keys(args);
  if (toolName === "device_status") {
    if (keys.length > 0) return { ok: false, reason: "unexpected_tool_arguments" };
    return { ok: true, cleanArgs: {} };
  }

  if (toolName === "list_files") {
    const allowed = new Set(["path", "offset", "limit"]);
    if (keys.some((k) => !allowed.has(k))) {
      return { ok: false, reason: "unexpected_tool_arguments" };
    }
    const pathCheck = validateReadOnlyPath(args.path ?? ".");
    if (!pathCheck.ok) return pathCheck;
    const offset = Number.isInteger(args.offset) ? Math.max(0, Number(args.offset)) : 0;
    const limit = Number.isInteger(args.limit) ? Math.min(100, Math.max(1, Number(args.limit))) : 50;
    return { ok: true, cleanArgs: { path: pathCheck.normalized, offset, limit } };
  }

  if (toolName === "read_file") {
    const allowed = new Set(["path", "start_line", "max_lines"]);
    if (keys.some((k) => !allowed.has(k))) {
      return { ok: false, reason: "unexpected_tool_arguments" };
    }
    if (typeof args.path !== "string" || args.path.trim() === "") {
      return { ok: false, reason: "missing_path" };
    }
    const pathCheck = validateReadOnlyPath(args.path);
    if (!pathCheck.ok) return pathCheck;
    const startLine = Number.isInteger(args.start_line) ? Math.max(1, Number(args.start_line)) : 1;
    const maxLines = Number.isInteger(args.max_lines) ? Math.min(200, Math.max(1, Number(args.max_lines))) : 120;
    return { ok: true, cleanArgs: { path: pathCheck.normalized, start_line: startLine, max_lines: maxLines } };
  }

  if (toolName === "read_app_chat") {
    const allowed = new Set(["limit", "claim_fresh_only", "ack_command_id", "release_command_id"]);
    if (keys.some((k) => !allowed.has(k))) {
      return { ok: false, reason: "unexpected_tool_arguments" };
    }
    const limit = Number.isInteger(args.limit) ? Math.min(50, Math.max(1, Number(args.limit))) : 20;
    const cleanArgs: Record<string, unknown> = { limit };
    if (args.claim_fresh_only !== undefined) {
      if (typeof args.claim_fresh_only !== "boolean") {
        return { ok: false, reason: "invalid_claim_fresh_only" };
      }
      cleanArgs.claim_fresh_only = args.claim_fresh_only;
    }
    for (const idKey of ["ack_command_id", "release_command_id"] as const) {
      if (args[idKey] !== undefined) {
        const cid = typeof args[idKey] === "string" ? args[idKey].trim() : "";
        if (!cid || cid.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(cid)) {
          return { ok: false, reason: "invalid_command_id" };
        }
        cleanArgs[idKey] = cid;
      }
    }
    return { ok: true, cleanArgs };
  }

  if (toolName === "reply_app_chat") {
    const allowed = new Set(["command_id", "text"]);
    if (keys.some((k) => !allowed.has(k))) {
      return { ok: false, reason: "unexpected_tool_arguments" };
    }
    const cmdId = typeof args.command_id === "string" ? args.command_id.trim() : "";
    if (!cmdId || cmdId.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(cmdId)) {
      return { ok: false, reason: "invalid_command_id" };
    }
    if (typeof args.text !== "string" || args.text.trim() === "") {
      return { ok: false, reason: "missing_reply_text" };
    }
    if (args.text.length > 20_000) {
      return { ok: false, reason: "reply_text_too_large" };
    }
    return { ok: true, cleanArgs: { command_id: cmdId, text: args.text.trim() } };
  }

  if (toolName === "write_file") {
    const allowed = new Set(["path", "content"]);
    if (keys.some((k) => !allowed.has(k))) {
      return { ok: false, reason: "unexpected_tool_arguments" };
    }
    if (typeof args.path !== "string" || args.path.trim() === "") {
      return { ok: false, reason: "missing_path" };
    }
    const pathCheck = validateReadOnlyPath(args.path);
    if (!pathCheck.ok) return pathCheck;
    if (typeof args.content !== "string") {
      return { ok: false, reason: "invalid_content_type" };
    }
    if (new TextEncoder().encode(args.content).byteLength > maxWriteBytes) {
      return { ok: false, reason: "write_content_too_large" };
    }
    return { ok: true, cleanArgs: { path: pathCheck.normalized, content: args.content } };
  }

  return { ok: false, reason: "unknown_tool" };
}

export function makeCorrelationId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return `corr_${hex}`;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
