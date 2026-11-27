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

export function validateReadOnlyPath(rawPath: unknown): { ok: true; normalized: string } | { ok: false; reason: string } {
  if (typeof rawPath !== "string") {
    return { ok: false, reason: "invalid_path_type" };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed === ".") {
    return { ok: true, normalized: "." };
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
  return toolName === "device_status" || toolName === "list_files" || toolName === "read_file";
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
