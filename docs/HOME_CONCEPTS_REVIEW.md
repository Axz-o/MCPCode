# Home — two design concepts for review

The current application is preserved at commit `743500b`. These are isolated visual prototypes, not a replacement for `SimpleHome` or a connected MCP client. The project names, paths, time, statuses, and approval count are representative sample data. The sample controls do not call the Python backend.

Run `npm run dev -- --host 127.0.0.1` from `ui/`, then open:

- A: `http://127.0.0.1:1420/preview/home-concepts.html?concept=a`
- B: `http://127.0.0.1:1420/preview/home-concepts.html?concept=b`

## A — macOS Native

![A — macOS Native, 1280×800](concept-a-macos-native-1280.png)

The window uses a light neutral material, a restrained sidebar, native-style grouped connection settings, system-style switches, and a dense project list with dividers. Recent activity occupies one line. The connection controls are directly visible, so no expansion is needed to discover them. The switches and row selection work locally in the prototype.

## B — macOS + iOS Liquid

![B — macOS + iOS Liquid, 1280×800](concept-b-macos-liquid-1280.png)

The window uses a dark work surface. The project list sits directly on it, without a surrounding card. A compact connection pill opens spring-animated controls; navigation selection glides between destinations, and a selected project reveals a short detail row. A small Bot Avatar occupies the narrow companion rail. The avatar uses the already installed MIT-licensed `bot-avatars` package. Motion uses the already installed `motion` package and respects reduced motion.

| Decision | A | B |
| --- | --- | --- |
| Connection | Visible grouped rows and switches | Compact pill with expanding controls |
| Projects | Light grouped list | Flat dark list with separators |
| Activity/approval | Single activity line | Activity line plus one approval row in the side rail |
| Motion | Standard subtle control changes | Spring layout for selection and disclosure |
| Character | Familiar system utility | Command-oriented desktop workspace |

Both maintain the four navigation destinations, improved MCP Code mark, and Simple / Advanced mode affordance. The remaining screens and backend are untouched. Navigation in the preview only changes its selected state; it does not enter the application pages.

The screenshots were captured in headless Microsoft Edge at exactly 1280×800. They show rendered React previews. They do not validate the final appearance in Tauri WebView2 or WKWebView.

References inspected: [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/), [Watermelon disclosure components](https://ui.watermelon.sh/animated-components/category/disclosure), [beUI](https://beui.dev/), [Arc UI](https://uiarc.dev/docs/introduction), and [BoardUI components](https://www.boardui.com/components). No source was copied from these libraries and no new package was installed for the prototypes.

**Decision gate:** choose A or B before replacing the working Home screen or extending the design to other pages.
