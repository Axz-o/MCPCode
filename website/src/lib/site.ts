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
  process.env.NEXT_PUBLIC_SITE_URL || "https://axz-o.github.io/MCPCode"
).replace(/\/+$/, "");

export const SITE_CONFIG = {
  name: "MCP Code",
  version: "0.3.0",
  stage: "",
  releaseTag: "v0.3.0",
  chromeOsBetaTag: "v0.3.0-chromeos-beta.1",
  chromeOsBullseyeTag: "v0.3.0-chromeos-bullseye.1",
  tagline: "Your local project. Connected to ChatGPT. Every edit stays under your control.",
  description:
    "Stop copying source code into ChatGPT. Connect a local project with MCP Code, inspect proposed changes, and approve every file edit before it touches disk.",
  repoSlug: RELEASE_REPO,
  repoUrl: `https://github.com/${RELEASE_REPO}`,
  releasesUrl: `https://github.com/${RELEASE_REPO}/releases`,
  siteUrl: resolvedSiteUrl,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  guidesAppUrl: `${resolvedSiteUrl}/guides/`,
  chromeOsReleaseUrl: `https://github.com/${RELEASE_REPO}/releases/tag/v0.3.0-chromeos-beta.1`,
  chromeOsDebUrl: `https://github.com/${RELEASE_REPO}/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.deb`,
  chromeOsAppImageUrl: `https://github.com/${RELEASE_REPO}/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.AppImage`,
  chromeOsBullseyeReleaseUrl: `https://github.com/${RELEASE_REPO}/releases/tag/v0.3.0-chromeos-bullseye.1`,
  chromeOsBullseyeDebUrl: `https://github.com/${RELEASE_REPO}/releases/download/v0.3.0-chromeos-bullseye.1/mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb`,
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
