# MCP Code 0.1.0 — Windows alpha candidate

This is a local release candidate for developer review. It has **not** been published. The older `0.2.0-dev` desktop version was a development preview; there is no configured Tauri updater or earlier installer in this branch. The first distributable uses `0.1.0` while retaining the existing application identifier and local data paths. The Python MCP service reports its independent `1.0.0` version.

## What works

- Home, Code, Projects, Activity and Settings form one primary navigation. Existing file explorer, change approvals, fixed tasks and connection diagnostics remain reachable through Code, Projects and Settings.
- Code shows the selected project, observed local MCP state, tunnel process state, pending approvals in loaded records, task state and real project/change/task events. It opens ChatGPT in the default browser through a Tauri permission scoped to `https://chatgpt.com/`. It does not provide a native model chat or read ChatGPT conversations.
- Home uses SQLite aggregates for project count, completed tasks, currently approved changes and recorded events on seven local days. The recent event list remains limited to 40 rows and task/change lists to 100 rows; the aggregate counts are not limited by these display windows.
- File changes still require local approval and tasks remain restricted to the existing catalog and approval workflow. `/mcp` continues to require the local Bearer header. Unsupported OAuth discovery paths return 404.

## Install and connect

Build with `powershell -NoProfile -ExecutionPolicy Bypass -File .\build_liquid.ps1` from the repository root after installing the documented Python and npm dependencies. The resulting NSIS installer and MSI are under `ui/src-tauri/target/release/bundle/`. Install the NSIS package, open MCP Code, add a trusted folder, start local MCP from Home or Code, and check Connection settings. For ChatGPT Web, follow the [Secure MCP Tunnel instructions](../README.md#connect-to-chatgpt-web). A running local server or tunnel process is not proof of a remote ChatGPT connection.

The installers are unsigned. Windows may display a SmartScreen warning. Verify the SHA-256 checksum against the locally prepared checksum file and confirm the publisher/source before running; do not disable security software globally.

## Verification performed

- `npm run lint`: passed with five existing React effect warnings.
- `npm run check`: passed.
- `npm run test:appearance`: five passed.
- `npm run test:backend-response`: one passed.
- `npm run build`: passed; JavaScript chunk size warning remains.
- `.\.venv\Scripts\python.exe -m pytest -q`: 13 passed, one skipped.
- `.\.venv\Scripts\python.exe tests\smoke_liquid_sidecar.py`: passed, including UTF-8 IPC, OAuth discovery 404 and unauthenticated MCP 401.
- `npm run lint:anti-slop -- --max-diagnostics=100`: **failed with 25 existing diagnostics** (same count as before alpha work). They include semantic element suggestions and deliberate runtime checks at storage/dialog boundaries. None was suppressed.
- Tauri WebView2 visual check: Home, Code, Projects, Activity and Settings in dark theme; Home/Code/Activity/project hover in light theme; Code and expanded Activity at the 980×680 window minimum. Screenshots are in `docs/`.
- NSIS installed to an isolated test directory and launched with the bundled sidecar. It read the existing project data. Starting MCP returned `/healthz` 200, `/.well-known/oauth-protected-resource/mcp` 404 and `/mcp` without Bearer 401; stopping MCP closed the local listener.
- After the final Activity label change, the NSIS package was rebuilt, installed again, launched and checked. The installed Activity shows historical `Proposed` and `Requested` labels. The same start/stop and HTTP response checks passed on the final package.

## Local artifacts and SHA-256

| Artifact | Path | SHA-256 |
| --- | --- | --- |
| NSIS setup (tested) | `ui/src-tauri/target/release/bundle/nsis/MCP Code_0.1.0_x64-setup.exe` | `68CE311FB5BCD2AFBEFB493186CB8282937D99B48847138C215975079EFFEB69` |
| MSI (built, not installed) | `ui/src-tauri/target/release/bundle/msi/MCP Code_0.1.0_x64_en-US.msi` | `8D5D2CD47D8D461AE8D3AE1A88348103013C9D11AC90CAEE2CEAE7D48936B6B2` |

The hashes are also in [SHA256SUMS-0.1.0.txt](SHA256SUMS-0.1.0.txt). The NSIS test installation was uninstalled after verification. The MSI was built successfully but its install flow remains untested.

## Desktop screenshots

- Installed candidate: [Home with Mico](alpha-installed-home.png), [Code](alpha-installed-code.png), [Projects](alpha-installed-projects.png), [Activity expanded with corrected history labels](alpha-installed-activity-final.png), [Settings](alpha-installed-settings.png).
- Theme and size checks: [Code in light theme](alpha-code-light.png), [Code at the minimum window size](alpha-code-small-dark.png), [animated project picker](alpha-installed-project-picker.png), [Home before alpha changes](alpha-home-before.png). The [UI quality review](UI_QUALITY_REVIEW.md) contains project hover and Activity screenshots in both themes.

## Remaining release gates

- A real ChatGPT Web + Secure Tunnel connection and the full add/propose/approve/reject/task workflow in the installed application were not exercised in this session. Automated backend tests cover representative security behavior, but do not replace the manual flow.
- The fresh-install onboarding is a short project prompt, not the full guided connection wizard described in the product brief.
- Mico was visible in the installed Home screen; its full blink, gaze and click reactions were not reverified in the packaged build during this release pass.
- The backend does not record individual read-only tool calls or AI conversation messages. Code labels the data as project activity. There is no native AI provider adapter, account, cloud sync, or auto updater.
- Anti-slop remains nonzero at 25 findings. Its I/O guard findings need a case-by-case review; they must not be removed by weakening validation.
- The Python backend version and Tauri package version are intentionally separate. The app identifier remains the earlier development identifier to preserve local Tauri settings; this should be reviewed before public branding.

**Decision: NOT READY for public publication.** The local installer candidate passed package launch and MCP response checks and is available for developer review. Do not upload artifacts, create a public release, push tags or change repository visibility without approval.
