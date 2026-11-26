# Setup Guide

## 1. Install MCP Code (Windows 11)

1. Download the latest `MCP Code` Windows installer (`.exe` or `.msi`) from [GitHub Releases](https://github.com/Axz-o/MCPCode/releases/latest).
2. Run the installer and launch **MCP Code**.
3. Complete the **Meet Mico** introduction (or click **Skip for now**).

## 2. Add a Project

1. Open **Projects** from the left rail or top selector.
2. Choose a local repository folder.
3. By default, projects start with **read** access. Enable **edit**, **delete**, or **build** per project in **Settings → Approvals**.

## 3. Start Local MCP & Secure Tunnel

1. Open **Settings → Connections** (default **Simple** mode walks you through all 4 steps on one screen; switch to **Advanced** for raw endpoints, diagnostics, and API providers).
2. Click **Start MCP** to bind the local server on `http://127.0.0.1:8765/mcp`.
3. Under **Connect Secure Tunnel**:
   - If `tunnel-client.exe` is not installed yet, click **Download official client** to fetch the pinned official OpenAI release (`v0.0.21` from `github.com/openai/tunnel-client/releases`, Windows x64, **Apache License 2.0**).
   - MCP Code verifies the SHA-256 checksum of the ZIP archive and extracted binaries (`tunnel-client.exe`, `cloudflared.exe`, `cloudflared-manifest.json`), preserves `LICENSE` and `NOTICE`, and installs them into your local Tauri app config directory (`%APPDATA%\dev.mcpcode.liquid\tunnel-client\v0.0.21\`). If a download fails, click **Retry download**; manual **Choose file** remains available as an advanced fallback.
   - **Note on the `mcp-code` profile**: this step only installs and verifies `tunnel-client.exe`. You still need an existing valid `mcp-code` profile pointing to `http://127.0.0.1:8765/mcp` (created via `tunnel-client init --profile mcp-code --tunnel-id <tunnel_id> --mcp-server-url http://127.0.0.1:8765/mcp`); an in-app profile wizard is planned as a separate next step.
   - Paste your **Tunnel Runtime API Key** (from [OpenAI Platform Tunnels](https://platform.openai.com/settings/organization/tunnels)) and click **Save key**.
   - Click **Start tunnel** once Local MCP, `tunnel-client.exe`, the `mcp-code` profile, and your Runtime API Key are all ready.

## 4. Connect ChatGPT Web & Pair Mico

1. Open [ChatGPT Connectors](https://chatgpt.com/plugins) and add a custom MCP server using **Tunnel** (`No authentication` for the tunnel connector; backend bearer auth is handled locally).
2. Switch to **Chat** in MCP Code, set the composer mode to **MCP**, and click **Connect ChatGPT** to generate a pairing code.
3. Open the **Connect to Mico** widget in ChatGPT and enter the pairing code.

For an illustrated walkthrough, see the [online Setup Guide](https://axz-o.github.io/MCPCode/guides/connect-chatgpt/).
