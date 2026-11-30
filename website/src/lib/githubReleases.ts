/**
 * Pure parsing and selection logic for GitHub Releases data.
 * No imports on purpose: the website, the admin console and the node tests
 * all share this file.
 */

export type AssetKind =
  | "windows-exe"
  | "windows-msi"
  | "linux-deb"
  | "linux-appimage"
  | "checksum"
  | "signature"
  | "updater"
  | "other";

export interface ReleaseAsset {
  name: string;
  url: string;
  sizeBytes: number | null;
  downloads: number | null;
  kind: AssetKind;
}

export type ReleaseChannel = "stable" | "prerelease";

export interface ReleaseEntry {
  tag: string;
  name: string;
  url: string;
  channel: ReleaseChannel;
  publishedAt: string | null;
  assets: ReleaseAsset[];
}

export interface WindowsPick {
  release: ReleaseEntry;
  asset: ReleaseAsset;
}

export interface LinuxPick {
  release: ReleaseEntry;
  deb: ReleaseAsset | null;
  appImage: ReleaseAsset | null;
}

const INSTALLER_KINDS: ReadonlySet<AssetKind> = new Set([
  "windows-exe",
  "windows-msi",
  "linux-deb",
  "linux-appimage",
]);

export function classifyAsset(name: string): AssetKind {
  const lower = name.toLowerCase();
  if (lower.endsWith(".sig")) return "signature";
  if (lower === "latest.json") return "updater";
  if (/sha\d*sums?(\.txt)?$/.test(lower) || lower.endsWith(".sha256")) return "checksum";
  if (lower.endsWith(".exe")) return "windows-exe";
  if (lower.endsWith(".msi")) return "windows-msi";
  if (lower.endsWith(".deb")) return "linux-deb";
  if (lower.endsWith(".appimage")) return "linux-appimage";
  return "other";
}

export function isInstallerAsset(asset: ReleaseAsset): boolean {
  return INSTALLER_KINDS.has(asset.kind);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function timestamp(value: string | null): number {
  return value ? Date.parse(value) || 0 : 0;
}

/**
 * Turns the raw `/releases` API response into a safe, sorted list.
 * Drafts are dropped, and so is any asset whose URL fails `isAllowedUrl`.
 */
export function parseReleases(
  value: unknown,
  isAllowedUrl: (url: unknown) => boolean
): ReleaseEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: ReleaseEntry[] = [];

  for (const item of value) {
    if (!isRecord(item)) continue;
    if (item.draft === true) continue;
    if (typeof item.tag_name !== "string" || typeof item.html_url !== "string") continue;

    const assets: ReleaseAsset[] = [];
    for (const raw of Array.isArray(item.assets) ? item.assets : []) {
      if (!isRecord(raw) || typeof raw.name !== "string") continue;
      if (!isAllowedUrl(raw.browser_download_url)) continue;
      assets.push({
        name: raw.name,
        url: String(raw.browser_download_url),
        sizeBytes: typeof raw.size === "number" && raw.size > 0 ? raw.size : null,
        downloads: typeof raw.download_count === "number" ? raw.download_count : null,
        kind: classifyAsset(raw.name),
      });
    }

    entries.push({
      tag: item.tag_name,
      name: typeof item.name === "string" && item.name.trim() ? item.name : item.tag_name,
      url: item.html_url,
      channel: item.prerelease === true ? "prerelease" : "stable",
      publishedAt: typeof item.published_at === "string" ? item.published_at : null,
      assets,
    });
  }

  return entries.sort((a, b) => timestamp(b.publishedAt) - timestamp(a.publishedAt));
}

function windowsAsset(release: ReleaseEntry): ReleaseAsset | null {
  return (
    release.assets.find(
      (asset) => asset.kind === "windows-exe" && /(setup|installer)/i.test(asset.name)
    ) ??
    release.assets.find((asset) => asset.kind === "windows-exe") ??
    release.assets.find((asset) => asset.kind === "windows-msi") ??
    null
  );
}

/** Newest stable release with a Windows installer; a prerelease only if no stable one exists. */
export function pickWindowsRelease(releases: ReleaseEntry[]): WindowsPick | null {
  for (const channel of ["stable", "prerelease"] as const) {
    for (const release of releases) {
      if (release.channel !== channel) continue;
      const asset = windowsAsset(release);
      if (asset) return { release, asset };
    }
  }
  return null;
}

/** Newest release that ships a Linux package (.deb or AppImage), stable or prerelease. */
export function pickLinuxRelease(releases: ReleaseEntry[]): LinuxPick | null {
  for (const release of releases) {
    const deb = release.assets.find((asset) => asset.kind === "linux-deb") ?? null;
    const appImage = release.assets.find((asset) => asset.kind === "linux-appimage") ?? null;
    if (deb || appImage) return { release, deb, appImage };
  }
  return null;
}

export function totalDownloads(release: ReleaseEntry): number {
  return release.assets.reduce(
    (sum, asset) => sum + (isInstallerAsset(asset) ? (asset.downloads ?? 0) : 0),
    0
  );
}

export function formatBytes(bytes: number | null | undefined): string | null {
  return bytes && bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : null;
}

/** "v0.3.0" -> "0.3.0". Leaves anything else untouched. */
export function versionFromTag(tag: string): string {
  return tag.replace(/^v(?=\d)/i, "");
}
