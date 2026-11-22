---
title: "Reviewing Diffs and Managing Project Permissions"
description: "How MCP Code keeps local files safe: per-project read/edit/delete/build toggles, docked single-file Accept/Reject controls, and per-message applied history."
order: 3
updatedAt: "2026-11-22"
readingTime: "4 min"
badge: "Workflow"
---

Every project in **MCP Code** starts **read-only**. Whether edits come from **ChatGPT Web (MCP mode)** or **API Mode**, proposed file modifications pause in a diff review queue until you explicitly approve them.

## 1. Per-project permissions

Open **Settings → Approvals** (or click the project folder menu in the sidebar) to configure what Mico is allowed to propose for each repository:

- **Read** — list directories, read files, and search code (enabled by default).
- **Edit** — propose new files or edits to existing files (`propose_file`).
- **Delete** — propose file removals (`propose_delete`).
- **Build** — propose build/test commands (always confirmed before execution, with a 180-second timeout).

## 2. Docked Review changes panel

In **v0.2.0**, pending changes appear in the **Review changes** panel docked directly above the chat message bar:

![Docked Review changes card and Mico diff workflow](/screenshots/approvals-diff.png)

- **Badge types**: `New` (green) for newly created files/folders, `Edited` (amber) for modifications to existing files, and `Deleted` (rose) for removals.
- **Per-file quick actions**: click **✓** (Accept) or **×** (Reject) directly on any file row without leaving the thread.
- **Inline unified diff**: click any file row to inspect line-by-line additions (`+`), deletions (`-`), and line numbers.
- **Bulk actions**: use **Reject all** or **Accept all** at the bottom of the dock when a turn modifies multiple files, or collapse the dock header while reading earlier messages.

## 3. Applied changes history

Once approved, changes are written to disk immediately and summarized in a collapsible **Applied changes** card attached to Mico's reply, preserving exact `+`/`-` line counts per message in local SQLite.
