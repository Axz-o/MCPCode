# Changelog

All notable user-facing changes to **MCP Code** are documented in this file. Unreleased notes for upcoming changes live in [`changelog.d/`](changelog.d/README.md).

## [Unreleased]

## [0.3.0] - 2026-11-28

### Added

- **Zero Friction Gateway**: Permanent Cloudflare Workers Free Streamable HTTP MCP gateway (`https://mcp-code-gateway.axooff.workers.dev/mcp`) with OAuth 2.1/PKCE, one-time 12-character pairing codes, Ed25519 outbound desktop relay, Windows DPAPI secret storage, and automatic session resume across restarts (respecting revocation).
- **ChatGPT MCP Auto-Bridge Widget**: Custom `text/html+skybridge` widget mounted on `device_status` and `read_app_chat` with server-side atomic claim/lease (`5 min` TTL) and `sendFollowUpMessage` forwarding while actively mounted in an open ChatGPT conversation.
- **Staged Edits with Local Approval**: Default **Read-only** mode with explicit **Read-only** / **Staged edits enabled** indicator and quick toggle; `write_file` stages pending diffs for mandatory local desktop approval before touching disk.
- **Smart Auto Update**: Signed Windows 11 x64 Tauri updater bundle support and in-app update verification.

## [0.2.0] - 2026-11-22

### Added

- Google Gemini provider support in **API Mode** (`gemini-3.5-flash-lite` default, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.1-flash-lite`, `gemini-3.6-flash`) with retry on `503` and distinct `503`/`429`/timeout errors ([#3](https://github.com/Axz-o/MCPCode/pull/3)).
- Post-update **What's New** changelog modal and in-app updater download/launch support ([#3](https://github.com/Axz-o/MCPCode/pull/3)).
- Docked **Review changes** panel attached above the chat composer with single-file **Accept** / **Reject** row actions, Markdown rendering (`#`–`####`, bold, italic, lists, quotes, code blocks), and refreshed edge-aware hover tooltips ([#3](https://github.com/Axz-o/MCPCode/pull/3)).
- Product website moved into `website/` with GitHub Pages deployment and daily release stats workflows in `.github/workflows/` ([#3](https://github.com/Axz-o/MCPCode/pull/3)).

### Improved

- Circular accent swatches in **Settings → Appearance** and project folder path copy in the project menu ([#3](https://github.com/Axz-o/MCPCode/pull/3)).
- Multi-owner release URL validation (`Axz-o/MCPCode` and `ax-labs/MCPCode`) across the website downloader and desktop updater ([#3](https://github.com/Axz-o/MCPCode/pull/3)).

## [0.1.3-alpha] - 2026-11-21

### Added

- Unified **Review changes** card in Chat with collapsible file rows (`New`, `Edited`, `Deleted`), per-file `+`/`-` line counts, inline diff preview, and **Reject all** / **Accept all** actions ([72f9431](https://github.com/Axz-o/MCPCode/commit/72f9431)).
- **Accent color** picker in **Settings → Appearance** (`Blue`, `Sage`, `Teal`, `Plum`, `Graphite`) ([72f9431](https://github.com/Axz-o/MCPCode/commit/72f9431)).

## [0.1.2-alpha] - 2026-11-21

### Added

- Inline bulk **Approve all** and **Reject all** controls for pending changes directly in the Chat timeline ([733a773](https://github.com/Axz-o/MCPCode/commit/733a773)).

## [0.1.1-alpha] - 2026-11-21

### Added

- Bulk **Approve all** and **Reject all** actions in **Settings → Approvals** ([24db1fb](https://github.com/Axz-o/MCPCode/commit/24db1fb)).
- **Simple / Advanced** mode switch in **Settings → Connections** with an inline 4-step ChatGPT setup flow ([f04087a](https://github.com/Axz-o/MCPCode/commit/f04087a)).

### Fixed

- Fixed button icon and label wrapping in **Settings → Connections** ([f04087a](https://github.com/Axz-o/MCPCode/commit/f04087a)).
- Cleaned up orphaned `tunnel-client.exe` processes before starting Secure Tunnel and surfaced the last tunnel log line on startup failure ([f04087a](https://github.com/Axz-o/MCPCode/commit/f04087a)).

## [0.1.0-alpha] - 2026-11-21

### Added

- Aurora desktop UI built with React, TypeScript, Vite, Motion, and Tauri v2, backed by a private Python MCP sidecar ([#1](https://github.com/Axz-o/MCPCode/pull/1)).
- Local Streamable HTTP MCP server (`127.0.0.1:8765/mcp`) with Bearer token authentication and per-project permissions (`read`, `edit`, `delete`, `build`) ([#1](https://github.com/Axz-o/MCPCode/pull/1)).
- **Mico Chat** supporting **MCP** (paired with ChatGPT Web via pairing codes) and direct **API** providers ([#1](https://github.com/Axz-o/MCPCode/pull/1)).
- **Secure Tunnel** lifecycle management, diagnostics, DPAPI credential storage, and **Quick Setup** checklist ([6d96548](https://github.com/Axz-o/MCPCode/commit/6d96548)).
- **Meet Mico** first-run onboarding ([e42eb7d](https://github.com/Axz-o/MCPCode/commit/e42eb7d)) and in-app GitHub Releases update checks ([bdc4065](https://github.com/Axz-o/MCPCode/commit/bdc4065)).
- Setup, troubleshooting, and security documentation in `docs/` ([d8b063f](https://github.com/Axz-o/MCPCode/commit/d8b063f)).

### Fixed

- Reliable browser opening for external guide, tunnel, and ChatGPT URLs on Windows ([e56519e](https://github.com/Axz-o/MCPCode/commit/e56519e), [3e218cd](https://github.com/Axz-o/MCPCode/commit/3e218cd)).
- Extended MCP session idle lifetime and reduced Mico widget polling churn ([b76a2f3](https://github.com/Axz-o/MCPCode/commit/b76a2f3), [890dda8](https://github.com/Axz-o/MCPCode/commit/890dda8)).

[Unreleased]: https://github.com/Axz-o/MCPCode/compare/v0.2.0...main
[0.2.0]: https://github.com/Axz-o/MCPCode/compare/v0.1.3-alpha...v0.2.0
[0.1.3-alpha]: https://github.com/Axz-o/MCPCode/compare/v0.1.2-alpha...v0.1.3-alpha
[0.1.2-alpha]: https://github.com/Axz-o/MCPCode/compare/v0.1.1-alpha...v0.1.2-alpha
[0.1.1-alpha]: https://github.com/Axz-o/MCPCode/compare/v0.1.0-alpha...v0.1.1-alpha
[0.1.0-alpha]: https://github.com/Axz-o/MCPCode/releases/tag/v0.1.0-alpha
