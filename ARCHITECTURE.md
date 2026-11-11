# MCP Code architecture inventory

## Baseline (before Liquid)

The Python application has two entry modes in `mcp_code/app.py`: a PySide6 control panel and `--server` for a headless MCP server. The control panel calls `Service`, `Store`, and `TaskRunner` directly. It starts Uvicorn in a thread and polls its loopback `/healthz` endpoint. `mcp_code/server.py` registers 22 FastMCP tools over Streamable HTTP at `/mcp` and wraps the ASGI application with `BearerGuard`. The guard leaves `/healthz` public, returns 404 for unsupported `/.well-known/` OAuth discovery, and requires the bearer token for MCP requests. There is no desktop management HTTP API.

`Service` owns project-scoped read, search, staging, diff, approval, conflict, rollback, and Git operations. `security.py` validates roots and relative paths and rejects common secret file names, symlinks, and reparse points. `Store` persists projects, per-project permissions, changes with original bytes, tasks, and events in SQLite under `%LOCALAPPDATA%/MCP Code`. `TaskRunner` offers a fixed catalog, local approval, timeout, cancellation, and bounded returned logs. The current Windows folder build uses PyInstaller (`build.bat`) and excludes a conflicting ICU library that PyInstaller may find on `PATH`.

The prior UI is monolithic: `app.py` builds five Qt tabs and reads the service directly. The file explorer uses `QFileSystemModel`; this is a local UI surface, not an MCP authorization path. The status polling and repeated list reconstruction can cause needless work. Approval confirmation depends on backend validation, but the UI offers limited conflict context. Python tasks use `py -m ...`, which may select a system interpreter instead of the project's environment. Build/test commands execute project code as the current Windows user, without a sandbox. Path checks are path based and do not eliminate all races with concurrent filesystem mutation. Secret detection is name based. These are existing security and architecture limits, not guarantees of the new UI.

Baseline tests: `7 passed, 1 skipped` on Windows (symlink creation unavailable); the junction test passed. The remote `main` commit was `72dd641`; the local source was preserved in `795fb43` on `feature/liquid-ui` before migration.

## Liquid migration boundary

The React/TypeScript renderer uses **Tauri commands only** for privileged actions. It has no direct filesystem, shell, or network management access. Rust owns the desktop process lifecycle and a narrow JSON-line IPC channel to a managed Python sidecar. The sidecar dispatches an explicit allowlist into the existing `Service`, `Store`, and `TaskRunner`. MCP Streamable HTTP remains a separate loopback listener with the existing bearer guard. No unauthenticated management endpoint is added.

The PySide6 entry point and PyInstaller folder build remain available during migration. The new renderer has its own design tokens and motion primitives. Production Windows packaging must include a Python sidecar binary so end users do not need a Python installation; development may use the local virtual environment. The official Secure MCP Tunnel remains an external executable and is never replaced by a custom transport.

## Liquid implementation

`ui/src/App.tsx` is the React shell and screen composition; `ui/src/index.css` owns visual tokens and responsive rules, and `ui/src/motion.ts` owns shared animation values. `ui/src/api.ts` defines the typed IPC payloads. Tauri's `backend_call` command owns a single child process and serializes JSON-line requests over its private stdin/stdout. The Python bridge dispatches an allowlist of service methods. The window retains native Windows titlebar controls and resize behavior. Preferences for motion and manual MCP port live in renderer local storage; tunnel process preferences live in the Tauri app config directory. No bearer token is copied to the renderer.

The Rust tunnel manager launches only a selected `tunnel-client.exe` executable with fixed `run --profile` arguments and a validated profile name. It checks for a process-environment credential without returning the value, owns the child handle, prevents duplicate starts, and stops only that child. It bounds and redacts displayed log lines. Automatic start is disabled by default. `process_running` means only that the OS process is alive; the official client and remote workspace must be diagnosed separately. No tunnel profile or credential is modified. A trusted executable and runtime key are external prerequisites.

The Python project table adds an optional interpreter path with an in-place SQLite migration. The fixed task catalog prefers a nonsymlink project `.venv` or `venv`, then a user-selected executable, then Python on the host `PATH`. Task execution still requires `can_build` and local approval; it remains unsandboxed and thus should be used only for trusted projects. The old Qt UI reads the same schema without requiring the new field.

Open limitations: the current explorer has read-only previews but no language-aware highlighting; the tunnel state does not independently prove remote connection readiness; Credential Manager is not integrated; a Windows installer and full end-to-end UI workflow must be tested on each supported Windows build before release.
