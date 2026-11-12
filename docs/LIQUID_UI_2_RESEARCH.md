# Liquid UI 2.0 — audit and Stage A/B plan

Checkpoint: `f78b285` on `feature/liquid-ui` is the recoverable pre-redesign implementation. The current work changes the React/Tauri UI; the Python MCP server, permissions, database, and tunnel configuration remain outside this stage.

## Existing application

- React 19, TypeScript, Vite 8, Motion 14, cmdk and Tauri 2.12. The Rust bridge starts a development Python process or a bundled sidecar. Project scoping, approvals and task restrictions are enforced in Python.
- The shell already has a working command palette, shared-layout navigation, real project and approval data, and persistent Simple/Advanced and theme preferences. The Simple mode currently shows six destinations and links into technical Advanced views.
- Home has real connection controls but oversized empty project surfaces and no compact activity summary. Typography is small in several places. Scrollbar styling exists only in the palette; WebView defaults appear elsewhere.
- The supplied 1254×1254 application icon has visible alpha ≥24 only inside approximately `(185,201)–(1054,1069)`, leaving about 15% empty space on each side. The 1774×887 interface mark is wide and has substantial transparent padding.

## Libraries.dev read-only review

The free Libraries.dev skill was inspected and installed. Its `libraries review` workflow was performed against this React/Vite project; it is an agent review command, not a project CLI. [Free package docs](https://libraries.dev/how-to-use) state MIT licensing and React 18+ compatibility.

1. `ui/src/SimpleHome.tsx` connection/status area → `bot-avatars`, one 32 px `square` avatar. Use `working` only for a genuinely running task; otherwise `default`, and pause when inactive, hidden or motion is reduced. A server being on does not mean an agent is working.
2. `ui/src/SimpleHome.tsx` quick actions → `liquid-gooey` only if a small expanding action cluster improves access. Avoid filters over lists or text and turn it off under reduced motion.
3. `ui/src/App.tsx` backend startup → `thinking-orbs` could replace the existing spinner for operations lasting at least two seconds. Defer because Stage B has no measured long-running status UI beyond startup.
4. `border-beam`, `metal-fx`, `voice-glow`, `img-fx` → no justified placement in this stage. There is no voice or image-generation workflow; routine navigation does not warrant WebGL.

## Implementation stages

- **A:** visual tokens, appropriately sized supplied brand assets, Windows icon set, integrated titlebar, four-item Simple navigation, native scroll styling, platform-aware macOS titlebar preparation.
- **B:** compact Home with real status, project/approval/task entry points, one restrained avatar, purposeful shared-layout motion. Stop for visual review.
- **C after review:** redesign Projects, Activity, Settings and other advanced surfaces; refine palette and guided onboarding.
- **D after review:** multi-platform and installer validation, scaling/accessibility sweep, full regression and release process.

## Platform limits and risks

- Windows WebView2 supports `::-webkit-scrollbar`; Firefox-style `scrollbar-width/color` provides a fallback. WKWebView and macOS system scrollbar preferences can override visual details. Preserve native overflow and input methods.
- The Windows custom titlebar needs real window API calls, drag, double-click, focus and resize checks. macOS should retain native decorations; its separate Tauri configuration can be checked for syntax on Windows but needs a real Mac test.
- Icon cache can obscure taskbar changes. Verify generated ICO dimensions and the release executable separately; installed taskbar appearance requires an install and cache refresh.
- Review Home at about 1000×700, 1280×800, 1920×1080 and ultrawide; inspect light/dark mode, reduced motion, scrollable panels, mode switching, primary actions and keyboard focus. Do not infer backend connection from a running tunnel process.

## Sources

- [Libraries.dev Bot Avatars](https://libraries.dev/bots), [Gooey](https://libraries.dev/gooey), [free skill](https://github.com/Jakubantalik/Libraries.dev/blob/main/skills/libraries-dev/SKILL.md)
- [Motion layout animation](https://motion.dev/docs/react-layout-animations)
- [Tauri window customization](https://v2.tauri.app/learn/window-customization/), [platform configuration](https://v2.tauri.app/reference/config/)
- [Apple macOS design guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos.md)
