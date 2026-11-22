<div align="center">

<img src="ui/src-tauri/icons/app-icon.png" alt="MCP Code" width="84" height="84" />

# MCP Code

**A local-first AI coding workspace for Windows. Connect ChatGPT to local projects via MCP, review diffs, and approve file changes before they’re applied.**

[![CI](https://github.com/Axz-o/MCPCode/actions/workflows/tests.yml/badge.svg)](https://github.com/Axz-o/MCPCode/actions/workflows/tests.yml)
[![Website](https://github.com/Axz-o/MCPCode/actions/workflows/deploy-website.yml/badge.svg)](https://github.com/Axz-o/MCPCode/actions/workflows/deploy-website.yml)
[![Release](https://img.shields.io/badge/release-v0.1.3--alpha-10b981?style=flat-square)](https://github.com/Axz-o/MCPCode/releases/tag/v0.1.3-alpha)
[![Platform](https://img.shields.io/badge/Windows-11%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/Axz-o/MCPCode/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1?style=flat-square)](LICENSE)

[**Website**](https://axz-o.github.io/MCPCode-site/) · [**Download**](https://github.com/Axz-o/MCPCode/releases/latest) · [**Changelog**](CHANGELOG.md) · [**Setup Guide**](docs/SETUP.md)

</div>

---

MCP Code pairs a native **Tauri v2** desktop shell (**Aurora UI**) with a local **Python Streamable HTTP MCP sidecar**. Add local repositories with per-project permissions, connect **ChatGPT Web** through a pairing code and Secure Tunnel (or switch to direct **API Mode**), inspect every line-level diff before touching disk, and accept or reject changes file by file.

> [!IMPORTANT]
> **Approval-gated by default.** Newly added projects allow `read` access only. `edit`, `delete`, and `build` permissions must be enabled per project in **Settings → Approvals**, proposed edits pause in the review queue until you approve them, and build/test commands show the exact command before execution. See [Security](SECURITY.md) for details.

## Core Workflow

1. **Pair ChatGPT (or use API Mode)** — Start **Local MCP** (`127.0.0.1:8765/mcp`) and **Secure Tunnel** in **Settings → Connections**, generate a pairing code, and link the **Connect to Mico** widget in ChatGPT Web (or connect an OpenAI, Anthropic, xAI, or Google Gemini API key).
2. **Review Diffs** — Every proposed edit (`New`, `Edited`, `Deleted`) lands in the docked **Review changes** panel directly above the chat composer with `+`/`-` line counts and a unified line-by-line diff preview.
3. **Approve Changes** — Accept or reject changes per file or all at once. Only approved writes touch disk, and every applied edit is logged to SQLite and attached to its Mico response.

## Features

- **Mico Chat (`MCP` & `API`)**: Dual-transport workspace supporting paired ChatGPT Web widgets over MCP as well as direct API providers (`OpenAI`, `Anthropic`, `xAI`, `Google Gemini`).
- **Docked Diff Review**: Collapsible single-file and bulk **Accept** / **Reject** controls directly above the message composer, plus Markdown rendering in responses.
- **Per-Project Permissions & Tasks**: Isolated `read`, `edit`, `delete`, and `build` toggles per repository, Python interpreter selection, and confirmed build/test runs.
- **Quick Setup & Diagnostics**: Guided 4-step **Connect ChatGPT** flow in **Settings → Connections** with live `tunnel-client.exe` diagnostics and DPAPI credential storage.
- **Aurora Desktop UI**: Dark and Light themes, customizable accent swatches and project icons, **Meet Mico** onboarding, and GitHub Releases update notifications.

## Install

### Windows Installer (recommended)

1. Download the latest `MCP Code` Windows installer (`.exe` NSIS setup or `.msi`) from [**GitHub Releases**](https://github.com/Axz-o/MCPCode/releases/latest).
2. Run the installer and launch **MCP Code**.
3. Follow the [Setup Guide](docs/SETUP.md) to add a project and pair ChatGPT.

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
