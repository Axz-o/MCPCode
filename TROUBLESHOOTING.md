# Troubleshooting

This guide covers the Windows desktop app, local MCP server, and optional Secure MCP Tunnel.

## Quick checks

1. Launch MCP Code and select an added project.
2. Confirm its **Read** permission is enabled and start the MCP server.
3. Open `http://127.0.0.1:8765/healthz` locally. An `{"status":"ok"}` response means the HTTP listener is reachable; it does **not** prove that ChatGPT or the tunnel is connected.
4. If using a remote ChatGPT connection, run `tunnel-client doctor --profile mcp-code --explain` and resolve any FAIL items.
5. Run `tunnel-client run --profile mcp-code`, leaving that process open.
6. Reconnect the custom MCP app in ChatGPT after a server or tunnel restart.

## Common errors

| Symptom | Likely cause | What to do |
| --- | --- | --- |
| `Session terminated` | MCP server, tunnel, or client session was restarted/disconnected | Verify `/healthz`, check the tunnel process and logs, then reconnect the ChatGPT MCP app |
| `CONTROL_PLANE_API_KEY` is not set | The tunnel profile references an unset environment variable | Create a restricted tunnel runtime key and set it securely in the environment of the process that **starts the tunnel** |
| `401 Unauthorized` from `/mcp` | Missing or invalid local Bearer header | Check both tunnel header fields and the private `mcp-token.txt` file; never paste the token into a public issue |
| `404` from an OAuth `.well-known` URL | MCP Code does not publish OAuth discovery endpoints | This can be expected; confirm the actual `/mcp` request is authenticated instead |
| Project not listed or access denied | Project not added, not active, or missing permission | Open MCP Code Projects/Settings and check the intended project permissions |
| Change waits for approval | This is deliberate | Review the diff in **Changes** and approve or reject locally |
| Build/test waits for approval | This is deliberate | Review the command in **Tasks** before approving; task code runs under your Windows account |
| `pytest` unavailable | Development dependencies not installed | Run `py -m pip install -e ".[dev]"` in your virtual environment |
| Port 8765 already in use | Another process is listening | Stop the duplicate MCP Code process or configure an available port, then update the tunnel backend URL |
| Liquid window says backend unavailable | Development `.venv` is absent, or bundled sidecar is missing or failed | Install `.[dev]` in `.venv` for `tauri dev`; for a package run `build_liquid.ps1` and verify its sidecar smoke test |
| Liquid tunnel Start is disabled | `CONTROL_PLANE_API_KEY` is absent from the app process environment | Close the app, set the restricted key through your secure local workflow, then relaunch; the app never stores the value |
| Tunnel says `Process running` | The external process started, but remote readiness is not proven | Run Diagnose, review sanitized output, and verify your ChatGPT tunnel connection separately |
| Python task uses the wrong interpreter | Project virtual environment or configured path differs from expectation | Inspect the exact command in Projects/Tasks; choose an interpreter in Project details or create a trusted `.venv` |

## PowerShell environment variables

`$env:CONTROL_PLANE_API_KEY` sets a variable in the **current PowerShell process** and its children only. A new PowerShell window does not automatically inherit it. A newly saved User-level variable may also be absent from already-running terminals.

Check which scopes are populated **without displaying your secret**:

```powershell
foreach ($scope in "Process", "User", "Machine") {
    $value = [Environment]::GetEnvironmentVariable("CONTROL_PLANE_API_KEY", $scope)
    "${scope}: " + $(if ($value) { "SET" } else { "NOT SET" })
}
```

For a one-time session, obtain your key through your private credential workflow and set it in the PowerShell process before starting `tunnel-client`. Do not put secrets in repository files, sample configuration, command-line arguments, issue screenshots, or `.bat` files.

For Liquid, the key must be available in the **environment of the desktop application process**. Starting the app from a terminal with a process-scoped variable supplies it to the app-owned tunnel child. The profile must still reference `env:CONTROL_PLANE_API_KEY`. Liquid stores only the executable path, profile, and auto-start preferences under the Tauri app configuration directory; it does not edit the existing tunnel profile. Credential Manager integration and an independently verified remote tunnel readiness signal are not included in this preview.

## Security notes

- MCP Code is loopback-only and requires a local bearer token; do **not** port-forward the server to the internet.
- The tunnel introduces remote access to approved tools; grant only the minimum project permissions needed.
- Build/test tasks are **not sandboxed**, even though they require approval. Only approve tasks for trusted projects.
- The app's file-name checks are not a complete secret scanner. Review files before enabling remote project access.

## Reporting a bug

Please include: MCP Code version, Windows version, Python version, steps to reproduce, expected/actual results, and sanitized error logs. **Remove API keys, bearer tokens, local usernames, and private project paths before posting.**
