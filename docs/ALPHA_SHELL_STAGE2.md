# Alpha shell — stage 2

## Reference audit

OpenBot's desktop preview uses a compact icon rail, a working list beside it, restrained top chrome and a large content area. Its dense rows and quiet surfaces make the application feel like a tool. MCP Code's current shell has one broad sidebar, repeated branding, small navigation text and weak separation between navigation and project context. OpenBot is a quality reference only; its PolyForm Noncommercial source and assets are not copied.

## Scope approved for this stage

1. Preserve the current React/Tauri route, backend calls and screen content.
2. Give the shell a narrow navigation rail and a collapsible workspace pane with real projects and connection state.
3. Keep Simple and Advanced destinations, command search, project selection, mode control and connection controls functional.
4. Refine the titlebar, topbar, typography and dark/light surface tokens.
5. Verify the actual Tauri window, keyboard navigation, resizing, themes and reduced motion. Capture before and after screenshots.

Home, Projects, Tasks/Activity and Settings content remain for the next review stage.

## Implemented

- 58 px icon rail and a separate workspace pane containing projects from the backend, command search, Simple/Advanced control and live MCP/tunnel process state.
- Sidebar collapse persists locally. The expanded pane resizes from 240 to 380 px with pointer dragging or Arrow/Home/End on its accessible separator; width persists locally.
- Titlebar uses the existing Tauri window APIs for dragging and window controls, with project context. The primary navigation keeps Motion's shared selection layout, focusable destinations and tooltips.
- The shell has explicit dark and light surface tokens and a compact topbar. Screen bodies were left intact for Stage 3.
- No new component packages, OpenBot assets or backend changes were needed.

## Tauri verification

The screenshots were captured from the running Tauri WebView2 window at 1440 × 900, with real local project and server state:

- [Before](alpha-shell-before.png)
- [After — dark](alpha-shell-after-dark.png)
- [After — light](alpha-shell-after-light.png)
- [Collapsed](alpha-shell-collapsed.png)

In the desktop window, collapse measured 58 px and made the workspace pane inert; keyboard resizing changed the pane from 284 to 300 px and persisted the width; Ctrl+K opened the command palette; Arrow Down moved selection and focus from Home to Projects; Simple displayed four destinations after transition and Advanced restored eight; reduced motion set `data-motion="off"`; maximize, restore and double-click maximize used the Tauri window API successfully. Appearance and sidebar width used during verification were restored afterward.

## Validation and next review

`npm run lint` passed with five existing React effect warnings. `npm run check`, `npm run test:appearance` (5/5), and `npm run build` passed. The build still warns about its 735.86 kB JavaScript chunk. `npm run lint:anti-slop` reports the same 25 diagnostics as the prior review; none was suppressed. `py -m pytest -q` passed with 13 tests, 1 skip and one third-party `anyio`/pytest deprecation warning. The bare `pytest -q` command was unavailable on PATH in this shell, so the Python launcher was used.

Stage 3 screen redesign and end-to-end testing of MCP connection, approvals and permissions remain alpha blockers. This stage does not claim release readiness.

## Recovery

Checkpoint commit `9e1633b` and tag `checkpoint/pre-alpha-shell-2026-11-13` preserve the pre-overhaul frontend. The separate `website/` directory was not included.
