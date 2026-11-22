# Website Migration & Production Cutover Guide

This guide covers moving the product website from `Axz-o/MCPCode-site` into `website/` in `Axz-o/MCPCode`, and later transferring `Axz-o/MCPCode` to the `ax-labs` GitHub organization (`ax-labs/MCPCode`).

Keep `https://axz-o.github.io/MCPCode-site/` live and untouched until every check on the new deployment succeeds.

---

## 1. Required GitHub Actions Secrets (`Axz-o/MCPCode`)

Before publishing from `Axz-o/MCPCode`, copy these **4 secrets** from `Axz-o/MCPCode-site` → **Settings → Secrets and variables → Actions** into `Axz-o/MCPCode` (connecting to the **same Supabase project** with existing RLS, owner account, and measurement history):

| Secret name | Scope | Used by |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Build-time public env | `.github/workflows/deploy-website.yml` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build-time public frontend key | `.github/workflows/deploy-website.yml` |
| `SUPABASE_URL` | Server-side collector env | `.github/workflows/collect-release-stats.yml` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side secret key (**never frontend**) | `.github/workflows/collect-release-stats.yml` |

*(Repository secrets remain attached when `Axz-o/MCPCode` is transferred to `ax-labs/MCPCode`; verify them in `ax-labs/MCPCode` settings right after transfer.)*

---

## 2. Production Cutover Sequence (`Axz-o/MCPCode`)

1. **Verify Secrets**: Ensure all 4 secrets above exist on `Axz-o/MCPCode`.
2. **Merge PR to `main`**: Merging triggers `.github/workflows/deploy-website.yml`, which configures GitHub Pages, builds `website/` with `NEXT_PUBLIC_BASE_PATH=/MCPCode` and `NEXT_PUBLIC_SITE_URL=https://axz-o.github.io/MCPCode`, and deploys `website/out`.
3. **Verify Public Site (`https://axz-o.github.io/MCPCode/`)**:
   - Home page, Aurora demo, images, and fonts load under `/MCPCode/` without 404 assets.
   - Guides (`/MCPCode/guides/`, `/MCPCode/guides/connect-chatgpt/`), News (`/MCPCode/news/`, all posts), and Changelog (`/MCPCode/changelog/`) load cleanly.
   - Direct Windows installer download button resolves to a real `https://github.com/Axz-o/MCPCode/releases/download/...` asset (`useGitHubRelease.ts` accepts both `Axz-o/MCPCode` and `ax-labs/MCPCode`).
4. **Supabase Auth Cutover for `/admin/` (exact order!)**:
   1. Open **Supabase → Authentication → URL Configuration → Redirect URLs**.
   2. **First**, add `https://axz-o.github.io/MCPCode/admin/` (and keep `https://axz-o.github.io/MCPCode-site/admin/` during verification).
   3. Open `https://axz-o.github.io/MCPCode/admin/` and confirm full sign-in (**Email + Password + TOTP 2FA / AAL2**) and snapshot table loading work cleanly.
   4. **Only after** login is verified on the new URL, update Supabase **Site URL** to `https://axz-o.github.io/MCPCode`.
5. **Collector Cutover (Single Cron Schedule)**:
   1. Run **Actions → Collect Daily Release Stats → Run workflow** in `Axz-o/MCPCode` and verify it succeeds.
   2. Disable (or remove) `.github/workflows/collect-release-stats.yml` in `Axz-o/MCPCode-site` so only **one** scheduled cron runs at `06:00 UTC`.
6. **Update Repository About Website & App Guide Links**:
   - Update `Axz-o/MCPCode` **About → Website** from `https://axz-o.github.io/MCPCode-site/` to `https://axz-o.github.io/MCPCode/`.
   - Optionally point in-app `GUIDES_URL` / `WEBSITE_CHANGELOG_URL` (`ui/src/aurora/AuroraPanels.tsx`, `WhatsNewModal.tsx`) to the new URL in a small follow-up PR once redirects are active.
