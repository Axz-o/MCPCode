# UI reference research

## Scope and provenance

Before this review, MCP Code's OpenBot comparison used the public preview, README, and repository structure. It did **not** inspect OpenBot's frontend components. On 13 November 2026, the source at commit `0d91c3e` was inspected directly from a shallow checkout. This document records only files actually opened. OpenBot is a reference for product structure and interaction quality; no source code or assets were copied into MCP Code.

## OpenBot files inspected

| Area | Source files | Observed pattern |
| --- | --- | --- |
| Shell and sizing | [`layout.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/layout.tsx), [`layout-constants.ts`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/layout-constants.ts), [`app-shell.css`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/styles/app-shell.css) | A compact rail and a separately sized side panel. The panel width and collapsed state persist; the shell reacts to restricted width. |
| Navigation | [`navigation.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/navigation.tsx), [`PageRail.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/window/PageRail.tsx), [`page-rail.css`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/window/page-rail.css) | Navigation context coordinates destinations and search. Rail buttons have stable icon geometry, labels and keyboard focus behavior. |
| Sidebar | [`WorkspaceSidebar.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/features/sidebar/WorkspaceSidebar.tsx), [`SidebarFrame.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/sidebar/SidebarFrame.tsx), [`SidebarNav.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/sidebar/SidebarNav.tsx), [`SidebarAgentRow.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/sidebar/SidebarAgentRow.tsx) | Real application state is composed into a narrow workspace list. Rows use a single visual hover/selection surface with separate contextual actions. |
| Tokens and motion | [`tokens.css`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/brand/src/tokens.css), [`tokens-light.css`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/brand/src/tokens-light.css), [`transitions.css`](https://github.com/nightly-labs/openbot/blob/0d91c3e/src/renderer/src/styles/transitions.css) | Semantic neutral colors support light/dark themes. Motion has consistent timing and reduced-motion handling. |
| Conversation structure | [`ConversationHeader.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/conversation/ConversationHeader.tsx), [`AgentActivity.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/conversation/AgentActivity.tsx), [`AgentChatEmptyState.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/features/conversation/AgentChatEmptyState.tsx) | The header manages constrained width; activity distinguishes current work from waiting; the empty state keeps the composer as the only action. OpenBot has a real agent runtime, unlike MCP Code's current external-client model. |
| Settings panel | [`SettingsPanel.tsx`](https://github.com/nightly-labs/openbot/blob/0d91c3e/packages/ui/src/components/SettingsPanel.tsx) | The panel has an explicit width contract and preserves readable room for the adjacent conversation. |

The examined files cover shell, rail, sidebar, selected conversation pieces, settings shell, tokens, and motion. Agent runtime and popover internals were **not** examined; no claim about their implementation is made here.

## Decisions for MCP Code

- Keep MCP Code's own React/Tauri architecture and project/permission model. Use a compact rail plus workspace area, with one surface for each whole project row including its contextual action.
- Keep MCP Code's existing font stack for this UI correction. OpenBot's use of Inter Variable is an observation, not a reason to copy bundled font files. A separate font change would require reviewing distribution and visual impact.
- Use the existing semantic light/dark tokens, existing Motion dependency, and reduced-motion preference. Activity disclosure animates its measured height and opacity while keeping the timeline connector aligned to the full row.
- Keep OpenBot branding, artwork, exact layouts, code, and assets out of MCP Code. The referenced OpenBot repository is licensed under [PolyForm Noncommercial](https://github.com/nightly-labs/openbot/blob/0d91c3e/LICENSE), so its implementation is not assumed reusable for a public commercial-capable MCP Code release.
