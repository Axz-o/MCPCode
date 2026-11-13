# MCP Code

![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%2011-0078D4?logo=windows11&logoColor=white)
![MCP](https://img.shields.io/badge/protocol-MCP-333333)
![Status](https://img.shields.io/badge/status-early%20development-orange)
![License](https://img.shields.io/badge/license-MIT-blue)

> **Early development:** MCP Code is a local, approval-gated tool. Review permissions and changes carefully before using it with sensitive projects.

**Documentation:** [Installation and usage](#install-and-run-on-windows-11) · [ChatGPT connection](#connect-to-chatgpt-web) · [Troubleshooting](TROUBLESHOOTING.md) · [Security](#security-and-operational-limits)

MCP Code is a Windows desktop control panel and a local Streamable HTTP MCP server. It lets an MCP client inspect explicitly added projects, propose file changes, and request known build or test tasks. The desktop user grants project permissions and approves each proposed change or task. No OpenAI API key is required to use the local app with a local MCP client.

## Architecture

### Windows desktop public alpha candidate (0.1.0)

The current `feature/liquid-ui` branch has one desktop navigation with Home, Code, Projects, Activity and Settings. Code is a workspace for an external AI client using the local MCP server; it shows real project, connection, event, task and approval state without simulating an embedded AI chat. Project files, change approval, fixed tasks and connection diagnostics remain available through contextual actions. See the [UI source research](docs/UI_REFERENCE_RESEARCH.md) and [visual review](docs/UI_QUALITY_REVIEW.md).

The new Windows desktop interface lives in `ui/`. React/TypeScript calls Tauri commands, which own a private JSON-line Python sidecar. The sidecar reuses the same `Service`, `Store`, `TaskRunner`, MCP server, SQLite state, and Bearer token as the original PySide6 app. No desktop management HTTP listener is exposed. The original `start.bat`, `build.bat`, and `mcp_code/app.py` remain available.

For development on Windows 11:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
cd ui
npm ci
npm run tauri dev
```

The development window starts the Python bridge from the repository's `.venv`. Start the MCP server from Home, Code or Connection settings. Server and tunnel auto-start are off by default. Projects, permissions, file previews, change approvals, fixed tasks, and activity use the existing backend. Task commands prefer a project `.venv`, then an explicitly chosen interpreter, then Python on `PATH`. The exact selected command is shown before task approval. Approved project code runs as your Windows user.

Press **Ctrl+K** for the command palette. The active navigation selection and connection controls use Motion layout transitions. Home shows real SQLite aggregates and seven days of recorded events. The UI component choices and licenses are documented in [Liquid design notes](ui/DESIGN.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

To build the Windows installer and bundled sidecar:

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
cd ui
npm ci
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
```

The script creates `ui/src-tauri/binaries/mcp-code-sidecar.exe`, builds the frontend, and invokes Tauri packaging. Generated binaries are ignored by Git. The packaged app uses the bundled Python sidecar; users do not need to install Python or Node.js. Verify the installer output under `ui/src-tauri/target/release/bundle/` before sharing it. The installer remains a release candidate until manual checks pass; nothing is published automatically.

The Connections page can start and stop an app-owned official `tunnel-client.exe`, run its `doctor --profile ... --explain` check, and show sanitized process logs. Choose the executable and profile in Settings, or put the official executable on `PATH`. The process must inherit `CONTROL_PLANE_API_KEY` from a secure environment; the app never stores or displays the key. A running process is shown as **Process running**, not as proof of remote connection. Tunnel auto-start and reconnect require explicit opt-in. Existing tunnel profiles are not modified by the app.

Validation commands:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe tests\smoke_liquid_sidecar.py
cd ui
npm run check
cargo check --manifest-path src-tauri\Cargo.toml
```

- `mcp_code/server.py`: 22 typed MCP tools on `127.0.0.1`, authenticated with a local bearer token.
- `mcp_code/service.py` and `security.py`: project scope, path checks, diff staging, atomic writes, conflict checks and rollback.
- `mcp_code/store.py`: SQLite projects, permissions, pending changes, original file bytes, tasks and events in `%LOCALAPPDATA%\MCP Code`.
- `mcp_code/tasks.py`: fixed task catalog, local approval, 180-second timeout, process-tree termination on Windows and 100 KB returned logs.
- `mcp_code/app.py`: PySide6 dashboard, project explorer, diff approval, task queue and settings.

## Install and run on Windows 11

Install Python 3.12 or newer and Git if you need Git tools. From this directory, run `start.bat`, or:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m mcp_code.app
```

The app listens only after you click **Uruchom MCP**. The default endpoint is `http://127.0.0.1:8765/mcp`. The local bearer header value is stored outside the repository at `%LOCALAPPDATA%\MCP Code\mcp-token.txt`; keep this file private. The unauthenticated `/healthz` endpoint reports only server availability. Copy `config.example.toml` to `config.toml` next to the source tree or EXE to set the initial port; changes made in Settings are saved in the local Qt settings store.

For a server-only process without the GUI, use `.\.venv\Scripts\python.exe -m mcp_code.app --server --port 8765` (or `MCP Code.exe --server --port 8765` from the packaged folder). This uses the same SQLite state and bearer token.

Add a project in **Projects**. It starts with read access only. Select it, then use the project's **Permissions** section to grant edit, delete, or build access. These permissions are checked on every MCP call and again when a queued action is approved. MCP edit tools create a pending diff in **Change approvals**, available from Code or Settings. Inspect and approve it locally. Build and test requests appear in **Tasks**, also reachable from Code or Settings; the app shows the exact command before execution.

To run tests: `.\.venv\Scripts\python.exe -m pytest -q`. To build a Windows folder containing `MCP Code.exe`, run `build.bat`. Keep the entire `dist\MCP Code` folder together.

## Connect to ChatGPT web

ChatGPT web cannot connect directly to `localhost`. The recommended route is [OpenAI Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels), which opens an outbound connection and keeps the local server private. The tunnel needs a `tunnel_id`, a *tunnel runtime API key* and tunnel permissions. This key is for the optional tunnel transport; the MCP Code app itself does not call the OpenAI API. Do not place the key in this repository or in command arguments.

1. Start MCP Code, add a test project and start the server. Confirm `http://127.0.0.1:8765/healthz` responds.
2. In [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels), create or select a tunnel associated with the intended ChatGPT workspace. Ensure the operator has **Tunnels Read + Use**. Obtain a restricted runtime key for `tunnel-client`.
3. Install the official [tunnel-client release](https://github.com/openai/tunnel-client/releases). Run `tunnel-client help quickstart` and `tunnel-client profiles samples list`; select the installed client's HTTP MCP sample. Initialize a profile with its `init` guidance, the tunnel ID and `http://127.0.0.1:8765/mcp` as the backend URL.
4. Configure the profile's `control_plane.api_key` with an `env:CONTROL_PLANE_API_KEY` reference. Configure `mcp.extra_headers.Authorization` **and** `mcp.discovery_extra_headers.Authorization` as `file:C:/Users/<user>/AppData/Local/MCP Code/mcp-token.txt`, using your actual token file path. The file contains the complete `Bearer ...` value. [The official tunnel-client configuration](https://github.com/openai/tunnel-client/blob/master/docs/configuration.md) supports file-backed header values. Set the runtime key in the local process environment through your secure local credential workflow.
5. Run `tunnel-client doctor --profile mcp-code --explain`, then `tunnel-client run --profile mcp-code`. Keep it running and check `/readyz` and active polling in its local UI.
6. In [ChatGPT Plugins](https://chatgpt.com/plugins), choose **Add custom MCP server → Tunnel**, select the tunnel, use **No authentication** for the ChatGPT-to-tunnel app connection (the private tunnel and backend bearer header provide transport authentication), review the warning, create and install the plugin. Invoke `list_projects`, then `read_file` on a harmless test file. Test a proposed write only when the workspace permits it, and approve it in MCP Code.

If discovery fails, check the tunnel's ChatGPT workspace association, operator permissions, tunnel readiness and both backend header settings. The tunnel setup and actual ChatGPT invocation require access to your own OpenAI account and were not verified by the local test suite. [Official custom MCP instructions](https://developers.openai.com/api/docs/guides/custom-mcp-server) describe the current ChatGPT web UI and supported transports. Your plan, workspace policy and enabled tool permissions determine whether write actions are available. A visible custom-server button alone does not prove write access. In a read-only workspace, leave edit, delete and build permissions disabled and use the read tools.

For `tunnel-client` v0.0.20, MCP Code does not advertise OAuth: `GET /.well-known/oauth-protected-resource/mcp` and other `/.well-known/` discovery requests return `404`, while `/mcp` still requires the local Bearer header and returns `401` without it. After replacing the EXE, stop the old MCP Code process, start the new one, then rerun `tunnel-client doctor --profile mcp-code --explain`. No tunnel profile or token change is needed for this response-code fix. [Tunnel-client troubleshooting](https://github.com/openai/tunnel-client/blob/master/docs/troubleshooting.md) describes its discovery probes.

## Security and operational limits

- Server binding is fixed to loopback; do not forward the local port directly to the public Internet. The local token protects MCP requests. Other processes running as the same Windows user may be able to access the token file and SQLite database.
- Paths reject `..`, absolute paths, symlinks and Windows reparse points at validation time. Hidden dependency folders and common secret file names are blocked. This is a conservative name-based policy, not a full secret scanner or a kernel-level filesystem sandbox. Do not add an untrusted project containing sensitive files under ordinary names. Highly concurrent replacement of path components is outside the guarantees of path-based checks.
- Proposals store original file bytes in SQLite outside the project. Writes use a temporary file and `os.replace`. Approval and rollback reject detected conflicts. Files larger than 2 MB, binary files and secret-named files are not editable through MCP. Secret-file exceptions are not implemented in this release.
- Approved build and test tasks run project code under the current Windows user. They are **not sandboxed** and may access the network and files outside the project. Only approve tasks for projects you trust. Git status and diff use fixed argument lists. The server exposes no arbitrary command tool.
- Search results and directory listings are paged, but each query scans up to 10,000 hits. Very large projects may take time. The UI uses Qt's filesystem model to load the explorer asynchronously.
- The local test suite validates MCP tool discovery and a representative read, not a real ChatGPT connection. Secure MCP Tunnel is an external component, configured separately. Public HTTPS proxy deployment and OAuth are not included.

## License

MCP Code is distributed under the [MIT License](LICENSE).
