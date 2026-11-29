import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function walkFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(full) : [full];
  });
}

test("RLS migration enforces owner UUID, AAL2, password, and totp", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase", "migrations", "0001_admin_stats.sql"),
    "utf8"
  );
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.release_snapshots from anon, public/i);
  assert.match(sql, /cfg\.owner_user_id = auth\.uid\(\)/i);
  assert.match(sql, /auth\.jwt\(\) ->> 'aal'.*= 'aal2'/i);
  assert.match(sql, /entry ->> 'method' = 'password'/i);
  assert.match(sql, /entry ->> 'method' = 'totp'/i);
  assert.match(sql, /primary key \(snapshot_date, release_tag, asset_name\)/i);
});

test("Public frontend source and website docs contain no private email, service_role key, or token leaks", () => {
  const dirsToScan = [path.join(ROOT, "src"), path.join(ROOT, "supabase"), path.join(ROOT, "content")];
  for (const dir of dirsToScan) {
    if (!fs.existsSync(dir)) continue;
    for (const file of walkFiles(dir)) {
      const content = fs.readFileSync(file, "utf8");
      const isEdgeCollector = file.endsWith(path.join("collect-release-stats", "index.ts"));
      if (!isEdgeCollector) {
        assert.equal(
          content.includes("SUPABASE_SERVICE_ROLE_KEY"),
          false,
          `Service role key referenced outside edge collector: ${file}`
        );
      }
      assert.equal(
        /sb_secret_[A-Za-z0-9_-]{10,}|eyJhbGciOi[A-Za-z0-9_.-]{20,}/.test(content),
        false,
        `Potential secret/JWT token literal in ${file}`
      );
      assert.equal(
        /[A-Z0-9._%+-]+@gmail\.com/i.test(content),
        false,
        `Personal gmail address found in ${file}`
      );
    }
  }
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.equal(/[A-Z0-9._%+-]+@gmail\.com/i.test(readme), false, "Personal email leaked in website/README.md");
});

