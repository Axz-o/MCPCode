# MCP Code Liquid — desktop design notes

The attached Raycast screenshot is a quality reference for compact spacing, type hierarchy, restrained selection, and floating surfaces. MCP Code uses its own navigation, iconography, project controls, and information layout.

## Foundation

- Neutral charcoal surfaces, thin borders, soft shadows, and a single restrained status green.
- Compact Windows UI typography, tight rows, explicit keyboard hints, and no dashboard metric cards.
- One spring family in `src/motion.ts` for shared layout movement; reduced motion is respected through Motion's user preference and the in-app switch.
- The dashboard shows live projects, local MCP and tunnel process state, approval queues, and recent audit events from the existing Python service.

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
| [Libraries.dev](https://libraries.dev) | Free effects considered; decorative effects do not suit the utility shell. |
| [Board UI](https://boardui.com) | Dashboard oriented components; not needed for the compact workspace. |
| [Affect UI](https://affectui.com) | Select and switch components considered; current native controls remain more consistent. |
| [Kobra](https://kobra.systems) | License and paid access did not fit this integration. |
| [Watermelon UI](https://ui.watermelon.sh) | Blocks considered; no block matched the focused desktop workflow. |

Only the Arc UI dropdown source, `cmdk`, Motion, Radix's dropdown primitive, and Lucide icons were added for these interactions. The Python MCP tools, token, permissions, and approval flow remain behind the existing bridge.
