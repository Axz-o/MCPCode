<div align="center">

<img src="ui/src-tauri/icons/app-icon.png" alt="MCP Code" width="84" height="84" />

# MCP Code

**Local-first AI coding workspace for Windows 11 with approval-gated file edits.**

Connect ChatGPT Web (via Local MCP and Secure Tunnel) or direct API models to your local repositories, review every proposed diff before it touches disk, and track exact per-message changes in Mico.

[![Release](https://img.shields.io/badge/release-v0.1.0--alpha-10b981?style=flat-square)](https://github.com/Axz-o/MCPCode/releases)
[![Platform](https://img.shields.io/badge/Windows-11%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/Axz-o/MCPCode/releases)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)](pyproject.toml)
[![TypeScript](https://img.shields.io/badge/React%20%2B%20TS-Aurora%20UI-3178C6?style=flat-square&logo=typescript&logoColor=white)](ui/package.json)
[![Protocol](https://img.shields.io/badge/MCP-Streamable%20HTTP-161920?style=flat-square)](mcp_code/server.py)
[![License](https://img.shields.io/badge/License-MIT-6366f1?style=flat-square)](LICENSE)

[Website](https://axz-o.github.io/MCPCode-site/) · [Connect to ChatGPT Guide](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/) · [News](https://axz-o.github.io/MCPCode-site/news/) · [Troubleshooting](TROUBLESHOOTING.md) · [Releases](https://github.com/Axz-o/MCPCode/releases)

</div>

---

## Overview

MCP Code runs a local Streamable HTTP Model Context Protocol server (`127.0.0.1:8765/mcp`) paired with a Tauri + React desktop workspace (**Aurora UI**) and **Mico**, your local project chat companion.

Instead of letting an AI client overwrite files silently, MCP Code routes all proposed edits through **Approvals**. Nothing writes to your working tree until you inspect the diff and approve it.

## Key Features

| Feature | Description |
| :--- | :--- |
| **Mico Chat (`MCP` & `API`)** | Switch between **MCP mode** (paired with ChatGPT Web) and **API mode** (OpenAI / Anthropic keys) inside the same project thread. |
| **Approvals Diff Queue** | Inspect line-by-line proposed changes, approve individual files, or reject edits cleanly before any disk write. |
| **Applied Changes Card** | Every approved edit and its line delta (`+` / `-`) is persisted in SQLite and shown directly beneath the Mico response that produced it. |
| **Local MCP Server** | Built-in Streamable HTTP server on `127.0.0.1:8765/mcp` authenticated with a local bearer token. |
| **Secure Tunnel & Pairing** | Configure `tunnel-client.exe` (`mcp-code` profile), run built-in diagnostics, and pair Mico with ChatGPT Web using pairing codes. |
| **Project Permissions** | Per-project access controls (`read`, `edit`, `delete`, `build`) enforced on every tool call and approval. |
| **Aurora Dark & Light** | Native desktop themes, custom project colors/icons, and workspace history. |

---

## Quick Start (Windows 11)

### Option A: Desktop Installer

1. Download the latest Windows installer (`MCP Code_0.1.0_x64-setup.exe`) from [**GitHub Releases**](https://github.com/Axz-o/MCPCode/releases).
2. Install and launch **MCP Code** (includes the bundled `mcp-code-sidecar.exe` — no Python or Node.js required).
3. Add a local project folder and follow the [Connect to ChatGPT Guide](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/).

### Option B: Run from Source

```powershell
# 1. Python backend environment
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

# 2. Desktop UI (Tauri + Vite)
cd ui
npm ci
npm run tauri dev
```

In development mode, Tauri automatically starts the Python sidecar from `.venv`.

---

## Connect to ChatGPT Web

1. Open **Settings → Connections** in MCP Code and verify **Local MCP** is `Running` on `http://127.0.0.1:8765/mcp`.
2. Expand **Secure Tunnel**, set `tunnel-client.exe` and profile `mcp-code`, enter your **Tunnel Runtime API Key**, click **Check configuration**, then **Start tunnel**.
3. Copy the HTTPS `/mcp` URL and add it as a custom connector in ChatGPT Web.
4. Switch to **Chat**, set the composer to **MCP**, click **Connect ChatGPT**, and pair Mico using the **Connect to Mico** widget.

Full step-by-step instructions with screenshots: [**Connect MCP Code to ChatGPT**](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/).

---

## Architecture & Repository Layout

```text
mcp_code/
  server.py          Streamable HTTP MCP server & tool definitions
  service.py         Project scoping, diff staging, atomic apply & rollback
  store.py           SQLite state (projects, permissions, changes, chat, pairings)
  chat.py            Direct API mode client (OpenAI / Anthropic)
  ui_bridge.py       JSON-line IPC bridge between Tauri and Python sidecar
  mico_widget.py     ChatGPT pairing & command queue bridge
  secrets.py         Secure credential storage helpers
  tasks.py           Sandboxed build/test task runner with approval
  security.py        Path validation & local bearer token handling

ui/
  src/aurora/        Aurora UI (App, Panels, ConversationView, DiffReview, Tooltips)
  src-tauri/         Tauri v2 Rust shell, sidecar manager & Secure Tunnel integration

tests/               Backend, chat & Mico bridge test suite
build_liquid.ps1     Builds mcp-code-sidecar.exe, Vite frontend & NSIS/MSI installers
```

---

## Building & Verification

### Run tests & type checks

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd ui
npm run check
cargo check --manifest-path src-tauri\Cargo.toml
```

### Build Windows installer (`NSIS` & `MSI`)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
```

Installers are generated under `ui/src-tauri/target/release/bundle/`.

---

## Security & Local Data

- **Read-only by default**: newly added projects allow `read` only; `edit`, `delete`, and `build` must be enabled explicitly per project.
- **Local state**: SQLite database and local bearer token (`mcp-token.txt`) live outside the repository under `%LOCALAPPDATA%\MCP Code\`.
- **No plaintext secrets in repo**: API keys and tunnel runtime keys are stored via Windows Credential Manager / secure store.

## Help & Troubleshooting

- **Local MCP fails to start**: check if port `8765` is already in use or switch the port in **Settings → Connections**.
- **Secure Tunnel errors**: run **Check configuration** in **Settings → Connections** to validate `tunnel-client.exe`, profile `mcp-code`, and your **Tunnel Runtime API Key**.
- **Mico receives no reply**: confirm the chat toggle is on **MCP**, both **Local MCP** (`Running`) and **Secure Tunnel** (`Connected`) are active, and re-pair via **Connect ChatGPT** if the pairing code expired.

More details: [TROUBLESHOOTING.md](TROUBLESHOOTING.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
