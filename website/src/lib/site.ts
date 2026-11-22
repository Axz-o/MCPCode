export const ALLOWED_RELEASE_REPOS = ["Axz-o/MCPCode", "ax-labs/MCPCode"] as const;

export type AllowedReleaseRepo = (typeof ALLOWED_RELEASE_REPOS)[number];

const configuredReleaseRepo = (process.env.NEXT_PUBLIC_GITHUB_REPO || "").trim();

export const RELEASE_REPO: AllowedReleaseRepo =
  ALLOWED_RELEASE_REPOS.includes(configuredReleaseRepo as AllowedReleaseRepo)
    ? (configuredReleaseRepo as AllowedReleaseRepo)
    : "Axz-o/MCPCode";

export const ALLOWED_INSTALLER_PREFIXES = ALLOWED_RELEASE_REPOS.map(
  (repo) => `https://github.com/${repo}/releases/download/`
);

export function isAllowedInstallerUrl(url: unknown): url is string {
  return (
    typeof url === "string" &&
    ALLOWED_INSTALLER_PREFIXES.some((prefix) => url.startsWith(prefix))
  );
}

const resolvedSiteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://axz-o.github.io/MCPCode-site"
).replace(/\/+$/, "");

export const SITE_CONFIG = {
  name: "MCP Code",
  version: "0.1.3-alpha",
  stage: "alpha",
  releaseTag: "v0.1.3-alpha",
  tagline: "Local-first AI workspace with approval-gated edits.",
  description:
    "Connect ChatGPT and MCP clients to your local projects. Review every proposed file change in Approvals before it touches disk.",
  repoSlug: RELEASE_REPO,
  repoUrl: `https://github.com/${RELEASE_REPO}`,
  releasesUrl: `https://github.com/${RELEASE_REPO}/releases`,
  siteUrl: resolvedSiteUrl,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  guidesAppUrl: `${resolvedSiteUrl}/guides/`,
} as const;

export function withBasePath(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_CONFIG.basePath}${normalized}`;
}

export function absoluteUrl(path: string): string {
  const base = SITE_CONFIG.siteUrl.replace(/\/+$/, "");
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}