7. **Publish Redirects in `Axz-o/MCPCode-site`**:
   - Replace the static output of `Axz-o/MCPCode-site` with lightweight HTML redirects preserving subpaths and URL hashes for:
     - `/` → `https://axz-o.github.io/MCPCode/`
     - `/guides/` → `https://axz-o.github.io/MCPCode/guides/`
     - `/guides/connect-chatgpt/` → `https://axz-o.github.io/MCPCode/guides/connect-chatgpt/`
     - `/news/` → `https://axz-o.github.io/MCPCode/news/`
     - `/news/guided-setup-and-onboarding/` → `https://axz-o.github.io/MCPCode/news/guided-setup-and-onboarding/`
     - `/news/mcp-code-v0-1-0-alpha/` → `https://axz-o.github.io/MCPCode/news/mcp-code-v0-1-0-alpha/`
     - `/news/mcp-code-v0-1-0-beta/` → `https://axz-o.github.io/MCPCode/news/mcp-code-v0-1-0-beta/`
     - `/changelog/` → `https://axz-o.github.io/MCPCode/changelog/`
     - `/admin/` → `https://axz-o.github.io/MCPCode/admin/`

---

## 3. Organization Transfer (`Axz-o/MCPCode` → `ax-labs/MCPCode`)

After transferring the repository into the **`ax-labs`** organization:

1. **Re-run Pages Deploy**: Trigger **Actions → Deploy Website to GitHub Pages → Run workflow** in `ax-labs/MCPCode`. `actions/configure-pages@v5` automatically sets `origin=https://ax-labs.github.io`, `base_path=/MCPCode`, and `NEXT_PUBLIC_GITHUB_REPO=ax-labs/MCPCode`.
2. **Verify Release Downloads & App Updater**: Both `website/src/lib/site.ts` (`ALLOWED_RELEASE_REPOS`) and the desktop updater (`mcp_code/ui_bridge.py`, `ui/src/aurora/AuroraApp.tsx`) already allow both `Axz-o/MCPCode` and `ax-labs/MCPCode`, and `ui/src-tauri/src/lib.rs` allows both `axz-o.github.io` and `ax-labs.github.io`.
3. **Supabase Auth Cutover for `ax-labs.github.io/MCPCode/admin/`**:
   1. Add `https://ax-labs.github.io/MCPCode/admin/` to **Supabase Auth → URL Configuration → Redirect URLs**.
   2. Verify password + TOTP sign-in on `https://ax-labs.github.io/MCPCode/admin/`.
   3. Switch Supabase **Site URL** to `https://ax-labs.github.io/MCPCode`.
   4. Remove stale `MCPCode-site` redirect URLs once no longer needed.
4. **Update Links & Old Redirects**:
   - Update `ax-labs/MCPCode` **About → Website** to `https://ax-labs.github.io/MCPCode/`.
   - Update the redirect target in `Axz-o/MCPCode-site` from `https://axz-o.github.io/MCPCode/` to `https://ax-labs.github.io/MCPCode/`.

---

## 4. Reference Redirect Template for `Axz-o/MCPCode-site`

Once the new Pages deployment is verified live, each legacy route (`index.html` in the corresponding folder in `MCPCode-site`) can serve:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Moved to MCP Code</title>
  <meta http-equiv="refresh" content="0; url=https://axz-o.github.io/MCPCode/TARGET_PATH" />
  <link rel="canonical" href="https://axz-o.github.io/MCPCode/TARGET_PATH" />
  <script>
    window.location.replace("https://axz-o.github.io/MCPCode/TARGET_PATH" + window.location.search + window.location.hash);
  </script>
</head>
<body>
  <p>This page has moved to <a href="https://axz-o.github.io/MCPCode/TARGET_PATH">https://axz-o.github.io/MCPCode/TARGET_PATH</a>.</p>
</body>
</html>
```
