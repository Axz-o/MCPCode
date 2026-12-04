---
title: "MCP Code v0.2.0: Gemini API Mode, Docked Diff Review, and Markdown Chat"
summary: "Released v0.2.0 for Windows 11 with Google Gemini in API Mode, a docked Review changes panel with single-file Accept/Reject, Markdown formatting in Mico replies, and What's New updates."
date: "2026-11-22"
version: "0.2.0"
tag: "Release"
---

**MCP Code v0.2.0** is now live on [GitHub Releases](https://github.com/Axz-o/MCPCode/releases/tag/v0.2.0) for Windows 11 x64 (`.exe` NSIS setup and `.msi` installer).

This is a release note for an earlier version. For current setup, see the [MCP Code v0.3.0 guide](/guides/connect-chatgpt/).

## Highlights in v0.2.0

### Google Gemini in API Mode
- Added **Google (Gemini)** alongside OpenAI, Anthropic, and xAI in **Settings → Connections**.
- At release, included `gemini-3.5-flash-lite` (default), `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.1-flash-lite`, and `gemini-3.6-flash`, with a `503` retry and clear `503` / `429` / timeout errors. Model availability can change; choose from the options currently shown in the app.
- Workspace tools (`list_files`, `read_file`, `search_files`, `propose_file`, `propose_delete`) let API-mode models inspect code and stage approval-gated diffs just like MCP mode.

### Docked Review changes & single-file controls
- Pending diffs now dock directly above the message composer so you can review edits without scrolling away from the latest reply.
- Accept (`✓`) or Reject (`×`) individual files right from each row header, expand any file for its inline unified diff, or use **Accept all** / **Reject all**.

### Markdown chat, tooltips & What's New
- Mico replies now render Markdown headings (`#`–`####`), **bold**, *italic*, inline `` `code` ``, fenced code blocks with language labels, lists, blockquotes, and external links.
- Edge-aware hover tooltips synchronize dynamic labels and render keyboard shortcut badges (`Alt+←`, `Esc`, `Enter`).
- Post-update **What's New** dialog and one-click in-app updater download/launch keep existing installations up to date.
- The product website now lives inside `website/` in `Axz-o/MCPCode` and publishes to `https://axz-o.github.io/MCPCode/`.
