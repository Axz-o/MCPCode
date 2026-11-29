export interface ReleaseSnapshotRow {
  snapshot_date: string;
  release_tag: string;
  asset_name: string;
  asset_ext: string;
  download_count: number;
  fetched_at: string;
}

export type DailyRangeFilter = "7d" | "30d" | "all";

export interface VersionAssetStat {
  name: string;
  ext: string;
  downloads: number;
  delta: number | null;
}

export interface VersionStats {
  tag: string;
  total: number;
  delta: number | null;
  exe: number;
  msi: number;
  other: number;
  sharePct: number;
  assets: VersionAssetStat[];
}

export interface AssetTypeStat {
  ext: string;
  label: string;
  downloads: number;
  delta: number | null;
  sharePct: number;
}

export interface DailyStatPoint {
  date: string;
  total: number;
  exe: number;
  msi: number;
  other: number;
  delta: number | null;
}

export interface ReleaseStatsSummary {
  latestDate: string | null;
  lastFetchedAt: string | null;
  isStale: boolean;
  totalDownloads: number;
  latestDelta: number | null;
  trackedReleasesCount: number;
  trackedAssetsCount: number;
  exeDownloads: number;
  msiDownloads: number;
  otherDownloads: number;
  byVersion: VersionStats[];
  byAssetType: AssetTypeStat[];
  dailySeries: DailyStatPoint[];
}

const STALE_THRESHOLD_MS = 26 * 60 * 60 * 1000;

export function parseRangeParam(raw: string | null | undefined): DailyRangeFilter {
  if (raw === "7d" || raw === "30d" || raw === "all") return raw;
  return "30d";
}

export function filterDailySeries(
  series: DailyStatPoint[],
  range: DailyRangeFilter
): DailyStatPoint[] {
  if (range === "7d") return series.slice(-7);
  if (range === "30d") return series.slice(-30);
  return series;
}

function normalizeExt(rawExt: string | null | undefined, assetName: string): string {
  const trimmed = (rawExt ?? "").trim().toLowerCase();
  if (trimmed) return trimmed.startsWith(".") ? trimmed : `.${trimmed}`;
  const dot = assetName.lastIndexOf(".");
  return dot >= 0 ? assetName.slice(dot).toLowerCase() : "other";
}

function extLabel(ext: string): string {
  switch (ext) {
    case ".exe":
      return "Instalator Windows (.exe)";
    case ".msi":
      return "Pakiet Windows (.msi)";
    case ".deb":
      return "Pakiet Debian/ChromeOS (.deb)";
    case ".appimage":
      return "Linux AppImage";
    default:
      return `Plik (${ext})`;
  }
}

