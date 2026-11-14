# Aurora — isolated visual preview

Aurora is a development-only React/Tauri prototype. It does not connect to the MCP backend, send messages to a model, run tasks, change permissions, or persist project edits. The existing Chat remains the production entry point.

## Launch on Windows

```powershell
cd D:\Pulpit\MCPCode\ui
$env:VITE_AURORA_PREVIEW = '1'
npm run tauri dev
```

Alternatively, while Vite is running, open `http://localhost:1420/?aurora=1` in the Tauri WebView. Clear `VITE_AURORA_PREVIEW` and restart to return to the original Chat in development.

## Components and behavior

- `AuroraApp.tsx`: preview state, three-column shell, icon rail, window controls, local project/conversation switching.
- `AuroraPanels.tsx`: searchable sidebar, keyboard-operated project popover, appearance drawer, task sample.
- `ConversationView.tsx`: sample conversation, expandable sample change summary, empty state and local-only composer.
- `sampleData.ts`: all example projects, messages, task and file names.
- `aurora-tokens.css` and `aurora.css`: scoped visual system, light/dark themes, responsive layout and motion.

The preview controls for searching, selecting folders and conversations, opening panels, changing theme/accent, collapsing the sidebar and adding a local message work in the current window. Folder color changes and added messages are temporary. The task line and proposed file changes are explicitly marked as examples. Connections and permissions settings are informational in this prototype.

## Design choices

The OpenBot source was studied as a quality benchmark for a rail plus context sidebar plus conversation layout, compact rows, a stable bottom composer and restrained overlays. Aurora uses original React components and its own tokens. No OpenBot code or assets are included. The workspace now sits inside a rounded inner window; the rail and titlebar remain in the outer shell. Sidebar and chat use neighboring surface tones instead of full-height divider lines, and the composer is a compact pill that expands for longer text.

Inter Variable is loaded from the installed `@fontsource-variable/inter` package. Body text is 15px, main controls 14–15px, secondary text 13px, and headings 19–22px. The frame uses a 56px rail and 280px sidebar; the conversation keeps a readable maximum width. Colors use neutral surfaces and one quiet mint accent. Motion uses a spring-driven shared rail selection, short panel transitions and a controlled change-summary expansion; system and local reduced-motion preferences are respected.

Review captures from the real Tauri WebView are in `docs/aurora-*.png` (dark/light at 1440×900 and 1280×800, empty chat, project selector and settings).
