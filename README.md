# MCP Code

![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%2011-0078D4?logo=windows11&logoColor=white)
![Tauri](https://img.shields.io/badge/desktop-Tauri%20v2-24C8DB?logo=tauri&logoColor=white)
![Protocol](https://img.shields.io/badge/protocol-MCP-111318)
![License](https://img.shields.io/badge/license-MIT-blue)

Local-first AI coding workspace for Windows 11. Connect ChatGPT Web (via Local MCP and Secure Tunnel) or direct API models to your local repositories, review every proposed diff in **Approvals**, and apply changes to disk only when you confirm.

**Website & Guides:** [axz-o.github.io/MCPCode-site](https://axz-o.github.io/MCPCode-site/) · [Connect to ChatGPT Guide](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/)

---

## Features

- **Mico Chat Workspace (`MCP` & `API` modes)**: work inside project-scoped chats using either ChatGPT Web over MCP or direct OpenAI / Anthropic API keys.
- **Approval-Gated File Edits**: proposed file changes are staged in **Approvals** with a line-by-line diff viewer before touching your working tree.
- **Per-Message Applied Changes Card**: approved edits and their line deltas (`+` / `-`) are recorded in SQLite and rendered directly beneath the Mico response across restarts.
- **Local MCP Server (`127.0.0.1:8765/mcp`)**: built-in Streamable HTTP MCP server authenticated with a local bearer token.
- **Secure Tunnel Integration**: manage `tunnel-client.exe` (`mcp-code` profile), run configuration diagnostics, and pair Mico with ChatGPT Web using short-lived pairing codes.
- **Aurora UI**: Dark and Light themes with per-project colors, icons, and granular permissions (`read`, `edit`, `delete`, `build`).

## Repository Structure

```text
mcp_code/        Python backend, Local MCP server, SQLite store, chat & Mico bridge
ui/              React + TypeScript Aurora frontend (Vite)
ui/src-tauri/    Tauri v2 Rust shell, sidecar launcher, and Secure Tunnel manager
tests/           Backend, chat, and Mico bridge test suite
build_liquid.ps1 Windows sidecar + Tauri installer build script
```

## Development Setup (Windows 11)

### 1. Python backend

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

### 2. Desktop UI (Tauri + Vite)

```powershell
cd ui
npm ci
npm run tauri dev
```

In development, Tauri launches the Python sidecar from `.venv`.

## Building the Windows Installer

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
cd ui
npm ci
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
```

This builds `ui/src-tauri/binaries/mcp-code-sidecar.exe`, compiles the frontend, and packages the installer under `ui/src-tauri/target/release/bundle/`.

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd ui
npm run check
cargo check --manifest-path src-tauri\Cargo.toml
```

## Connect to ChatGPT Web

1. Open **Settings → Connections** and verify **Local MCP** is running on `http://127.0.0.1:8765/mcp`.
2. Configure **Secure Tunnel** (`tunnel-client.exe`, profile `mcp-code`, `Tunnel Runtime API Key`), run **Check configuration**, and click **Start tunnel**.
3. Add the resulting HTTPS `/mcp` endpoint as a custom connector in ChatGPT Web.
4. Click **Connect ChatGPT** in Mico to pair your session and start sending tasks.

For the full walkthrough and troubleshooting steps, see the [Connect MCP Code to ChatGPT](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/) guide.

## Security & Local Data

- Projects start with **read-only** access; `edit`, `delete`, and `build` permissions must be granted per project.
- Local state and bearer tokens are stored outside the repository under `%LOCALAPPDATA%\MCP Code\`.
- Tunnel runtime keys and API keys are stored via Windows Credential Manager / secure store, never in repository files.

## License

MIT
