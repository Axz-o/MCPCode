# Contributing to MCP Code

Thank you for helping improve **MCP Code**! This repository contains the Windows desktop shell (`ui/`), Python MCP sidecar (`mcp_code/`), and product website (`website/`).

## Before You Open a Pull Request

1. Fork or create a short-lived branch from `main` (for example, `fix/tunnel-startup` or `feat/website-guides`).
2. Keep each PR focused on a single cohesive change with a clear, user-facing PR title (this repo uses **Squash and merge** with the PR title as the commit summary — see [`docs/RELEASING.md`](docs/RELEASING.md)).
3. For user-visible changes, add one short fragment in [`changelog.d/`](changelog.d/README.md) (for example, `changelog.d/my-change.md`). Internal or CI-only PRs can use the `skip-release-notes` label instead.
4. Never commit `.env*` files, API keys, personal emails, Bearer tokens, or SQLite state databases.

## Running Checks Locally

Run the checks that match your changes before pushing:

```powershell
# Python backend & sidecar tests
.\.venv\Scripts\python.exe -m pytest -q

# Desktop UI typecheck & tests
npm --prefix ui run check
npm --prefix ui run test:appearance
npm --prefix ui run test:backend-response

# Rust Tauri shell (when modifying ui/src-tauri)
cargo check --manifest-path ui\src-tauri\Cargo.toml

# Product website (when modifying website/)
npm --prefix website run lint
npm --prefix website test
npm --prefix website run build
```

## Reporting Bugs & Requesting Features

- Use the GitHub issue templates in [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/config.yml).
- **Do not report security vulnerabilities in public issues.** Follow [`SECURITY.md`](SECURITY.md) instead.
