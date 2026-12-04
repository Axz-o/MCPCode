---
title: "Connect MCP Code to ChatGPT"
description: "Connect one local project through the MCP Code Gateway, authorize ChatGPT, and keep file changes under local review."
order: 1
updatedAt: "2026-12-04"
readingTime: "4 min"
badge: "Setup Guide"
---

This guide covers the current **Quick Setup** flow in MCP Code. You choose a project, connect it through the MCP Code Gateway, then authorize the connection in ChatGPT. The project is **read-only by default**; staged edits are optional and still wait for your approval in MCP Code.

## Before you start

- Install and open MCP Code on Windows 11.
- Add the project folder you want to connect.
- Sign in to ChatGPT on the web. OpenAI currently lists full custom MCP support for Business and Enterprise/Edu workspaces; Pro connections are limited to read/fetch. Business workspace admins/owners create and publish connections; Enterprise/Edu admins can authorize selected members. Check [OpenAI's current availability guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) if the option is missing.

## 1. Connect a project in MCP Code

1. Open **Settings → Connections** and keep **Quick Setup** selected.
2. Choose the project folder. Use **Add folder…** if it is not listed.
3. Leave **Allow staged edits** off to start read-only. Turn it on only if you want Mico to propose file changes for local review.
4. Click **Connect to ChatGPT**. MCP Code shows the server URL and creates a one-time pairing code.

The connection is scoped to the project you selected. Do not share the pairing code; enter it only in the ChatGPT authorization flow you started.

## 2. Add MCP Code in ChatGPT

1. In ChatGPT on the web, open **Plugins** (the menu may be labeled **Apps**) and choose **Add custom MCP server**.
2. Enter a name, then paste the **Server URL** from MCP Code as the public HTTPS endpoint.
3. Set authentication to **OAuth** and create the connection. Review the server warning and discovered tools before continuing.
4. Complete OAuth. When prompted, enter the one-time pairing code shown in MCP Code.
5. Return to MCP Code and confirm the status reads **Connected**.

ChatGPT's interface and account availability can change. If the add-server option is unavailable, use OpenAI's current help page linked above rather than an older menu path.

## 3. Try a read-only task

Start with a small request, for example:

> Read the README and summarize how this project is organized. Do not change files.

Confirm that the reply appears in MCP Code and that the connection shows the project you selected.

## 4. Review a proposed edit

If you enabled staged edits, ask for one small change. Review the diff in **Review changes** in the chat, then accept or reject it locally. A proposed change is not written to disk until you accept it.

![MCP Code project permissions in Settings](/screenshots/approvals-permissions-closeup.png)
*Settings → Approvals for a sample project. This screen shows permission controls, not a pending diff.*

## If setup does not finish

- **ChatGPT does not offer “Add custom MCP server”**: check your plan and workspace permissions in OpenAI's help guide.
- **MCP Code stays “Not connected”**: check that the project is selected, your internet connection is available, and you completed OAuth and entered the current one-time code.
- **The code was rejected or expired**: generate a new pairing code in Settings → Connections and use that one.
- **The app says the wrong project is connected**: disconnect, select the intended project, and connect again before sending a request.
- **A file was not changed after a request**: open Review changes. If a staged edit is present, inspect and accept it; read-only mode does not write files.

For other connection issues, see [Troubleshooting MCP Code](/guides/troubleshooting-mcp-and-tunnel/).
