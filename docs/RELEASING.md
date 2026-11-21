# Releasing MCP Code

This guide describes the release workflow for **MCP Code**, tailored for a single-maintainer Windows desktop + Python sidecar project.

## 1. Prepare the release PR

1. Create a release branch from `main` (for example, `release/0.2.0`).
2. Bump the version string in:
   - `pyproject.toml`
   - `mcp_code/__init__.py`
   - `ui/package.json`
   - `ui/src-tauri/tauri.conf.json`
   - `ui/src-tauri/Cargo.toml`
   - `ui/src/aurora/AuroraApp.tsx` (default fallback version)
   - `README.md` (release badge)
3. Move every fragment from `changelog.d/*.md` into a new `## [<tag>] - YYYY-MM-DD` section right below `## [Unreleased]` in [`CHANGELOG.md`](../CHANGELOG.md):
   - Keep only sections that have entries (`### Added`, `### Changed`, `### Fixed`).
   - Add explicit PR or commit links (`[#12](https://github.com/Axz-o/MCPCode/pull/12)`).
   - Update the `[Unreleased]` and `[<tag>]` comparison links at the bottom of `CHANGELOG.md`.
   - Delete the consumed `changelog.d/*.md` files in the **same release PR** (keep `changelog.d/README.md`).
4. Run all checks before merging:
   ```powershell
   .\.venv\Scripts\python.exe -m pytest -q
   npm --prefix ui run check
   npm --prefix ui run test:appearance
   cargo check --manifest-path ui\src-tauri\Cargo.toml
   ```
5. Open the release PR, verify CI passes, and merge to `main`.

## 2. Build Windows installers and tag

On an up-to-date `main` checkout:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1
git tag -a v0.2.0 -m "MCP Code v0.2.0"
git push origin v0.2.0
```

This produces both Windows x64 bundles:
- `ui\src-tauri\target\release\bundle\nsis\MCP Code_<version>_x64-setup.exe`
- `ui\src-tauri\target\release\bundle\msi\MCP Code_<version>_x64_en-US.msi`

## 3. Publish the GitHub Release

1. Open **Releases → Draft a new release** on `Axz-o/MCPCode` and pick the new tag (e.g. `v0.2.0`).
2. Set **Previous tag** to the last published tag (e.g. `v0.1.3-alpha`) and click **Generate release notes**.
   - GitHub groups merged PRs automatically using [`.github/release.yml`](../.github/release.yml) and labels (`enhancement`, `bug`, `documentation`, `skip-release-notes`).
3. Structure the release description using this layout:

```markdown
## Highlights

- Short bullet points for the biggest user-facing changes.

## What's Changed

<!-- Output from "Generate release notes" goes here -->

## Installers

- **`.exe` (`MCP Code_<version>_x64-setup.exe`)** — recommended for most users (fast per-user NSIS installer).
- **`.msi` (`MCP Code_<version>_x64_en-US.msi`)** — standard Windows Installer package for managed or system-wide installs.

**Full Changelog**: https://github.com/Axz-o/MCPCode/compare/<previous-tag>...<new-tag>
```

4. Upload both `.exe` and `.msi` installers, mark **Set as the latest release**, and publish.
