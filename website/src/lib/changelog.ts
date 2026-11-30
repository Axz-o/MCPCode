/**
 * Changelog entries shown on /changelog/ and in the admin console.
 * Add a new release at the top of the list.
 */

export type ChangelogSectionLabel = "Added" | "Improved" | "Fixed";

export interface ChangelogEntry {
  version: string;
  date: string;
  tag: string;
  sections: {
    label: ChangelogSectionLabel;
    items: string[];
  }[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: "0.3.0",
    date: "2026-11-28",
    tag: "v0.3.0",
    sections: [
      {
        label: "Added",
        items: [
          "Zero Friction Gateway for pairing MCP Code with ChatGPT through an OAuth 2.1 connection flow.",
          "Read-only and Staged edits modes with mandatory local approval before a proposed file change reaches disk.",
          "Signed Windows updater bundles with in-app update verification.",
        ],
      },
      {
        label: "Improved",
        items: [
          "ChatGPT widget message delivery now uses an atomic lease so two open tabs cannot process the same command.",
          "Valid desktop connections resume after restarts and temporary network interruptions without bypassing revoked access.",
          "Project mismatch messages now show which project is connected before a prompt can be sent.",
        ],
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-22",
    tag: "v0.2.0",
    sections: [
      {
        label: "Added",
        items: [
          "Google Gemini provider support in API Mode with model selection, 503 retry, and distinct 503/429/timeout messages.",
          "Post-update What’s New changelog modal and in-app updater download/launch support.",
          "Docked Review changes bar above the chat composer with single-file Accept/Reject buttons and Markdown chat formatting.",
          "Changelog page on the MCP Code website.",
        ],
      },
      {
        label: "Improved",
        items: [
          "Circular color swatch picker for UI Accent color in Settings → Appearance.",
          "Refined project customization popover with folder path display and one-click path copy.",
          "Edge-aware hover tooltips with keyboard shortcut badges.",
        ],
      },
    ],
  },
  {
    version: "0.1.3-alpha",
    date: "2026-11-21",
    tag: "v0.1.3-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Unified Review changes card in Chat with collapsible file rows (New, Edited, Deleted), +/- line counts, inline diff preview, and Reject all / Accept all actions.",
          "Accent color picker in Settings → Appearance (Blue, Sage, Teal, Plum, Graphite).",
        ],
      },
    ],
  },
  {
    version: "0.1.2-alpha",
    date: "2026-11-21",
    tag: "v0.1.2-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Inline bulk Approve all and Reject all controls for pending changes directly in the Chat timeline.",
        ],
      },
    ],
  },
  {
    version: "0.1.1-alpha",
    date: "2026-11-21",
    tag: "v0.1.1-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Bulk Approve all and Reject all actions in Settings → Approvals.",
          "Simple / Advanced mode switch in Settings → Connections with an inline 4-step ChatGPT setup flow.",
        ],
      },
      {
        label: "Fixed",
        items: [
          "Fixed button icon and label wrapping in Settings → Connections.",
          "Cleaned up orphaned tunnel-client.exe processes before starting Secure Tunnel and surfaced the last tunnel log line on startup failure.",
        ],
      },
    ],
  },
  {
    version: "0.1.0-alpha",
    date: "2026-11-21",
    tag: "v0.1.0-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Aurora desktop UI built with React, TypeScript, Vite, Motion, and Tauri v2, backed by a private Python MCP sidecar.",
          "Local Streamable HTTP MCP server (127.0.0.1:8765/mcp) with Bearer token authentication and per-project permissions.",
          "Mico Chat supporting both MCP (paired with ChatGPT Web) and direct API providers.",
          "Secure Tunnel lifecycle management, diagnostics, DPAPI credential storage, Meet Mico onboarding, and in-app update checks.",
        ],
      },
    ],
  },
];

export function changelogItemCount(entry: ChangelogEntry): number {
  return entry.sections.reduce((sum, section) => sum + section.items.length, 0);
}