export function computeReleaseSummary(
  rows: ReleaseSnapshotRow[],
  options?: { now?: Date }
): ReleaseStatsSummary {
  if (!rows.length) {
    return {
      latestDate: null,
      lastFetchedAt: null,
      isStale: false,
      totalDownloads: 0,
      latestDelta: null,
      trackedReleasesCount: 0,
      trackedAssetsCount: 0,
      exeDownloads: 0,
      msiDownloads: 0,
      otherDownloads: 0,
      byVersion: [],
      byAssetType: [],
      dailySeries: [],
    };
  }

  const byDate = new Map<string, ReleaseSnapshotRow[]>();
  for (const row of rows) {
    const list = byDate.get(row.snapshot_date) ?? [];
    list.push(row);
    byDate.set(row.snapshot_date, list);
  }

  const sortedDates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
  const latestDate = sortedDates[sortedDates.length - 1] ?? null;

  let prevTotal: number | null = null;
  const dailySeries: DailyStatPoint[] = sortedDates.map((date) => {
    const dayRows = byDate.get(date) ?? [];
    let total = 0;
    let exe = 0;
    let msi = 0;
    let other = 0;
    for (const r of dayRows) {
      const count = Math.max(0, Number(r.download_count || 0));
      const ext = normalizeExt(r.asset_ext, r.asset_name);
      total += count;
      if (ext === ".exe") exe += count;
      else if (ext === ".msi") msi += count;
      else other += count;
    }
    const delta = prevTotal === null ? null : total - prevTotal;
    prevTotal = total;
    return { date, total, exe, msi, other, delta };
  });

  const latestRows = latestDate ? (byDate.get(latestDate) ?? []) : [];
  const prevDate = sortedDates.length >= 2 ? sortedDates[sortedDates.length - 2] : null;
  const prevRows = prevDate ? (byDate.get(prevDate) ?? []) : [];

  const prevVersionTotals = new Map<string, number>();
  const prevAssetTotals = new Map<string, number>();
  const prevTypeTotals = new Map<string, number>();
  for (const r of prevRows) {
    const count = Math.max(0, Number(r.download_count || 0));
    const ext = normalizeExt(r.asset_ext, r.asset_name);
    prevVersionTotals.set(r.release_tag, (prevVersionTotals.get(r.release_tag) ?? 0) + count);
    prevAssetTotals.set(`${r.release_tag}\0${r.asset_name}`, count);
    prevTypeTotals.set(ext, (prevTypeTotals.get(ext) ?? 0) + count);
  }

  let totalDownloads = 0;
  let exeDownloads = 0;
  let msiDownloads = 0;
  let otherDownloads = 0;
  let lastFetchedAt: string | null = null;

  const versionMap = new Map<string, VersionStats>();
  const typeMap = new Map<string, number>();

  for (const r of latestRows) {
    const count = Math.max(0, Number(r.download_count || 0));
    const ext = normalizeExt(r.asset_ext, r.asset_name);
    totalDownloads += count;
    if (ext === ".exe") exeDownloads += count;
    else if (ext === ".msi") msiDownloads += count;
    else otherDownloads += count;

    typeMap.set(ext, (typeMap.get(ext) ?? 0) + count);

    if (!lastFetchedAt || r.fetched_at > lastFetchedAt) {
      lastFetchedAt = r.fetched_at;
    }

    const existing = versionMap.get(r.release_tag) ?? {
      tag: r.release_tag,
      total: 0,
      delta: null,
      exe: 0,
      msi: 0,
      other: 0,
      sharePct: 0,
      assets: [],
    };
    existing.total += count;
    if (ext === ".exe") existing.exe += count;
    else if (ext === ".msi") existing.msi += count;
    else existing.other += count;
    const prevAssetCount = prevDate ? (prevAssetTotals.get(`${r.release_tag}\0${r.asset_name}`) ?? 0) : null;
    existing.assets.push({
      name: r.asset_name,
      ext,
      downloads: count,
      delta: prevAssetCount === null ? null : count - prevAssetCount,
    });
    versionMap.set(r.release_tag, existing);
  }

  const byVersion = [...versionMap.values()]
    .map((ver) => {
      const prevVerTotal = prevDate ? (prevVersionTotals.get(ver.tag) ?? 0) : null;
      return {
        ...ver,
        delta: prevVerTotal === null ? null : ver.total - prevVerTotal,
        sharePct: totalDownloads > 0 ? Math.round((ver.total / totalDownloads) * 1000) / 10 : 0,
        assets: [...ver.assets].sort((a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name)),
      };
    })
    .sort((a, b) => b.total - a.total || b.tag.localeCompare(a.tag));

  const byAssetType: AssetTypeStat[] = [...typeMap.entries()]
    .map(([ext, downloads]) => {
      const prevTypeTotal = prevDate ? (prevTypeTotals.get(ext) ?? 0) : null;
      return {
        ext,
        label: extLabel(ext),
        downloads,
        delta: prevTypeTotal === null ? null : downloads - prevTypeTotal,
        sharePct: totalDownloads > 0 ? Math.round((downloads / totalDownloads) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.downloads - a.downloads || a.ext.localeCompare(b.ext));

  const nowMs = (options?.now ?? new Date()).getTime();
  const fetchedMs = lastFetchedAt ? Date.parse(lastFetchedAt) : NaN;
  const isStale = Number.isFinite(fetchedMs) ? nowMs - fetchedMs > STALE_THRESHOLD_MS : false;

  const latestDelta = dailySeries.length > 0 ? (dailySeries[dailySeries.length - 1]?.delta ?? null) : null;

  return {
    latestDate,
    lastFetchedAt,
    isStale,
    totalDownloads,
    latestDelta,
    trackedReleasesCount: byVersion.length,
    trackedAssetsCount: latestRows.length,
    exeDownloads,
    msiDownloads,
    otherDownloads,
    byVersion,
    byAssetType,
    dailySeries,
  };
}
