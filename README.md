<div align="center">

<img src="ui/src-tauri/icons/app-icon.png" alt="MCP Code" width="84" height="84" />

# MCP Code

**Local-first AI coding workspace for Windows 11 with approval-gated file edits.**

Connect ChatGPT Web (via Local MCP and Secure Tunnel) or direct API models to your local repositories, review every proposed diff before it touches disk, and track exact per-message changes in Mico.

[![Release](https://img.shields.io/badge/release-v0.1.3--alpha-10b981?style=flat-square)](https://github.com/Axz-o/MCPCode/releases)
[![Platform](https://img.shields.io/badge/Windows-11%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/Axz-o/MCPCode/releases)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)](pyproject.toml)
[![TypeScript](https://img.shields.io/badge/React%20%2B%20TS-Aurora%20UI-3178C6?style=flat-square&logo=typescript&logoColor=white)](ui/package.json)
[![Protocol](https://img.shields.io/badge/MCP-Streamable%20HTTP-161920?style=flat-square)](mcp_code/server.py)
[![License](https://img.shields.io/badge/License-MIT-6366f1?style=flat-square)](LICENSE)

[Website](https://axz-o.github.io/MCPCode-site/) · [Setup Guide](docs/SETUP.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Security](docs/SECURITY.md) · [Changelog](CHANGELOG.md) · [Releases](https://github.com/Axz-o/MCPCode/releases)

</div>

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **Mico Chat (`MCP` & `API`)** | Switch between **MCP mode** (paired with ChatGPT Web) and **API mode** (OpenAI / Anthropic keys) inside the same project thread. |
| **Approvals Diff Queue** | Inspect line-by-line proposed changes, approve individual files, or reject edits before any disk write. |
| **Applied Changes Card** | Every approved edit and its line delta (`+` / `-`) is persisted in SQLite and shown directly beneath the Mico response. |
| **Quick Setup Checklist** | Guided 4-step **Connect ChatGPT** flow inside **Settings → Connections** with live Local MCP & Secure Tunnel status. |
| **Local MCP & Secure Tunnel** | Streamable HTTP server on `127.0.0.1:8765/mcp` with `tunnel-client.exe` diagnostics and pairing codes. |
| **Aurora UI** | Dark and Light themes, Meet Mico onboarding, per-project colors/icons, and in-app update checks. |

---

## Quick Start

### Option A: Windows Installer

Download the latest `MCP Code` Windows installer (`.exe` or `.msi`) from [**GitHub Releases**](https://github.com/Axz-o/MCPCode/releases/latest) and follow the [Setup Guide](docs/SETUP.md).

### Option B: Run from Source

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

cd ui
npm ci
npm run tauri dev
```

---

## Repository Layout

```text
mcp_code/        Python backend, Local MCP server, SQLite store, chat & Mico bridge
ui/              React + TypeScript Aurora frontend (Vite)
ui/src-tauri/    Tauri v2 Rust shell, sidecar launcher & Secure Tunnel manager
changelog.d/     Unreleased changelog fragments
docs/            Setup, security, and troubleshooting documentation
tests/           Backend, chat & Mico bridge test suite
build_liquid.ps1 Windows sidecar + Tauri NSIS/MSI installer build script
```

---

## Development & Building

```powershell
# Tests & checks
.\.venv\Scripts\python.exe -m pytest -q
cd ui && npm run check
cargo check --manifest-path ui\src-tauri\Cargo.toml

# Build Windows installers (NSIS & MSI)
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
```

---

## Documentation

- [Setup Guide](docs/SETUP.md) — installing MCP Code, Local MCP, Secure Tunnel, and pairing Mico
- [Troubleshooting](docs/TROUBLESHOOTING.md) — common fixes for Local MCP, tunnel diagnostics, and ChatGPT pairing
- [Security & Local Data](docs/SECURITY.md) — permissions, local storage paths, and credential handling
- [Architecture](ARCHITECTURE.md) · [Changelog](CHANGELOG.md) · [Online Guides](https://axz-o.github.io/MCPCode-site/guides/)

## License

[MIT](LICENSE)
