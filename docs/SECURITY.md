# Security & Local Data

## Approval-Gated Execution

- **Read-only by default**: newly added projects allow `read` only. `edit`, `delete`, and `build` permissions must be enabled explicitly per project.
- **No silent disk writes**: MCP edit calls stage diffs in **Approvals**. Changes apply to disk only after you inspect and approve them locally.
- **Task confirmation**: build and test tasks show the exact command before execution and enforce a 180-second timeout.

## Local Storage

- **Application state**: SQLite database (`state.db`) and local bearer token (`mcp-token.txt`) are stored outside the repository under `%LOCALAPPDATA%\MCP Code\`.
- **Per-message change records**: approved file edits and line deltas (`+` / `-`) are stored locally in SQLite and linked to the originating Mico message.

## Credentials & Network

- **Loopback only**: Local MCP binds strictly to `127.0.0.1` (default port `8765`) and requires the local Bearer token on `/mcp`.
- **Secret storage**: OpenAI/Anthropic API keys and the **Tunnel Runtime API Key** are stored via Windows secure credential storage, never in plaintext repository files.
- **External links**: the desktop shell restricts external URL opening to HTTPS links on trusted domains (`chatgpt.com`, `github.com`, `axz-o.github.io`, `ax-labs.github.io`, `platform.openai.com`, `developers.openai.com`).
