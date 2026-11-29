---
title: "Using OpenAI, Anthropic, xAI, and Google Gemini in API Mode"
description: "Configure direct API keys in Settings → Connections, switch between models on the fly, and let Mico propose workspace edits through approval-gated tools."
order: 2
updatedAt: "2026-11-22"
readingTime: "5 min"
badge: "API Mode"
---

Alongside **MCP mode** (paired with ChatGPT Web), **MCP Code v0.3.0** lets you chat directly through **API Mode** using your own API keys for **OpenAI**, **Anthropic (Claude)**, **xAI (Grok)**, and **Google (Gemini)**.

## 1. Add an API key

1. Open **Settings → Connections** (or click **Set up API key** on the composer bar).
2. Switch to **Advanced** (or open the **AI Providers** section).
3. Select a provider tab — **OpenAI**, **Anthropic (Claude)**, **xAI (Grok)**, or **Google (Gemini)**.
4. Paste your API key and click **Save & Verify**.

Keys are stored in Windows secure credential storage (`DPAPI`) rather than plaintext project files.

## 2. Choose your provider & model

In the Chat top bar, switch the transport pill from **MCP** to **API**, then pick your active provider and model:

- **Google (Gemini)**: `Gemini 3.5 Flash-Lite` (`gemini-3.5-flash-lite`, default), `Gemini 4 Hydrogen`, `Gemini 3.8 Flash`, `Gemini 3.1 Flash-Lite`, and `Gemini 3.6 Flash`.
- **OpenAI / Anthropic / xAI**: choose from configured models and reasoning effort levels where supported.

Your selected model persists across restarts, and you can switch models anytime while keeping the same saved provider key.

## 3. Workspace edits & error handling in API Mode

- When a project has **edit** or **delete** permissions enabled in **Settings → Approvals**, API Mode exposes workspace tools (`list_files`, `read_file`, `search_files`, `propose_file`, `propose_delete`) scoped strictly to that repository.
- Every proposed write or deletion lands in the docked **Review changes** panel above the composer — nothing touches disk until you accept it.
- Transient `HTTP 503` responses on Gemini automatically retry once; `429` rate limits, `503` unavailability, and connection timeouts surface clear inline alerts above the composer without erasing your draft.
