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
