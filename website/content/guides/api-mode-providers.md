---
title: "Use your own AI provider in API Mode"
description: "Add an API key for OpenAI, Anthropic, xAI, or Google Gemini and choose a model available to your account."
order: 2
updatedAt: "2026-12-04"
readingTime: "3 min"
badge: "API Mode"
---

**API Mode** sends requests directly to a provider using your own API key. It is separate from connecting ChatGPT through the MCP Code Gateway. Provider access, model names, and pricing are controlled by each provider and can change; use the choices shown in the app and your provider's current documentation.

## Add a provider key

1. Open **Settings → Connections** and switch to **Advanced**.
2. Open the **AI Providers** section and choose **OpenAI**, **Anthropic**, **xAI**, or **Google (Gemini)**.
3. Paste a key created in that provider's account and choose **Save & Verify**.
4. In Chat, switch the transport to **API**, then choose the provider and a model available to your key.

Never paste an API key into a chat prompt, issue, screenshot, or project file. MCP Code stores provider credentials in Windows-protected local credential storage; they are not added to the project repository.

## Ask for a change

API Mode can propose workspace edits when the selected project's permissions allow them. New projects start read-only. Enable edit permission only for a project you intend to change, then review each proposed diff in **Review changes**. Accepting a proposal is the step that writes it to disk.

## Common provider errors

- **401 / invalid key**: check the key and account with the provider, then save and verify it again.
- **429 / rate limit**: the provider account has reached a request or quota limit. Check its billing and usage page.
- **503 / unavailable**: the provider may be temporarily unavailable. Retry later or choose another model shown in the app.
- **Model unavailable**: select a model enabled for your account. Model availability can vary by region, plan, and provider changes.

For project permissions, see [Reviewing and approving changes](/guides/reviewing-and-approving-diffs/).
