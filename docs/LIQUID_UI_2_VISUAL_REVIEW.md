# Liquid UI 2.0 — Stage A/B visual review

The Home screenshots render the production React bundle in Microsoft Edge with a clearly synthetic local bridge response: two sample projects, one completed task, and three sample events. They show layout and theme behavior; they do **not** verify a live MCP connection or backend action. The development Tauri app was launched and read real local data, but reliable capture of its Home screen was unavailable after the Computer Use helper failed to initialize.

| Window size | Dark | Light |
| --- | --- | --- |
| 1000×700 | [Dark compact](home-preview-dark-1000.png) | [Light compact](home-preview-light-1000.png) |
| 1280×800 | [Dark standard](home-preview-dark.png) | [Light standard](home-preview-light.png) |
| 1920×1080 | [Dark wide](home-preview-dark-1920.png) | — |
| 3440×1440 | [Dark ultrawide](home-preview-dark-3440.png) | — |

The 1000×700 view scrolls its main content while the sidebar remains fixed. The ultrawide view keeps Home at a readable 1120 px maximum width. Extra file, diff and log panes retain native inner scrolling only where needed.

Compiled scrollbar CSS was also rendered in headless Edge in both themes: [dark scrollbar](scrollbar-dark-edge.png), [light scrollbar](scrollbar-light-edge.png). Both have thin rounded thumbs and no arrow controls in that renderer. Actual WebView2/WKWebView hover, dragging, wheel, touchpad and macOS system preference behavior still need hands-on verification.

The [32 px icon extracted from the release EXE](release-exe-icon.png) confirms that the newly generated icon is embedded. Taskbar icon caching and an installed bundle remain to be checked on Windows. The macOS configuration was prepared, but no real Mac build or interaction test was performed.

The connection detail row uses Motion `layout` plus `AnimatePresence`; the sidebar active plate uses a shared `layoutId`. Both are linked to real controls in the Tauri app. The task avatar uses the MIT `bot-avatars` implementation and maps only backend task status `running` to `working`. Motion pauses for in-app and system reduced-motion settings and when the window is inactive.
