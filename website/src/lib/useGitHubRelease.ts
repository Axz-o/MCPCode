"use client";

import { useEffect, useState } from "react";
import {
  ALLOWED_RELEASE_REPOS,
  RELEASE_REPO,
  SITE_CONFIG,
  isAllowedInstallerUrl,
  type AllowedReleaseRepo,
} from "./site";
import {
  parseReleases,
  pickLinuxRelease,
  pickWindowsRelease,
  type ReleaseEntry,
} from "./githubReleases";

export { formatBytes } from "./githubReleases";

export interface LinuxReleaseInfo {
  tag: string;
  releaseUrl: string;
  isPrerelease: boolean;
  debUrl: string | null;
  debSizeBytes: number | null;
  appImageUrl: string | null;
  appImageSizeBytes: number | null;
}

export interface ReleaseInfo {
  /** Windows installer URL, or the releases page when none was confirmed. */
  downloadUrl: string;
  releaseUrl: string;
  tag: string | null;
  filename: string | null;
  sizeBytes: number | null;
  publishedAt: string | null;
  stars: number | null;
  isDirectAsset: boolean;
  accessRestricted: boolean;
  /** GitHub refused the request because of the anonymous API rate limit. */
  rateLimited: boolean;
  checked: boolean;
  /** Newest release that ships a Linux package, confirmed by the API. */
  linux: LinuxReleaseInfo | null;
  /** Published releases, newest first. Empty when the API was unreachable. */
  releases: ReleaseEntry[];
}

const CACHE_KEY = "mcpcode_gh_release_v5";
const CACHE_TTL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

const FALLBACK: ReleaseInfo = {
  downloadUrl: SITE_CONFIG.releasesUrl,
  releaseUrl: SITE_CONFIG.releasesUrl,
  tag: null,
  filename: null,
  sizeBytes: null,
  publishedAt: null,
  stars: null,
  isDirectAsset: false,
  accessRestricted: false,
  rateLimited: false,
  checked: false,
  linux: null,
  releases: [],
};

let activeRequest: Promise<ReleaseInfo> | null = null;
let lastResult: { at: number; data: ReleaseInfo } | null = null;

async function fetchJson(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function isRateLimited(response: Response): boolean {
  return (
    response.status === 429 ||
    (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")
  );
}

async function fetchRepoRelease(
  repo: AllowedReleaseRepo
): Promise<{ info: ReleaseInfo | null; restricted: boolean; rateLimited: boolean }> {
  const api = `https://api.github.com/repos/${repo}`;
  const [releaseResponse, repoResponse] = await Promise.all([
    fetchJson(`${api}/releases?per_page=30`),
    fetchJson(api),
  ]);

  if (!releaseResponse.ok && !repoResponse.ok) {
    return {
      info: null,
      restricted: releaseResponse.status === 404 && repoResponse.status === 404,
      rateLimited: isRateLimited(releaseResponse) || isRateLimited(repoResponse),
    };
  }

  const releases = releaseResponse.ok
    ? parseReleases(await releaseResponse.json(), isAllowedInstallerUrl)
    : [];
  const windows = pickWindowsRelease(releases);
  const linux = pickLinuxRelease(releases);
  const repoJson = repoResponse.ok
    ? ((await repoResponse.json()) as { stargazers_count?: number })
    : null;
  const fallbackRepoUrl = `https://github.com/${repo}/releases`;

  return {
    restricted: false,
    rateLimited: !releaseResponse.ok && isRateLimited(releaseResponse),
    info: {
      downloadUrl: windows?.asset.url ?? fallbackRepoUrl,
      releaseUrl: windows?.release.url ?? fallbackRepoUrl,
      tag: windows?.release.tag ?? null,
      filename: windows?.asset.name ?? null,
      sizeBytes: windows?.asset.sizeBytes ?? null,
      publishedAt: windows?.release.publishedAt ?? null,
      stars: typeof repoJson?.stargazers_count === "number" ? repoJson.stargazers_count : null,
      isDirectAsset: Boolean(windows),
      accessRestricted: false,
      rateLimited: !releaseResponse.ok && isRateLimited(releaseResponse),
      checked: true,
      linux: linux
        ? {
            tag: linux.release.tag,
            releaseUrl: linux.release.url,
            isPrerelease: linux.release.channel === "prerelease",
            debUrl: linux.deb?.url ?? null,
            debSizeBytes: linux.deb?.sizeBytes ?? null,
            appImageUrl: linux.appImage?.url ?? null,
            appImageSizeBytes: linux.appImage?.sizeBytes ?? null,
          }
        : null,
      releases,
    },
  };
}

/** Cached data is re-validated: every download URL must still pass the allow-list. */
function readCache(): { at: number; data: ReleaseInfo } | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "null") as
      | { at: number; data: ReleaseInfo }
      | null;
    if (!cached?.data?.isDirectAsset) return null;
    if (Date.now() - cached.at >= CACHE_TTL_MS) return null;
    if (!isAllowedInstallerUrl(cached.data.downloadUrl)) return null;

    const linux = cached.data.linux;
    const safeLinux =
      linux &&
      (linux.debUrl === null || isAllowedInstallerUrl(linux.debUrl)) &&
      (linux.appImageUrl === null || isAllowedInstallerUrl(linux.appImageUrl))
        ? linux
        : null;
    const releases = Array.isArray(cached.data.releases)
      ? cached.data.releases.map((release) => ({
          ...release,
          assets: (release.assets ?? []).filter((asset) => isAllowedInstallerUrl(asset.url)),
        }))
      : [];

    return { at: cached.at, data: { ...FALLBACK, ...cached.data, linux: safeLinux, releases } };
  } catch {
    return null; /* Storage is optional. */
  }
}

async function loadRelease(): Promise<ReleaseInfo> {
  if (lastResult && Date.now() - lastResult.at < CACHE_TTL_MS) return lastResult.data;
  if (activeRequest) return activeRequest;
  activeRequest = (async () => {
    const cached = readCache();
    if (cached) {
      lastResult = cached;
      return cached.data;
    }

    const candidateRepos: AllowedReleaseRepo[] = [
      RELEASE_REPO,
      ...ALLOWED_RELEASE_REPOS.filter((repo) => repo !== RELEASE_REPO),
    ];

    let next: ReleaseInfo = { ...FALLBACK, checked: true };
    let restricted = false;
    let rateLimited = false;

    for (const repo of candidateRepos) {
      try {
        const result = await fetchRepoRelease(repo);
        rateLimited = rateLimited || result.rateLimited;
        if (result.info) {
          next = result.info;
          if (result.info.isDirectAsset) break;
        } else if (result.restricted) {
          restricted = true;
        }
      } catch {
        /* Network error or timeout: try the next repository or keep the fallback. */
      }
    }

    if (!next.isDirectAsset) {
      next = { ...next, accessRestricted: restricted && !rateLimited, rateLimited };
    }

    if (next.isDirectAsset) {
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: next }));
      } catch {
        /* Storage is optional. */
      }
    }
    lastResult = { at: Date.now(), data: next };
    return next;
  })();
  try {
    return await activeRequest;
  } finally {
    activeRequest = null;
  }
}

export function useGitHubRelease(): ReleaseInfo {
  const [info, setInfo] = useState<ReleaseInfo>(FALLBACK);
  useEffect(() => {
    let cancelled = false;
    void loadRelease().then((result) => {
      if (!cancelled) setInfo(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return info;
}
