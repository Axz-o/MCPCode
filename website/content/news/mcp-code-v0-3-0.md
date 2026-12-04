---
title: "MCP Code v0.3.0: Your Code, Your Control"
summary: "The official Windows 11 release connects local projects to ChatGPT with read-only access by default, staged edits, and mandatory local approval."
date: "2026-11-29"
version: "0.3.0"
---

**MCP Code v0.3.0** is available for Windows 11 x64 from [GitHub Releases](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0).

## Stop copying code into ChatGPT

MCP Code connects ChatGPT to the local project you choose. In Quick Setup, the app provides a Gateway URL and one-time code for ChatGPT's OAuth flow. The connection is for the selected project; it does not mean every folder on your computer is connected.

## Read-only by default

Quick Setup starts with staged edits turned off. When you intentionally enable **Allow staged edits**, proposed file changes enter the local review queue instead of writing directly to disk.

## Review before anything changes

Review each proposed diff in MCP Code. You decide whether to accept or reject it locally; accepting is the action that applies the edit to disk.

## More reliable ChatGPT pairing

The v0.3.0 message queue prevents duplicate processing across multiple ChatGPT tabs, retries a failed forward, and can recover a recent pending message after the widget opens. Valid desktop connections also resume after restarts and temporary network interruptions while revoked access remains revoked.

## Get started

1. [Download MCP Code v0.3.0](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0).
2. Select a local project.
3. Follow the [Connect MCP Code to ChatGPT](/guides/connect-chatgpt/) guide.
4. Keep the project read-only or enable staged edits when you want to review a proposed change.

Your project. Connected to ChatGPT. Every change stays under your control.
