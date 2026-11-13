# MCP Code

<!-- impeccable:product-schema 1 -->

## Platform

Windows desktop application (Tauri 2, React/WebView2)

## Users

People who manage local code projects through a Windows desktop application and allow an MCP client to inspect projects, propose file changes and request known tasks.

## Product Purpose

MCP Code provides a local control surface for the MCP server. The desktop user adds projects, grants permissions, reviews proposed changes and tasks, and controls the local MCP and optional Secure Tunnel processes.

## Operating Context

The React/TypeScript interface runs in Tauri 2 and talks to a private Python sidecar. The MCP server binds to loopback and requires a local Bearer token. Project state, permissions, approvals and task records remain in the existing Python service and SQLite store.

## Capabilities and Constraints

- Simple mode has Home, Projects, Activity and Settings. Advanced mode exposes Explorer, Changes, Tasks and Connections as well.
- Project edits, deletes and build tasks require explicit permissions and local approval. Rollback checks for conflicts.
- The optional tunnel reports process state; a running process is not proof of remote connectivity.
- Appearance and interface mode are saved locally. The clover Mico avatar is an existing product asset.
- The separate `website/` project is outside the desktop redesign.

## Product Principles

- Make the next local action clear without hiding security state.
- Keep project permissions and approval decisions visible at the point of use.
- Use real backend data; never invent project, task or connection status.
