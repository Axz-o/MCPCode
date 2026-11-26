# Troubleshooting

## Local MCP does not start

- **Port `8765` in use**: another local process is already listening on `8765`. Stop the conflicting process or change the port in **Settings → Connections** and restart **Local MCP**.
- **Sidecar initialization error**: restart MCP Code so the bundled `mcp-code-sidecar.exe` rebinds cleanly.

## Secure Tunnel fails to connect

- **Download or reinstall `tunnel-client.exe`**: if `tunnel-client.exe` is missing or fails SHA-256 verification, click **Download official client** (or **Retry download**) in **Settings → Connections**. MCP Code downloads the pinned official OpenAI `v0.0.21` Windows x64 release (Apache License 2.0), verifies SHA-256 checksums before execution, and stores it under `%APPDATA%\dev.mcpcode.liquid\tunnel-client\v0.0.21\`. Selecting a local `tunnel-client.exe` manually via **Choose file** is available as an advanced option.
- **Missing or mismatched `mcp-code` profile**: downloading `tunnel-client.exe` does not create a tunnel profile yet. Until the dedicated in-app profile wizard is added in a follow-up stage, make sure you have initialized a valid `mcp-code` profile (`tunnel-client init --profile mcp-code --tunnel-id <tunnel_id> --mcp-server-url http://127.0.0.1:8765/mcp`).
- **Run Check configuration**: in **Settings → Connections → Secure Tunnel**, click **Check configuration** to verify `tunnel-client.exe`, profile `mcp-code`, and your **Tunnel Runtime API Key**.
- **Verify the endpoint**: make sure **Local MCP** is `Running` on the same port configured in your tunnel profile (`8765` by default).
- **Firewall / Antivirus**: allow `tunnel-client.exe` to open outbound HTTPS connections.

## Mico shows no reply or stalls after sending a prompt

- **Check mode toggle**: ensure the Mico composer is switched to **MCP** (not **API** unless using a direct API key).
- **Confirm active connection**: verify both **Local MCP** (`Running`) and **Secure Tunnel** (`Connected`) are active.
- **Re-open the widget**: if the ChatGPT Web tab was backgrounded or idle, reopen the **Connect to Mico** widget or generate a fresh pairing code via **Connect ChatGPT**.

## ChatGPT returns error `-32603`

- Restart **Local MCP** in **Settings → Connections** to clear stale sessions, and make sure you are running the latest `v0.1.0-alpha` build (which supports up to `1000` sessions and a 30-minute idle timeout).

See also the [online Troubleshooting section](https://axz-o.github.io/MCPCode/guides/connect-chatgpt/#troubleshooting).
