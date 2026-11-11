# Changelog

## 0.2.0-dev — Liquid preview

- Added a React, TypeScript, Vite, Tailwind CSS, Motion, and Tauri 2 desktop interface while preserving the PySide6 app.
- Added a private Tauri-to-Python sidecar bridge that reuses existing service permissions, local approvals, SQLite state, and MCP Bearer authentication.
- Added functional Dashboard, Projects, Explorer, Changes, Tasks, Connections, Activity, Settings, and first-run project onboarding views.
- Reworked the app shell and Overview into a compact dark utility, with a `cmdk` command palette, shared-layout navigation and connection dock, and an MIT-licensed Arc UI workspace menu.
- Added app-owned official tunnel-client lifecycle controls, diagnostics, bounded sanitized logs, and opt-in startup preferences. Process status does not claim verified remote connectivity.
- Added project virtual environment and explicit interpreter selection for fixed Python tasks.
- Added regression tests for the bridge, OAuth discovery 404, unauthenticated MCP 401, and interpreter selection with spaces in project paths.

This is a development preview. Credential Manager support, language-aware code preview, verified tunnel readiness, and release validation remain open.
