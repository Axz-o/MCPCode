<div align="center">

<img src="ui/src-tauri/icons/app-icon.png" alt="MCP Code" width="84" height="84" />

# MCP Code

**A local-first AI coding workspace for Windows. Connect ChatGPT to local projects via MCP, review diffs, and approve file changes before they’re applied.**

[![CI](https://github.com/Axz-o/MCPCode/actions/workflows/tests.yml/badge.svg)](https://github.com/Axz-o/MCPCode/actions/workflows/tests.yml)
[![Website](https://github.com/Axz-o/MCPCode/actions/workflows/deploy-website.yml/badge.svg)](https://github.com/Axz-o/MCPCode/actions/workflows/deploy-website.yml)
[![Release](https://img.shields.io/badge/release-v0.3.0-10b981?style=flat-square)](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0)
[![Platform](https://img.shields.io/badge/Windows-11%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/Axz-o/MCPCode/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1?style=flat-square)](LICENSE)

[**Website**](https://axz-o.github.io/MCPCode/) · [**Download**](https://github.com/Axz-o/MCPCode/releases/latest) · [**Chromebook Beta**](docs/CHROMEBOOK.md) · [**Changelog**](CHANGELOG.md) · [**Setup Guide**](docs/SETUP.md)

</div>

---

MCP Code pairs a native **Tauri v2** desktop shell (**Aurora UI**) for **Windows 11 x64** with a local **Python Streamable HTTP MCP sidecar** and **Zero Friction** Cloudflare Gateway connectivity. Add local repositories with per-project permissions, connect **ChatGPT Web** in seconds with a one-time pairing code (no tunnel or manual server setup required) or switch to direct **API Mode**, inspect every line-level diff before touching disk, and accept or reject changes file by file.

> [!IMPORTANT]
> **Approval-gated by default.** Newly added projects and Zero Friction connections start in **Read-only** mode. Enabling **Allow staged edits** lets ChatGPT propose diffs via `write_file`, which always pause in the local review queue until you explicitly approve them on your desktop. See [Security](SECURITY.md) for details.

## Core Workflow

1. **Connect ChatGPT (Zero Friction) or use API Mode** — Select your project in **Settings → Connections** (default **Read-only**, or toggle **Allow staged edits**), click **Connect to ChatGPT**, add `https://mcp-code-gateway.axooff.workers.dev/mcp` in ChatGPT, and authorize with the one-time 12-character code. (Or configure an OpenAI, Anthropic, xAI, or Google Gemini key in **API Mode**.)
2. **ChatGPT MCP Auto-Bridge (Active Widget)** — Once connected, the custom ChatGPT MCP widget polls `read_app_chat` while actively mounted in your open ChatGPT conversation and forwards new desktop messages automatically into the thread, returning replies via `reply_app_chat`. *(Auto-bridge requires the widget to remain mounted in an active, open ChatGPT conversation.)*
3. **Review & Approve Staged Edits** — Every proposed edit (`New`, `Edited`, `Deleted`) lands in the docked **Review changes** panel directly above the chat composer with `+`/`-` line counts and a unified line-by-line diff preview. Only approved writes touch disk.

## Features

- **Zero Friction Gateway & Auto-Resume**: Outbound Ed25519-authenticated desktop relay with Windows DPAPI key/ticket storage, OAuth 2.1/PKCE + one-time pairing code, and automatic session resume across app restarts (while respecting device revocation).
- **ChatGPT MCP Auto-Bridge Widget**: Custom `text/html+skybridge` widget with server-side atomic claim/lease (`5 min` TTL), deduplication, and `Check now` pickup while mounted in an active ChatGPT conversation.
- **Staged Edits with Local Approval**: Explicit **Read-only** vs **Staged edits enabled** mode indicator and quick toggle; `write_file` proposals are staged in SQLite and never touch disk without local desktop approval.
- **Smart Auto Update**: Built-in GitHub Releases version check and Tauri updater bundle/signature verification for seamless **Windows 11 x64** upgrades.
- **Mico Chat (`MCP` & `API`) & Aurora UI**: Dual-transport workspace supporting ChatGPT MCP as well as direct API providers (`OpenAI`, `Anthropic`, `xAI`, `Google Gemini`), Dark/Light themes, and per-project permissions & tasks.

## Install

### Windows Installer (recommended)

1. Download the latest `MCP Code` Windows installer (`.exe` NSIS setup or `.msi`) from [**GitHub Releases**](https://github.com/Axz-o/MCPCode/releases/latest).
2. Run the installer and launch **MCP Code**.
3. Follow the [Setup Guide](docs/SETUP.md) to add a project and pair ChatGPT.

### Chromebook / Linux beta

The public Chromebook beta requires an Intel/AMD `x86_64` Chromebook and a **Debian 12 or newer** Linux environment. See the [Chromebook installation guide](docs/CHROMEBOOK.md) for copyable compatibility checks, dependencies, installation commands, and the `libwebkit2gtk-4.1-0` troubleshooting path.

### Run from Source

```powershell
# 1. Python sidecar environment
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

# 2. Desktop UI (Tauri + Vite)
cd ui
npm ci
npm run tauri dev
```

## Repository Layout

| Path | Purpose |
| :--- | :--- |
| [`mcp_code/`](mcp_code) | Python backend, Streamable HTTP MCP server, SQLite store, task runner, AI provider chat & Mico bridge |
| [`ui/`](ui) | React + TypeScript Aurora frontend (Vite, Motion) and UI tests |
| [`ui/src-tauri/`](ui/src-tauri) | Tauri v2 Rust desktop shell, sidecar launcher, and Secure Tunnel process manager |
| [`website/`](website) | Next.js product website, interactive Aurora demo, guides, news, changelog, and `/admin/` analytics (GitHub Pages export) |
| [`docs/`](docs) | Setup, troubleshooting, security, website migration, and release documentation |
| [`tests/`](tests) | Python pytest suite covering MCP tools, store, approvals, chat, bridge, and updater |
| [`changelog.d/`](changelog.d/README.md) | Unreleased changelog fragments for pull requests |
| [`.github/`](.github) | GitHub Actions CI, Pages deploy, daily release stats collector, issue/PR templates |
| [`build_liquid.ps1`](build_liquid.ps1) | Windows release script building the PyInstaller sidecar and NSIS/MSI bundles |

## Development & Verification

```powershell
# Python tests
.\.venv\Scripts\python.exe -m pytest -q

# Desktop UI checks & tests
npm --prefix ui ci
npm --prefix ui run check
npm --prefix ui run test:appearance
npm --prefix ui run test:backend-response

# Rust shell check
cargo check --manifest-path ui\src-tauri\Cargo.toml

# Product website lint, tests & static export
npm --prefix website ci
npm --prefix website run lint
npm --prefix website test
npm --prefix website run build

# Build Windows installers (.exe & .msi)
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
```

## Documentation & Community

- [Setup Guide](docs/SETUP.md) — installation, Local MCP, Secure Tunnel, and ChatGPT pairing
- [Troubleshooting](docs/TROUBLESHOOTING.md) — port conflicts, tunnel checks, and widget recovery
- [Architecture](ARCHITECTURE.md) — backend, sidecar protocol, and UI data flow
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Releasing](docs/RELEASING.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
