# MCP Code Website

Product website, setup guides, release news, changelog, and private `/admin/` download statistics for [MCP Code](https://github.com/Axz-o/MCPCode).

Built with Next.js (`output: "export"`), Tailwind CSS, Motion, and Supabase Auth/RLS, deployed to GitHub Pages from `website/out`.

## Local development

```bash
cd website
npm ci
npm run dev
```

Open `http://localhost:3000`.

## Static build & tests

```bash
cd website
npm ci
npm run lint
node --test tests/admin-stats.test.mjs
npm run build
```

When deploying under a GitHub Pages subpath:

```bash
NEXT_PUBLIC_BASE_PATH=/MCPCode NEXT_PUBLIC_SITE_URL=https://axz-o.github.io/MCPCode npm run build
```

## Release repo configuration

Release downloads and links are configured in a single place: `src/lib/site.ts`.
`useGitHubRelease.ts` restricts direct installer downloads strictly to:

- `Axz-o/MCPCode` (`https://github.com/Axz-o/MCPCode/releases/download/...`)
- `ax-labs/MCPCode` (`https://github.com/ax-labs/MCPCode/releases/download/...`)

Set `NEXT_PUBLIC_GITHUB_REPO` (optional) when building in CI to prefer the active repository slug (`${{ github.repository }}`).

## Adding guides, news or changelog entries

- **Guides**: add a `.md` file in `content/guides/`
- **News**: add a `.md` file in `content/news/`
- **Changelog**: add an entry at the top of `src/lib/changelog.ts`

The site is a static export, so content is published by a commit to `main` followed by the Pages deploy.

## Admin console sections

After sign-in, `/admin/` has four sections (kept in the `?section=` query parameter):

- **Przegląd**: key numbers, a "needs attention" list, and what visitors currently see
- **Pobrania**: daily download statistics from Supabase snapshots
- **Wydania**: live releases from the public GitHub API, with changelog/news coverage per version
- **Treści**: news, guides and changelog as built into the site, with edit-on-GitHub links and a form that opens a prefilled news draft on GitHub

The console never writes to the repository and uses no GitHub token; drafts are not visible in it.

## CI

`.github/workflows/website-ci.yml` runs lint, typecheck, tests and a static build on pull requests and pushes that touch `website/`. The tests import TypeScript sources directly, so they need Node 22.18 or newer (the workflows use Node 24).

Screenshots used by guides live in `public/screenshots/`.

---

## Private `/admin/` panel & Supabase setup

The `/admin/` route displays daily GitHub Releases download counters (`.exe`, `.msi`, per version, and daily increments) protected by **Supabase Auth (Email + Password + TOTP 2FA / AAL2)** and **PostgreSQL Row Level Security**.

### 1. Existing Supabase project

During and after migrating the site into `Axz-o/MCPCode` (and transferring to `ax-labs/MCPCode`), the site connects to the **same Supabase project** with existing data, RLS policies, owner account, password login, and TOTP 2FA:

1. Keep **Allow new users to sign up** disabled and **MFA → TOTP** enabled.
2. In **Authentication → URL Configuration**:
   - First add the new exact `/admin/` URL to **Redirect URLs** (e.g. `https://axz-o.github.io/MCPCode/admin/` and later `https://ax-labs.github.io/MCPCode/admin/`).
   - Verify password + TOTP sign-in works on the new URL.
   - Only then update **Site URL** to the verified production URL.
3. For fresh environments, run [`supabase/migrations/0001_admin_stats.sql`](supabase/migrations/0001_admin_stats.sql), invite the owner email in **Authentication → Users**, and run [`supabase/seed_owner.sql`](supabase/seed_owner.sql).

### 2. Required GitHub Actions secrets

Configure these secrets in **`Settings → Secrets and variables → Actions`** on the repository before relying on the Pages deploy or collector workflows:

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL (build-time public config)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase **publishable** (`anon`) key (frontend only)
- `SUPABASE_URL` — Supabase project URL (used by the GitHub Actions collector)
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase **service_role** secret key (used exclusively by `.github/workflows/collect-release-stats.yml`, never exposed to the frontend)

After confirming the new collector works cleanly in `MCPCode`, disable the duplicate scheduled workflow in `Axz-o/MCPCode-site` so only one daily schedule (`06:00 UTC`) writes snapshots.

## License

[MIT](LICENSE)
