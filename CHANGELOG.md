# Changelog

All notable user-facing changes to **MCP Code** are documented in this file.

## [0.1.3] - 2026-11-21

### Added

- Unified **Review changes** card in Chat with collapsible file rows (`New`, `Edited`, `Deleted`), per-file `+`/`-` line counts, inline diff preview, and **Reject all** / **Accept all** actions.
- **Accent color** picker in **Settings → Appearance** (`Blue`, `Sage`, `Teal`, `Plum`, `Graphite`).

## [0.1.2] - 2026-11-21

### Added

- Inline bulk **Approve all** / **Reject all** controls for pending changes directly in the Chat timeline.

### Fixed

- Cleaned up orphaned `tunnel-client.exe` processes before starting Secure Tunnel and surfaced the last tunnel log line on startup failure.
- Fixed button icon/label wrapping in **Settings → Connections** and added a **Simple / Advanced** mode switch.

## [0.1.1] - 2026-11-21

### Added

- Bulk **Approve all** and **Reject all** actions in **Settings → Approvals**.

## [0.1.0] - 2026-11-16

### Added

- Aurora desktop UI built with React, TypeScript, Vite, Motion, and Tauri v2, backed by a private Python MCP sidecar.
- Local Streamable HTTP MCP server (`127.0.0.1:8765/mcp`) with Bearer token authentication and per-project permissions (`read`, `edit`, `delete`, `build`).
- **Mico Chat** supporting both **MCP** (paired with ChatGPT Web via pairing codes) and direct **API** providers.
- **Secure Tunnel** lifecycle management, diagnostics, DPAPI credential storage, and **Quick Setup** checklist.
- **Meet Mico** first-run onboarding, Dark/Light themes, and GitHub Releases update checks.
