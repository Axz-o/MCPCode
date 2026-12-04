---
title: "Troubleshoot MCP Code connections"
description: "Fix common Gateway, ChatGPT authorization, pairing, API provider, and update issues."
order: 4
updatedAt: "2026-12-04"
readingTime: "4 min"
badge: "Troubleshooting"
---

These steps cover the current Quick Setup connection to ChatGPT, direct provider requests in API Mode, and app updates.

## ChatGPT connection is not completing

- Confirm the intended project is selected in **Settings → Connections**.
- Check that the connection status in MCP Code is not **Not connected** or **Connection failed**.
- Make sure you used the Server URL shown in the app, selected OAuth in ChatGPT, and completed the authorization flow.
- If ChatGPT does not show **Add custom MCP server**, check your ChatGPT plan and workspace permissions in [OpenAI's current guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

## Pairing code is rejected

Pairing codes are one-time codes. Generate a fresh code in **Settings → Connections**, then enter it in the ChatGPT authorization screen for the MCP Code server you just added. Do not reuse or share an old code.

## Wrong project is connected

Disconnect in MCP Code, select the intended project, and connect again. Before sending a prompt, confirm the connected project shown by the app.

## ChatGPT responds, but a file is unchanged

That is expected when the project is read-only. To request a file edit, enable staged edits for the connection and the project's edit permission. Review the resulting diff in Chat and accept it locally; until then the file remains unchanged.

## API Mode errors

- **401 / invalid key**: verify the provider key in **Settings → Connections → Advanced → AI Providers**.
- **429 / rate limit**: check the provider account's usage and quota.
- **503 / unavailable**: retry later or select a different available model.
- **Model unavailable**: availability depends on the provider account; choose a model offered in the app.

## Check for an app update

Use the **?** menu and choose **Check for updates**. Download updates only from the official [MCP Code GitHub Releases](https://github.com/Axz-o/MCPCode/releases) page.

For setup from the beginning, see [Connect MCP Code to ChatGPT](/guides/connect-chatgpt/).
