# Unreleased changelog notes

Every pull request with a user-visible change adds **one short Markdown file** here, named after the branch or change (for example, `changelog.d/fix-tunnel-startup.md`). Keeping each change in its own file avoids merge conflicts on `CHANGELOG.md`.

Use only the sections that apply (`### Added`, `### Changed`, `### Fixed`) and write short, user-facing English:

```md
### Fixed

- Clean up leftover `tunnel-client.exe` processes before starting Secure Tunnel.
```

- Internal or CI-only changes with no user-visible impact do not need a file here; add the `skip-release-notes` label to the PR instead.
- During a release, all fragment files are moved into `CHANGELOG.md` and deleted in the same release PR. See [Releasing MCP Code](../docs/RELEASING.md).
