---
title: "Inside the v0.2.0 Chat Workflow: Docked Diffs and Direct API Tools"
summary: "A closer look at how docked per-file approvals, Markdown responses, and workspace tools bring parity between ChatGPT MCP and direct API Mode."
date: "2026-11-22"
version: "0.2.0"
tag: "Feature"
---

Earlier builds treated **MCP mode** and **API Mode** differently: ChatGPT over MCP could propose file changes into **Approvals**, while direct API keys answered in plain text. **v0.2.0** unifies both transports around one approval-gated workflow.

## 1. Same safety boundary across MCP and API

Whether you pair **ChatGPT Web** or connect **Google Gemini / OpenAI / Anthropic / xAI**:

1. Newly added projects start **read-only**.
2. File edits and deletions are staged in SQLite via `command_id` instead of writing directly to disk.
3. Both **MCP** and **API** proposals surface in the exact same **Review changes** dock above the composer.

## 2. Faster review without losing context

- **Docked above the composer**: pending files stay pinned right where you type, with a collapse toggle if you need full thread height.
- **Single-file ✓ / × buttons**: accept clean edits and reject unwanted files individually in one click.
- **Readable Markdown & wrapped code**: long HTML/code responses wrap cleanly inside Mico bubbles without triggering horizontal scrollbars across the chat pane.

Try the updated interactive workspace directly in the [home page preview](/), or check the [API Mode guide](/guides/api-mode-providers/) and [Reviewing Diffs guide](/guides/reviewing-and-approving-diffs/).
