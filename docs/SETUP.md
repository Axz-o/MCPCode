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
   - Paste your **Tunnel Runtime API Key** (from [OpenAI Platform Tunnels](https://platform.openai.com/settings/organization/tunnels)) and click **Save key**.
   - Click **Start tunnel** (or open **Advanced → Secure Tunnel** to configure `tunnel-client.exe`, profile `mcp-code`, and run diagnostics).

## 4. Connect ChatGPT Web & Pair Mico

1. Open [ChatGPT Connectors](https://chatgpt.com/plugins) and add a custom MCP server using **Tunnel** (`No authentication` for the tunnel connector; backend bearer auth is handled locally).
2. Switch to **Chat** in MCP Code, set the composer mode to **MCP**, and click **Connect ChatGPT** to generate a pairing code.
3. Open the **Connect to Mico** widget in ChatGPT and enter the pairing code.

For an illustrated walkthrough, see the [online Setup Guide](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/).
