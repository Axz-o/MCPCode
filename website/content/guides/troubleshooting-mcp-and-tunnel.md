---
title: "Troubleshooting Local MCP, Tunnels, and Updates"
description: "Quick fixes for port 8765 conflicts, tunnel-client diagnostics, ChatGPT pairing timeouts, and in-app GitHub Releases updates."
order: 4
updatedAt: "2026-11-22"
readingTime: "5 min"
badge: "Troubleshooting"
---

Use this checklist when Local MCP, Secure Tunnel, ChatGPT pairing, or in-app updates behave unexpectedly on Windows 11.

## Local MCP does not start

- **Port `8765` already in use**: another local service or previous process is listening on `8765`. Stop the conflicting process or change the port in **Settings → Connections → Advanced**, then click **Start MCP**.
- **Sidecar initialization error**: restart **MCP Code** so the bundled `mcp-code-sidecar.exe` rebinds cleanly to `127.0.0.1`.

## Secure Tunnel fails to connect

1. Open **Settings → Connections** (switch to **Advanced** for full diagnostics).
2. Click **Check configuration** to verify `tunnel-client.exe`, profile `mcp-code`, and your saved **Tunnel Runtime API Key**.
3. Ensure **Local MCP** is **Running** on the same port configured in your tunnel profile (`8765` by default).
4. Allow outbound HTTPS connections for `tunnel-client.exe` in Windows Defender Firewall or antivirus software.

## Mico times out or ChatGPT returns `-32603`

- Confirm the composer transport toggle matches your setup (**MCP** for ChatGPT Web, **API** for direct provider keys).
- If ChatGPT Web shows an idle/expired session (`-32603`), restart **Local MCP** in **Settings → Connections**, generate a fresh pairing code via **Connect ChatGPT**, and re-run `@MCPCode` in ChatGPT.

## API Mode errors (`429`, `503`, timeouts)

- **`HTTP 503`**: upstream model capacity is temporarily overloaded; MCP Code retries once automatically and shows a clear banner if it persists — switch models in the header selector using the same saved key.
- **`HTTP 429`**: your provider quota or rate limit was reached.
- **Timeout**: network request exceeded the timeout; your unsent/last prompt stays intact above the error banner.

## Checking for updates

Open **`?` → Check for updates** in the left rail (or click the green **Restart & update** pill in the title bar when a new version appears). MCP Code checks official GitHub Releases and launches the verified Windows installer directly.
