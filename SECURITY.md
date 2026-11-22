# Security Policy

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

Report vulnerabilities privately through **GitHub Private Vulnerability Reporting**:

- Open [**Report a vulnerability**](https://github.com/Axz-o/MCPCode/security/advisories/new) on GitHub Security Advisories.

Please include:

- Affected component (`mcp_code/`, `ui/`, `ui/src-tauri/`, or `website/` / Supabase RLS)
- Steps to reproduce or proof of concept
- Potential impact and any suggested mitigation

You should receive an acknowledgment as soon as possible while the issue is reproduced and patched.

## Security Architecture & Boundaries

Details of MCP Code’s local security model are documented in [`docs/SECURITY.md`](docs/SECURITY.md):

- **Read-only by default**: newly added projects allow `read` only; `edit`, `delete`, and `build` must be enabled per project.
- **Approval-gated disk writes**: MCP and AI API write/delete proposals queue diffs for explicit user approval before modifying files on disk.
- **Loopback-only MCP server**: Local MCP binds strictly to `127.0.0.1` (`8765` by default) and requires a locally stored Bearer token (`%LOCALAPPDATA%\MCP Code\mcp-token.txt`).
- **Secure credential storage**: AI provider keys and Tunnel credentials are stored in Windows secure credential storage, never in plaintext repo files.
- **Trusted external link allowlist**: the desktop shell limits external links to trusted HTTPS hosts (`chatgpt.com`, `github.com`, `axz-o.github.io`, `ax-labs.github.io`, `platform.openai.com`, `developers.openai.com`).
- **Website `/admin/` isolation**: the public website uses only the Supabase publishable key; `/admin/` statistics require owner-scoped **Email + Password + TOTP (`aal2`)** enforced by PostgreSQL RLS, while `SUPABASE_SERVICE_ROLE_KEY` stays strictly in GitHub Actions / server-side jobs.
