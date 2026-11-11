# MCP Code Liquid frontend

React, TypeScript, Vite, Motion, and Tauri 2 desktop preview for the existing Python MCP Code service. The backend still owns the Bearer token, project permissions, local approvals, SQLite state, and MCP tools.

From the repository root, install the Python development dependencies into `.venv`. Then:

```powershell
cd ui
npm ci
npm run tauri dev
```

Use `Ctrl+K` to open the command palette. The app shell, menu, navigation, connection dock, and Overview are described in [DESIGN.md](DESIGN.md). Run `npm run build` for the frontend and `cargo check --manifest-path src-tauri/Cargo.toml` for the Tauri host. The full packaging command is in the repository root README.
