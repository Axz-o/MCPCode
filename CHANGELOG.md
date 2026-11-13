# Changelog

## 0.1.0 — Windows public alpha candidate

- Unified desktop navigation around Home, Code, Projects, Activity and Settings. Existing file browsing, approvals, fixed tasks and connection diagnostics remain reachable through contextual actions.
- Added an external AI Code workspace with real selected-project, MCP, tunnel, approval, task and recorded event state. It does not present a simulated chat or claim a remote ChatGPT connection.
- Added real SQLite aggregates for project count, completed tasks, currently applied changes and seven days of recorded events on Home.
- Corrected whole-row project hover and Activity timeline expansion in both themes, including the minimum window size.
- Added a narrowly scoped Tauri action that opens `https://chatgpt.com/` in the system browser.
- Kept local Bearer authentication, project scoping, permission gates, approvals and fixed task execution unchanged.

The NSIS installer has been installed and checked locally; end-to-end external client and approval workflows still need review before publication. The older `0.2.0-dev` entry below was a development preview, not a public Tauri release; the desktop package uses `0.1.0` for the first public version without changing its application identifier or local data paths.

## 0.2.0-dev — Liquid preview

- Added a React, TypeScript, Vite, Tailwind CSS, Motion, and Tauri 2 desktop interface while preserving the PySide6 app.
- Added a private Tauri-to-Python sidecar bridge that reuses existing service permissions, local approvals, SQLite state, and MCP Bearer authentication.
- Added functional Dashboard, Projects, Explorer, Changes, Tasks, Connections, Activity, Settings, and first-run project onboarding views.
- Reworked the app shell and Overview into a compact dark utility, with a `cmdk` command palette, shared-layout navigation and connection dock, and an MIT-licensed Arc UI workspace menu.
- Added app-owned official tunnel-client lifecycle controls, diagnostics, bounded sanitized logs, and opt-in startup preferences. Process status does not claim verified remote connectivity.
- Added project virtual environment and explicit interpreter selection for fixed Python tasks.
- Added regression tests for the bridge, OAuth discovery 404, unauthenticated MCP 401, and interpreter selection with spaces in project paths.

This is a development preview. Credential Manager support, language-aware code preview, verified tunnel readiness, and release validation remain open.
