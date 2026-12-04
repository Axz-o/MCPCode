---
title: "Review and approve file changes"
description: "Understand project permissions, inspect a proposed diff, and decide what MCP Code writes to disk."
order: 3
updatedAt: "2026-12-04"
readingTime: "3 min"
badge: "Workflow"
---

MCP Code keeps proposed edits in a review queue. A file change reaches disk only after you accept it locally. This applies to staged edits from ChatGPT and API Mode.

## Set project permissions

Open **Settings → Approvals** and select the project. Permissions are scoped per project:

- **Read files** controls whether Mico can inspect files.
- **Edit & propose files** allows Mico to stage new or changed files for review.
- **Delete files** allows deletion proposals; review them before accepting.
- **Run fixed build/test tasks** controls access to the app's configured tasks. MCP Code asks for confirmation before running a task.

Keep permissions limited to what you need. A connected project is not automatically permission to write its files.

![MCP Code project permissions in Settings](/screenshots/approvals-permissions-closeup.png)
*Settings → Approvals for a sample project. The queue is empty in this example; the image shows project permission controls.*

## Review a proposed change

When a request produces edits, open **Review changes** in the Chat view:

1. Expand a file row to inspect the diff, including added and removed lines.
2. Use **Accept** or **Reject** on a file to decide individually.
3. If several files are pending, use **Accept all** or **Reject all** only after reviewing the set.

Accepted files are applied locally. Rejected proposals are not written. If you are unsure, reject the proposal and ask Mico for a smaller change.

## See what was applied

After acceptance, MCP Code shows an **Applied changes** summary with the files and line counts associated with the reply. Check the project on disk or in version control before building or sharing it.
