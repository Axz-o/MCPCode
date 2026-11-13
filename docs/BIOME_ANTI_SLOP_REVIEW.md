# Frontend anti-slop review

The project-scoped Biome pass covers frontend TypeScript, TSX and JavaScript tests. The initial pass in this review reported 48 errors. After the targeted fixes it reports 25 errors and no warnings. No rule has been disabled or suppressed.

## Findings left for review

| Files | Rule | Count | Why it remains |
| --- | --- | ---: | --- |
| `ui/src/api.ts`, `ui/src/App.tsx` | `no-runtime-typeof` | 5 | The IPC `add_project` response is checked for an object with a positive safe integer ID before navigation. The Tauri file dialog results are checked for strings before passing paths to backend operations. Removing these runtime checks would weaken the boundary. The backend still validates project paths, commands and permissions. |
| `ui/src/appearance.ts`, `ui/src/projectAppearance.ts` | `no-runtime-typeof` | 8 | These checks parse untrusted localStorage JSON into accepted string, boolean and object values. They are the I/O boundary checks required before a value can affect persisted settings or project appearance. |
| `ui/src/appearance.ts`, `ui/src/projectAppearance.ts` | `no-known-value-widening` | 2 | `JSON.parse` returns `any` in TypeScript. The explicit `unknown` annotation prevents accidental property access until runtime validation succeeds. |
| `ui/src/AnimatedSegmentedControl.tsx`, `ui/src/AppearanceSettingsView.tsx`, `ui/src/ProjectAppearanceControls.tsx` | `a11y/useSemanticElements` | 7 | These are named groups of `button` controls with `aria-pressed`; `role="group"` describes them accurately. Replacing their flex/grid containers with `fieldset` would require CSS layout changes and would imply form grouping. Review this choice with a visual and assistive-technology pass before changing the markup. |
| `ui/src/App.tsx` | `a11y/noStaticElementInteractions` | 2 | The file-list containers only delegate arrow-key events from focused native buttons. The containers are not focus targets or controls. |
| `ui/src/Titlebar.tsx` | `a11y/noStaticElementInteractions` | 1 | Mouse down starts the native Tauri window drag gesture. The minimize, maximize and close controls are separate keyboard-operable buttons. |

The `plugin` category in Biome's reporter combines the GritQL findings. The underlying messages identify 13 `no-runtime-typeof` and 2 `no-known-value-widening` findings.

## Safety decisions

- The project appearance loader now constructs typed entries from validated values. It keeps data keys such as `__proto__` inert through `Object.fromEntries`.
- The general IPC response type still relies on operation-specific TypeScript contracts. A broad replacement of all backend response handling would affect many application workflows and needs a separate, tested contract migration.
- Native Biome diagnostics above remain errors so the new anti-slop command currently exits with code 1. The existing `oxlint` command is unchanged.
