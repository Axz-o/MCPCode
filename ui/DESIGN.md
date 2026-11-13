# MCP Code Liquid UI 2.0 — desktop design notes

## Alpha shell direction (Stage 2, pending visual approval)

The application chrome now uses a 58 px tool rail, a 240–380 px resizable workspace pane, a restrained project tab in the custom titlebar, and a compact content toolbar. The rail is for destinations; the adjacent pane is for actual projects and local connection controls. `--shell-rail`, `--shell-panel`, `--shell-chrome`, `--shell-hover`, `--shell-selected`, and `--shell-hairline` define the shared dark/light materials in `src/index.css`. Focus rings remain visible, selection uses a shared Motion layout element, and reduced motion applies to the shell. Stage 3 will decide how screen content uses this foundation after review.

The Raycast screenshot remains a reference for spacing and precise interaction. The current direction adds macOS-inspired simplicity while retaining MCP Code's own identity. This is the Stage A/B checkpoint; detailed screen redesign follows visual review.

## Foundation

- Neutral charcoal and off-white themes, grouped surfaces, thin borders and soft shadows.
- Four Simple destinations, an expandable Home connection card and compact task, project and review actions backed by real state.
- The supplied app icon is cropped to reduce its empty alpha margin; the supplied interface logo appears in the sidebar. Tauri generates Windows ICO and macOS ICNS from the cropped app icon.
- Native overflow uses slim, rounded CSS scrollbars. WebView2/WebKit use `::-webkit-scrollbar`; engines without it use standard scrollbar properties. Inner file and diff panes retain their own native scrolling.
- Compact Windows UI typography, tight rows, explicit keyboard hints, and no dashboard metric cards.
- One spring family in `src/motion.ts` for shared layout movement; reduced motion is respected through Motion's user preference and the in-app switch.
- Home shows live projects, MCP state, actual task status and recent audit events from the existing Python service. The small `bot-avatars` character changes to `working` only while a backend task is running; it pauses when the window is inactive or motion is reduced.

## Implemented interactions

- `Ctrl+K` opens the floating command palette. [cmdk](https://github.com/dip/cmdk) provides search, grouping, roving selection, Enter, Escape, and dialog accessibility. MCP Code supplies actual navigation, project, server, tunnel, and diagnostic actions. Motion springs move the selected row and animate the panel.
- The sidebar's active plate glides between destinations through Motion shared layout. Arrow keys, Home, and End select and focus destinations.
- The connection pill expands into local process controls with the same Motion layout identity. Tunnel state only reports a running process, never a verified remote connection.
- The workspace selector adapts the free [Arc UI dropdown menu](https://uiarc.dev/components/dropdown-menu) implementation. Its trigger label morphs, and its item highlight glides. The vendored MIT notice is in `THIRD_PARTY_NOTICES.md`.

## Library review

| Reference | Fit and decision |
| --- | --- |
| [Arc UI](https://uiarc.dev) | Free MIT dropdown integrated; command palette reference informed spacing. |
| [Be UI Pro](https://pro.beui.dev) | Paid component access; not installed. |
| [Bencho](https://bencho.dev) | Interaction studies; no proprietary source copied. |
| [Libraries.dev](https://libraries.dev) | Free MIT `bot-avatars` installed for task status; gooey effects reviewed and deferred because no nonduplicative Home action cluster fit. The free agent skill was installed and its read-only review applied. |
| [Board UI](https://boardui.com) | Dashboard oriented components; not needed for the compact workspace. |
| [Affect UI](https://affectui.com) | Select and switch components considered; current native controls remain more consistent. |
| [Kobra](https://kobra.systems) | License and paid access did not fit this integration. |
| [Watermelon UI](https://ui.watermelon.sh) | Blocks considered; no block matched the focused desktop workflow. |

The Python MCP tools, token, permissions, and approval flow remain behind the existing bridge. See [research audit](../docs/LIQUID_UI_2_RESEARCH.md) for placement decisions, risks and remaining stages.