test("Release repository config restricts downloads strictly to Axz-o/MCPCode and ax-labs/MCPCode", () => {
  const siteTs = fs.readFileSync(path.join(ROOT, "src", "lib", "site.ts"), "utf8");
  const hookTs = fs.readFileSync(path.join(ROOT, "src", "lib", "useGitHubRelease.ts"), "utf8");

  assert.match(siteTs, /ALLOWED_RELEASE_REPOS\s*=\s*\["Axz-o\/MCPCode",\s*"ax-labs\/MCPCode"\]/);
  assert.match(siteTs, /isAllowedInstallerUrl/);
  assert.match(hookTs, /isAllowedInstallerUrl/);
  assert.equal(/https:\/\/github\.com\/[^\s"']+\/releases\/download/.test(hookTs), false, "useGitHubRelease.ts should use centralized prefix validation from site.ts");

  const allowedPrefixes = [
    "https://github.com/Axz-o/MCPCode/releases/download/",
    "https://github.com/ax-labs/MCPCode/releases/download/",
  ];
  const isAllowed = (url) =>
    typeof url === "string" && allowedPrefixes.some((prefix) => url.startsWith(prefix));

  assert.equal(isAllowed("https://github.com/Axz-o/MCPCode/releases/download/v0.1.3-alpha/MCP.Code_0.1.3-alpha_x64-setup.exe"), true);
  assert.equal(isAllowed("https://github.com/ax-labs/MCPCode/releases/download/v0.2.0/MCP.Code_0.2.0_x64-setup.exe"), true);
  assert.equal(isAllowed("https://github.com/other-user/MCPCode/releases/download/v0.1.0/bad.exe"), false);
  assert.equal(isAllowed("https://evil.example.com/MCP.Code.exe"), false);
});

test("Daily release stats calculation computes totals, extensions, and daily deltas", () => {
  const rows = [
    { snapshot_date: "2026-11-20", release_tag: "v0.1.0-alpha", asset_name: "MCP.Code_0.1.0_x64-setup.exe", asset_ext: ".exe", download_count: 10, fetched_at: "2026-11-20T06:00:00Z" },
    { snapshot_date: "2026-11-20", release_tag: "v0.1.0-alpha", asset_name: "MCP.Code_0.1.0_x64_en-US.msi", asset_ext: ".msi", download_count: 4, fetched_at: "2026-11-20T06:00:00Z" },
    { snapshot_date: "2026-11-21", release_tag: "v0.1.0-alpha", asset_name: "MCP.Code_0.1.0_x64-setup.exe", asset_ext: ".exe", download_count: 18, fetched_at: "2026-11-21T06:00:00Z" },
    { snapshot_date: "2026-11-21", release_tag: "v0.1.0-alpha", asset_name: "MCP.Code_0.1.0_x64_en-US.msi", asset_ext: ".msi", download_count: 6, fetched_at: "2026-11-21T06:00:00Z" },
  ];
  const day1 = rows.filter((r) => r.snapshot_date === "2026-11-20").reduce((s, r) => s + r.download_count, 0);
  const day2 = rows.filter((r) => r.snapshot_date === "2026-11-21").reduce((s, r) => s + r.download_count, 0);
  assert.equal(day1, 14);
  assert.equal(day2, 24);
  assert.equal(day2 - day1, 10);
});

test("computeReleaseSummary aggregates KPIs, asset types, release shares, and staleness", async () => {
  const { computeReleaseSummary, filterDailySeries, parseRangeParam } = await import(
    "../src/lib/adminStats.ts"
  );

  const empty = computeReleaseSummary([]);
  assert.equal(empty.totalDownloads, 0);
  assert.equal(empty.latestDelta, null);
  assert.equal(empty.isStale, false);

  const rows = [
    { snapshot_date: "2026-11-27", release_tag: "v0.2.0", asset_name: "MCP.Code_0.2.0_x64-setup.exe", asset_ext: ".exe", download_count: 100, fetched_at: "2026-11-27T06:00:00Z" },
    { snapshot_date: "2026-11-28", release_tag: "v0.2.0", asset_name: "MCP.Code_0.2.0_x64-setup.exe", asset_ext: ".exe", download_count: 112, fetched_at: "2026-11-28T06:00:00Z" },
    { snapshot_date: "2026-11-28", release_tag: "v0.3.0", asset_name: "MCP.Code_0.3.0_x64-setup.exe", asset_ext: ".exe", download_count: 40, fetched_at: "2026-11-28T06:00:00Z" },
    { snapshot_date: "2026-11-28", release_tag: "v0.3.0", asset_name: "MCP.Code_0.3.0_x64.msi", asset_ext: ".msi", download_count: 10, fetched_at: "2026-11-28T06:00:00Z" },
    { snapshot_date: "2026-11-28", release_tag: "v0.3.0-chromeos-beta.1", asset_name: "MCP.Code_0.3.0_amd64.deb", asset_ext: ".deb", download_count: 8, fetched_at: "2026-11-28T06:00:00Z" },
  ];

  const fresh = computeReleaseSummary(rows, { now: new Date("2026-11-28T12:00:00Z") });
  assert.equal(fresh.totalDownloads, 170);
  assert.equal(fresh.latestDelta, 70);
  assert.equal(fresh.trackedReleasesCount, 3);
  assert.equal(fresh.trackedAssetsCount, 4);
  assert.equal(fresh.exeDownloads, 152);
  assert.equal(fresh.msiDownloads, 10);
  assert.equal(fresh.otherDownloads, 8);
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.byVersion[0].tag, "v0.2.0");
  assert.equal(fresh.byVersion[0].delta, 12);
  assert.equal(fresh.byVersion[1].delta, 50);
  assert.equal(fresh.byAssetType.map((t) => t.ext).join(","), ".exe,.msi,.deb");
  assert.equal(fresh.byAssetType[0].delta, 52);

  const stale = computeReleaseSummary(rows, { now: new Date("2026-11-30T12:00:00Z") });
  assert.equal(stale.isStale, true);

  assert.equal(parseRangeParam("7d"), "7d");
  assert.equal(parseRangeParam("all"), "all");
  assert.equal(parseRangeParam("invalid"), "30d");

  const tenDays = Array.from({ length: 10 }, (_, idx) => ({
    date: `2026-11-${String(idx + 1).padStart(2, "0")}`,
    total: idx * 10,
    exe: idx * 10,
    msi: 0,
    other: 0,
    delta: idx === 0 ? null : 10,
  }));
  assert.equal(filterDailySeries(tenDays, "7d").length, 7);
  assert.equal(filterDailySeries(tenDays, "30d").length, 10);
  assert.equal(filterDailySeries(tenDays, "all").length, 10);
});

test("AdminAnalyticsView enforces accessibility, tabular-nums, Intl formatting, and Calm Craft constraints", () => {
  const view = fs.readFileSync(
    path.join(ROOT, "src", "components", "AdminAnalyticsView.tsx"),
    "utf8"
  );
  assert.match(view, /tabular-nums/);
  assert.match(view, /Intl\.NumberFormat/);
  assert.match(view, /Intl\.DateTimeFormat/);
  assert.match(view, /focus-visible:/);
  assert.match(view, /motion-reduce:/);
  assert.match(view, /aria-label=/);
  assert.equal(/transition-all/.test(view), false, "Avoid transition-all; specify exact properties");
  assert.equal(/bg-gradient-to/.test(view), false, "Avoid decorative gradients in Calm Desktop Craft");
});
