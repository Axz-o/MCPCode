# MCP Code Liquid UI 2.0 preview

React, TypeScript, Vite, Motion, and Tauri 2 desktop preview for the existing Python MCP Code service. The backend still owns the Bearer token, project permissions, local approvals, SQLite state, and MCP tools.

From the repository root, install the Python development dependencies into `.venv`. Then:

```powershell
cd ui
npm ci
npm run tauri dev
```

Simple Mode opens by default with Home, Projects, Activity and Settings. Use the sidebar switch for Advanced Mode, which retains the technical views and approval controls. Appearance and mode choices persist across restarts. Use `Ctrl+K` to open the command palette. The connection card expands to show observed endpoint and tunnel process state; it does not reveal the Bearer token.

Run `npm run build` for the frontend and `cargo check --manifest-path src-tauri/Cargo.toml` for the Tauri host. A local release EXE without an installer can be built with:

```powershell
npx tauri build --config src-tauri/tauri.bundle.conf.json --no-bundle
```

The release build expects the prebuilt private sidecar. Use the repository's `build_liquid.ps1` for a complete Windows package. This checkpoint covers the shell and Home; other Simple screens will be refined after visual review. See [design notes](DESIGN.md) and [research audit](../docs/LIQUID_UI_2_RESEARCH.md).
