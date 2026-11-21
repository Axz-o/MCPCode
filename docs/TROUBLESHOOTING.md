# Troubleshooting

## Local MCP does not start

- **Port `8765` in use**: another local process is already listening on `8765`. Stop the conflicting process or change the port in **Settings → Connections** and restart **Local MCP**.
- **Sidecar initialization error**: restart MCP Code so the bundled `mcp-code-sidecar.exe` rebinds cleanly.

## Secure Tunnel fails to connect

- **Run Check configuration**: in **Settings → Connections → Secure Tunnel**, click **Check configuration** to verify `tunnel-client.exe`, profile `mcp-code`, and your **Tunnel Runtime API Key**.
- **Verify the endpoint**: make sure **Local MCP** is `Running` on the same port configured in your tunnel profile (`8765` by default).
- **Firewall / Antivirus**: allow `tunnel-client.exe` to open outbound HTTPS connections.

## Mico shows no reply or stalls after sending a prompt

- **Check mode toggle**: ensure the Mico composer is switched to **MCP** (not **API** unless using a direct API key).
- **Confirm active connection**: verify both **Local MCP** (`Running`) and **Secure Tunnel** (`Connected`) are active.
- **Re-open the widget**: if the ChatGPT Web tab was backgrounded or idle, reopen the **Connect to Mico** widget or generate a fresh pairing code via **Connect ChatGPT**.

## ChatGPT returns error `-32603`

- Restart **Local MCP** in **Settings → Connections** to clear stale sessions, and make sure you are running the latest `v0.1.0-alpha` build (which supports up to `1000` sessions and a 30-minute idle timeout).

See also the [online Troubleshooting section](https://axz-o.github.io/MCPCode-site/guides/connect-chatgpt/#troubleshooting).
