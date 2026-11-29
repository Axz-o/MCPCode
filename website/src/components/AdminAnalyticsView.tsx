"use client";

import React, { useId, useMemo, useState } from "react";
import {
  AlertCircle,
  Clock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Table2,
} from "lucide-react";
import { RELEASE_REPO, withBasePath } from "@/lib/site";
import {
  filterDailySeries,
  type DailyRangeFilter,
  type DailyStatPoint,
  type ReleaseStatsSummary,
} from "@/lib/adminStats";

type ChartMode = "delta" | "total";

const numberFormatter = new Intl.NumberFormat("pl-PL");
const percentFormatter = new Intl.NumberFormat("pl-PL", {
  maximumFractionDigits: 1,
});
const dateTimeFormatter = new Intl.DateTimeFormat("pl-PL", {
  dateStyle: "medium",
  timeStyle: "short",
});
const shortDateFormatter = new Intl.DateTimeFormat("pl-PL", {
  day: "2-digit",
  month: "short",
});

function formatIsoDateShort(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return shortDateFormatter.format(parsed);
}

function formatFetchedAt(isoTimestamp: string | null): string | null {
  if (!isoTimestamp) return null;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return dateTimeFormatter.format(parsed);
}

function formatSignedDelta(delta: number | null): string {
  if (delta === null) return "—";
  if (delta > 0) return `+${numberFormatter.format(delta)}`;
  if (delta < 0) return `−${numberFormatter.format(Math.abs(delta))}`;
  return "0";
}

function getExtBarColor(ext: string): { bar: string; dot: string } {
  switch (ext) {
    case ".exe":
      return { bar: "bg-emerald-400/85", dot: "bg-emerald-400" };
    case ".msi":
      return { bar: "bg-sky-400/85", dot: "bg-sky-400" };
    default:
      return { bar: "bg-zinc-300/75", dot: "bg-zinc-300" };
  }
}

const RANGE_OPTIONS: { value: DailyRangeFilter; label: string }[] = [
  { value: "7d", label: "7 dni" },
  { value: "30d", label: "30 dni" },
  { value: "all", label: "Wszystkie" },
];

export interface AdminAnalyticsViewProps {
  summary: ReleaseStatsSummary;
  loading: boolean;
  error: string | null;
  busy: boolean;
  range: DailyRangeFilter;
  onRangeChange: (next: DailyRangeFilter) => void;
  onRefresh: () => void;
  onSignOut: () => void;
}

export function AdminAnalyticsView({
  summary,
  loading,
  error,
  busy,
  range,
  onRangeChange,
  onRefresh,
  onSignOut,
}: AdminAnalyticsViewProps) {
  const chartHeadingId = useId();
  const tablePanelId = useId();
  const [chartMode, setChartMode] = useState<ChartMode>("delta");
  const [selectedDay, setSelectedDay] = useState<DailyStatPoint | null>(null);
  const [showTable, setShowTable] = useState(false);

  const visibleSeries = useMemo(
    () => filterDailySeries(summary.dailySeries, range),
    [summary.dailySeries, range]
  );

  const rangeStats = useMemo(() => {
    let deltaSum = 0;
    let deltaCount = 0;
    let peakDay: DailyStatPoint | null = null;
    let maxDelta = 0;
    let maxTotal = 0;

    for (const day of visibleSeries) {
      if (day.total > maxTotal) maxTotal = day.total;
      if (day.delta !== null) {
        const safeDelta = Math.max(0, day.delta);
        deltaSum += safeDelta;
        deltaCount += 1;
        if (safeDelta >= maxDelta) {
          maxDelta = safeDelta;
          peakDay = day;
        }
      }
    }

    const avgDelta = deltaCount > 0 ? Math.round(deltaSum / deltaCount) : 0;
    return {
      deltaSum,
      avgDelta,
      peakDay,
      maxDelta: Math.max(maxDelta, 1),
      maxTotal: Math.max(maxTotal, 1),
    };
  }, [visibleSeries]);

  const latestGrowthPct = useMemo(() => {
    const len = summary.dailySeries.length;
    if (len < 2 || summary.latestDelta === null) return null;
    const prevTotal = summary.dailySeries[len - 2]?.total ?? 0;
    if (prevTotal <= 0) return null;
    return Math.round((summary.latestDelta / prevTotal) * 1000) / 10;
  }, [summary.dailySeries, summary.latestDelta]);

  const maxVersionTotal = useMemo(
    () => Math.max(1, ...summary.byVersion.map((v) => v.total)),
    [summary.byVersion]
  );

  const maxAssetTypeTotal = useMemo(
    () => Math.max(1, ...summary.byAssetType.map((t) => t.downloads)),
    [summary.byAssetType]
  );

  const activeDay = useMemo(() => {
    if (selectedDay && visibleSeries.some((d) => d.date === selectedDay.date)) {
      return selectedDay;
    }
    return visibleSeries[visibleSeries.length - 1] ?? null;
  }, [selectedDay, visibleSeries]);

  const yMax = chartMode === "delta" ? rangeStats.maxDelta : rangeStats.maxTotal;
  const avgLinePct =
    chartMode === "delta" && rangeStats.avgDelta > 0
      ? Math.min(95, Math.max(5, Math.round((rangeStats.avgDelta / yMax) * 100)))
      : null;

  const formattedSyncTime = formatFetchedAt(summary.lastFetchedAt);
  const hasData = summary.latestDate !== null;
  const topVersion = summary.byVersion[0] ?? null;
  const labelStride = Math.max(1, Math.ceil(visibleSeries.length / 6));
  const firstDayLabel = visibleSeries[0] ? formatIsoDateShort(visibleSeries[0].date) : "";
  const midDayLabel =
    visibleSeries.length >= 3
      ? formatIsoDateShort(visibleSeries[Math.floor((visibleSeries.length - 1) / 2)].date)
      : "";
  const lastDayLabel =
    visibleSeries.length >= 2
      ? formatIsoDateShort(visibleSeries[visibleSeries.length - 1].date)
      : "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <img
            src={withBasePath("/app-icon.png")}
            alt="MCP Code"
            width={36}
            height={36}
            className="w-9 h-9 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-semibold text-[#f0f0f4] tracking-[-0.02em]">
                Statystyki pobrań
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/25 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                AAL2 · TOTP
              </span>
              {hasData && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-medium ${
                    summary.isStale
                      ? "bg-amber-500/10 border-amber-400/25 text-amber-300"
                      : "bg-white/[0.04] border-white/[0.08] text-[#b4b7c2]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      summary.isStale ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                    aria-hidden="true"
                  />
                  {summary.isStale ? "Dane nieaktualne (>26h)" : "Dane aktualne"}
                </span>
              )}
            </div>
            <p className="text-xs text-[#9496a0] mt-1">
              Źródło: GitHub Releases ({RELEASE_REPO})
              {formattedSyncTime ? ` · Ostatnia synchronizacja: ${formattedSyncTime}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            aria-label="Odśwież statystyki pobrań"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/[0.1] bg-[#111318] hover:bg-[#161920] text-xs font-medium text-[#f0f0f4] transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />
            Odśwież
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSignOut}
            aria-label="Wyloguj z panelu administratora"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/[0.1] bg-[#111318] hover:bg-[#161920] text-xs font-medium text-[#9496a0] hover:text-[#f0f0f4] transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Wyloguj
          </button>
        </div>
      </header>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg border border-red-400/30 bg-red-500/15 text-xs font-medium text-red-100 hover:bg-red-500/25 transition-[background-color,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300"
          >
            Spróbuj ponownie
          </button>
        </div>
      )}

      {/* Stale data warning */}
      {hasData && summary.isStale && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              Ostatni pomiar pochodzi sprzed ponad 26 godzin
              {formattedSyncTime ? ` (${formattedSyncTime})` : ""}. Kolektor dzienny mógł jeszcze nie zapisać nowego snapshotu.
            </span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 text-xs font-medium text-amber-100 hover:bg-amber-500/25 transition-[background-color,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-50"
          >
            Sprawdź teraz
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !hasData && (
        <div aria-label="Ładowanie statystyk" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-28 rounded-xl border border-white/[0.08] bg-[#111318] p-5 flex flex-col justify-between animate-pulse motion-reduce:animate-none"
              >
                <div className="h-3 w-28 rounded bg-white/[0.06]" />
                <div className="h-7 w-20 rounded bg-white/[0.08]" />
              </div>
            ))}
          </div>
          <div className="h-72 rounded-xl border border-white/[0.08] bg-[#111318] p-5 animate-pulse motion-reduce:animate-none" />
        </div>
      )}

      {/* Empty state */}
      {!loading && !hasData && !error && (
        <section className="rounded-xl border border-white/[0.08] bg-[#111318] p-8 text-center space-y-2">
          <h2 className="text-sm font-semibold text-[#f0f0f4]">
            Brak zapisanych snapshotów pobrań
          </h2>
          <p className="text-xs text-[#9496a0] max-w-md mx-auto">
            Tabela <code className="font-mono text-[#d1d5db]">release_snapshots</code> nie zawiera jeszcze pomiarów. Uruchom workflow zbierania statystyk lub odśwież widok później.
          </p>
        </section>
      )}

      {/* Main dashboard content */}
      {hasData && (
        <>
          {/* Compact KPI row */}
          <section aria-label="Podsumowanie pobrań" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#111318] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#9496a0]">
                  Łączne pobrania assetów
                </span>
                {rangeStats.deltaSum > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-400/20 text-[11px] font-medium text-emerald-300 tabular-nums">
                    +{numberFormatter.format(rangeStats.deltaSum)} w okresie
                  </span>
                )}
              </div>
              <div className="text-3xl font-semibold text-[#f0f0f4] mt-2 tabular-nums tracking-[-0.02em]">
                {numberFormatter.format(summary.totalDownloads)}
              </div>
              <div className="text-xs text-[#7d808c] mt-1 tabular-nums">
                .exe: {numberFormatter.format(summary.exeDownloads)} · .msi: {numberFormatter.format(summary.msiDownloads)}
                {summary.otherDownloads > 0 ? ` · inne: ${numberFormatter.format(summary.otherDownloads)}` : ""}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111318] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#9496a0]">
                  Zmiana ostatniego dnia
                </span>
                {latestGrowthPct !== null && (
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                      latestGrowthPct > 0
                        ? "bg-emerald-500/10 border-emerald-400/20 text-emerald-300"
                        : "bg-white/[0.04] border-white/[0.08] text-[#9496a0]"
                    }`}
                  >
                    {latestGrowthPct > 0 ? `+${percentFormatter.format(latestGrowthPct)}%` : `${percentFormatter.format(latestGrowthPct)}%`} d/d
                  </span>
                )}
              </div>
              <div
                className={`text-3xl font-semibold mt-2 tabular-nums tracking-[-0.02em] ${
                  summary.latestDelta !== null && summary.latestDelta > 0
                    ? "text-emerald-400"
                    : summary.latestDelta !== null && summary.latestDelta < 0
                      ? "text-red-300"
                      : "text-[#f0f0f4]"
                }`}
              >
                {formatSignedDelta(summary.latestDelta)}
              </div>
              <div className="text-xs text-[#7d808c] mt-1 tabular-nums">
                {summary.latestDelta === null
                  ? "Wymaga co najmniej 2 dni pomiarów"
                  : `Średnio w okresie: +${numberFormatter.format(rangeStats.avgDelta)} / dzień`}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111318] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#9496a0]">
                  Śledzone wydania i pliki
                </span>
                {topVersion && (
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-[#d1d5db] tabular-nums">
                    Top: {topVersion.tag}
                  </span>
                )}
              </div>
              <div className="text-3xl font-semibold text-[#f0f0f4] mt-2 tabular-nums tracking-[-0.02em]">
                {numberFormatter.format(summary.trackedReleasesCount)}{" "}
                <span className="text-base font-normal text-[#9496a0]">
                  / {numberFormatter.format(summary.trackedAssetsCount)} plików
                </span>
              </div>
              <div className="text-xs text-[#7d808c] mt-1 tabular-nums">
                {topVersion
                  ? `Lider ma ${percentFormatter.format(topVersion.sharePct)}% pobrań (${summary.latestDate})`
                  : `Aktywne w ostatnim pomiarze (${summary.latestDate})`}
              </div>
            </div>
          </section>

          {/* Daily bar chart */}
          <section
            aria-labelledby={chartHeadingId}
            className="rounded-xl border border-white/[0.08] bg-[#111318] p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 id={chartHeadingId} className="text-sm font-semibold text-[#f0f0f4]">
                  {chartMode === "delta"
                    ? "Dzienne przyrosty pobrań"
                    : "Skumulowana liczba pobrań w czasie"}
                </h2>
                <p className="text-xs text-[#7d808c] mt-0.5 tabular-nums">
                  {chartMode === "delta"
                    ? rangeStats.peakDay
                      ? `Średnio +${numberFormatter.format(rangeStats.avgDelta)}/dzień · Szczyt: +${numberFormatter.format(Math.max(0, rangeStats.peakDay.delta ?? 0))} (${formatIsoDateShort(rangeStats.peakDay.date)})`
                      : "Przyrost pobrań assetów między kolejnymi snapshotami (UTC)"
                    : "Podział warstwowy na instalatory .exe, pakiety .msi oraz pozostałe pliki"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Mode switcher */}
                <div
                  role="group"
                  aria-label="Tryb wykresu"
                  className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#0d0e12] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={chartMode === "delta"}
                    onClick={() => setChartMode("delta")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/70 ${
                      chartMode === "delta"
                        ? "bg-white/[0.12] text-[#f0f0f4]"
                        : "text-[#9496a0] hover:text-[#f0f0f4]"
                    }`}
                  >
                    Przyrost
                  </button>
                  <button
                    type="button"
                    aria-pressed={chartMode === "total"}
                    onClick={() => setChartMode("total")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/70 ${
                      chartMode === "total"
                        ? "bg-white/[0.12] text-[#f0f0f4]"
                        : "text-[#9496a0] hover:text-[#f0f0f4]"
                    }`}
                  >
                    Skumulowane
                  </button>
                </div>

                {/* Range switcher */}
                <div
                  role="group"
                  aria-label="Zakres dni wykresu"
                  className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#0d0e12] p-0.5"
                >
                  {RANGE_OPTIONS.map((opt) => {
                    const active = range === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onRangeChange(opt.value)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/70 ${
                          active
                            ? "bg-white/[0.12] text-[#f0f0f4]"
                            : "text-[#9496a0] hover:text-[#f0f0f4]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-expanded={showTable}
                  aria-controls={tablePanelId}
                  onClick={() => setShowTable((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-[#0d0e12] hover:bg-white/[0.04] text-xs font-medium text-[#b4b7c2] transition-[background-color,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                >
                  <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {showTable ? "Ukryj tabelę" : "Tabela danych"}
                </button>
              </div>
            </div>

            {/* Selected bar detail readout */}
            {activeDay && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0d0e12] px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2.5 tabular-nums">
                  <span className="font-mono text-[#d1d5db]">
                    {activeDay.date}
                  </span>
                  <span className="text-[#5a5c68]">·</span>
                  <span className="text-[#9496a0]">
                    Przyrost:{" "}
                    <strong className="text-emerald-400 font-semibold">
                      {activeDay.delta === null
                        ? "Pomiar początkowy"
                        : `${formatSignedDelta(activeDay.delta)} pobrań`}
                    </strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 tabular-nums text-[#9496a0]">
                  <span>
                    Łącznie:{" "}
                    <strong className="text-[#f0f0f4] font-semibold">
                      {numberFormatter.format(activeDay.total)}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    .exe: <strong className="text-[#d1d5db]">{numberFormatter.format(activeDay.exe)}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                    .msi: <strong className="text-[#d1d5db]">{numberFormatter.format(activeDay.msi)}</strong>
                  </span>
                  {activeDay.other > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-300" aria-hidden="true" />
                      inne: <strong className="text-[#d1d5db]">{numberFormatter.format(activeDay.other)}</strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Pure CSS bar chart with dedicated Y-axis gutter */}
            <div
              role="region"
              aria-label={`Wykres słupkowy pobrań dla ${visibleSeries.length} dni. Maksymalna wartość na osi: ${numberFormatter.format(yMax)}.`}
              className="w-full pt-3"
            >
              <div className="flex items-stretch gap-2.5">
                {/* Non-overlapping Y-axis gutter */}
                <div
                  aria-hidden="true"
                  className="w-9 shrink-0 h-52 flex flex-col justify-between text-right text-[10px] font-mono text-[#7d808c] tabular-nums pb-1"
                >
                  <span>{numberFormatter.format(yMax)}</span>
                  <span>{numberFormatter.format(Math.round(yMax * 0.5))}</span>
                  <span>0</span>
                </div>

                <div className="relative flex-1 min-w-0 h-52 flex items-end gap-1 sm:gap-2 border-b border-white/[0.08] pb-1">
                  {/* Horizontal reference lines */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-1"
                  >
                    {[1, 0.5, 0].map((ratio) => (
                      <div
                        key={ratio}
                        className="w-full border-t border-dashed border-white/[0.06]"
                      />
                    ))}
                  </div>

                  {/* Average reference line in delta mode */}
                  {avgLinePct !== null && (
                    <div
                      aria-hidden="true"
                      style={{ bottom: `${avgLinePct}%` }}
                      className="pointer-events-none absolute inset-x-0 border-t border-emerald-400/25 z-0"
                    />
                  )}

                  {visibleSeries.map((day) => {
                    const isSelected = activeDay?.date === day.date;
                    const increment = day.delta === null ? 0 : Math.max(0, day.delta);

                    if (chartMode === "total") {
                      const heightPct = Math.max(
                        day.total > 0 ? 6 : 2,
                        Math.round((day.total / yMax) * 100)
                      );
                      const exePct = day.total > 0 ? (day.exe / day.total) * 100 : 0;
                      const msiPct = day.total > 0 ? (day.msi / day.total) * 100 : 0;
                      const otherPct = day.total > 0 ? (day.other / day.total) * 100 : 0;

                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => setSelectedDay(day)}
                          onMouseEnter={() => setSelectedDay(day)}
                          onFocus={() => setSelectedDay(day)}
                          aria-label={`${day.date}: łącznie ${numberFormatter.format(day.total)} pobrań (.exe ${day.exe}, .msi ${day.msi}, inne ${day.other})`}
                          className="relative z-10 flex-1 min-w-0 h-full flex flex-col justify-end items-center group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 rounded-t"
                        >
                          {isSelected && (
                            <span
                              aria-hidden="true"
                              className="mb-1 text-[10px] font-mono font-semibold text-[#f0f0f4] tabular-nums leading-none"
                            >
                              {numberFormatter.format(day.total)}
                            </span>
                          )}
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full rounded-t-md overflow-hidden flex flex-col justify-end transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
                              isSelected
                                ? "opacity-100 ring-1 ring-white/30"
                                : "opacity-80 group-hover:opacity-100"
                            }`}
                          >
                            {otherPct > 0 && (
                              <div style={{ height: `${otherPct}%` }} className="w-full bg-zinc-300/80" />
                            )}
                            {msiPct > 0 && (
                              <div style={{ height: `${msiPct}%` }} className="w-full bg-sky-400/85" />
                            )}
                            {exePct > 0 && (
                              <div style={{ height: `${exePct}%` }} className="w-full bg-emerald-400/85" />
                            )}
                          </div>
                        </button>
                      );
                    }

                    const heightPct =
                      day.delta === null
                        ? 4
                        : increment === 0
                          ? 3
                          : Math.max(8, Math.round((increment / yMax) * 100));

                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        onMouseEnter={() => setSelectedDay(day)}
                        onFocus={() => setSelectedDay(day)}
                        aria-label={`${day.date}: ${
                          day.delta === null
                            ? "pomiar początkowy"
                            : `przyrost ${formatSignedDelta(day.delta)} pobrań`
                        }, łącznie ${numberFormatter.format(day.total)}`}
                        className="relative z-10 flex-1 min-w-0 h-full flex flex-col justify-end items-center group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 rounded-t"
                      >
                        {isSelected && day.delta !== null && (
                          <span
                            aria-hidden="true"
                            className="mb-1 text-[10px] font-mono font-semibold text-emerald-300 tabular-nums leading-none"
                          >
                            {formatSignedDelta(day.delta)}
                          </span>
                        )}
                        <div
                          className={`w-full rounded-t-md transition-[background-color,opacity] duration-150 ease-out motion-reduce:transition-none ${
                            day.delta === null
                              ? "bg-white/[0.14]"
                              : isSelected
                                ? "bg-emerald-400 border-t border-emerald-200/70"
                                : increment > 0
                                  ? "bg-emerald-500/75 group-hover:bg-emerald-400/90 border-t border-emerald-300/40"
                                  : "bg-white/[0.12] group-hover:bg-white/[0.2]"
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* X-axis labels */}
              {visibleSeries.length <= 12 ? (
                <div className="flex gap-1 sm:gap-2 pl-11.5 pt-2 text-[10px] font-mono text-[#7d808c] tabular-nums">
                  {visibleSeries.map((day, idx) => {
                    const showLabel =
                      idx === 0 ||
                      idx === visibleSeries.length - 1 ||
                      idx % labelStride === 0;
                    return (
                      <div key={day.date} className="flex-1 min-w-0 text-center truncate">
                        {showLabel ? formatIsoDateShort(day.date) : ""}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pl-11.5 pt-2 text-[10px] font-mono text-[#7d808c] tabular-nums">
                  <span>{firstDayLabel}</span>
                  <span>{midDayLabel}</span>
                  <span>{lastDayLabel}</span>
                </div>
              )}

              {/* Chart legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-[11px] text-[#7d808c]">
                {chartMode === "total" ? (
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400/85" aria-hidden="true" />
                      .exe
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-400/85" aria-hidden="true" />
                      .msi
                    </span>
                    {summary.otherDownloads > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-zinc-300/80" aria-hidden="true" />
                        Inne (.deb / pozostałe)
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/80" aria-hidden="true" />
                      Dzienny przyrost
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 border-t border-emerald-400/40" aria-hidden="true" />
                      Średnia ({numberFormatter.format(rangeStats.avgDelta)}/dzień)
                    </span>
                  </div>
                )}
                <span className="tabular-nums">
                  Dni w widoku: {numberFormatter.format(visibleSeries.length)}
                </span>
              </div>
            </div>

            {/* Optional accessible data table */}
            {showTable && (
              <div
                id={tablePanelId}
                className="overflow-x-auto border-t border-white/[0.08] pt-4"
              >
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="text-[#7d808c] border-b border-white/[0.06]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Data</th>
                      <th className="py-2 pr-4 font-medium">.exe</th>
                      <th className="py-2 pr-4 font-medium">.msi</th>
                      <th className="py-2 pr-4 font-medium">Inne</th>
                      <th className="py-2 pr-4 font-medium">Stan licznika</th>
                      <th className="py-2 text-right font-medium">Przyrost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {[...visibleSeries].reverse().map((day) => (
                      <tr key={day.date} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-4 font-mono text-[#d1d5db]">{day.date}</td>
                        <td className="py-2.5 pr-4 text-[#9496a0]">
                          {numberFormatter.format(day.exe)}
                        </td>
                        <td className="py-2.5 pr-4 text-[#9496a0]">
                          {numberFormatter.format(day.msi)}
                        </td>
                        <td className="py-2.5 pr-4 text-[#9496a0]">
                          {numberFormatter.format(day.other)}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-[#f0f0f4]">
                          {numberFormatter.format(day.total)}
                        </td>
                        <td className="py-2.5 text-right">
                          {day.delta === null ? (
                            <span className="text-[#7d808c]">Pomiar początkowy</span>
                          ) : (
                            <span
                              className={
                                day.delta > 0
                                  ? "text-emerald-400 font-medium"
                                  : day.delta < 0
                                    ? "text-red-300 font-medium"
                                    : "text-[#9496a0]"
                              }
                            >
                              {formatSignedDelta(day.delta)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Horizontal bars: Breakdown by version & asset type */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* By release */}
            <section
              aria-label="Podział według wydania"
              className="rounded-xl border border-white/[0.08] bg-[#111318] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#f0f0f4]">
                  Podział według wydania
                </h2>
                <span className="text-xs text-[#7d808c] tabular-nums">
                  {numberFormatter.format(summary.byVersion.length)}{" "}
                  {summary.byVersion.length === 1 ? "wydanie" : "wydania"}
                </span>
              </div>

              <div className="space-y-4">
                {summary.byVersion.map((ver) => {
                  const widthPct = Math.max(
                    ver.total > 0 ? 4 : 0,
                    Math.round((ver.total / maxVersionTotal) * 100)
                  );
                  const exeShare = ver.total > 0 ? (ver.exe / ver.total) * 100 : 0;
                  const msiShare = ver.total > 0 ? (ver.msi / ver.total) * 100 : 0;
                  const otherShare = ver.total > 0 ? (ver.other / ver.total) * 100 : 0;

                  return (
                    <div key={ver.tag} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-mono font-medium text-[#f0f0f4] truncate">
                          {ver.tag}
                        </span>
                        <span className="shrink-0 tabular-nums text-[#b4b7c2]">
                          <strong className="text-[#f0f0f4] font-semibold">
                            {numberFormatter.format(ver.total)}
                          </strong>{" "}
                          {ver.delta !== null && ver.delta !== 0 && (
                            <span className={ver.delta > 0 ? "text-emerald-400 font-medium" : "text-red-300 font-medium"}>
                              ({formatSignedDelta(ver.delta)} ost. dzień)
                            </span>
                          )}{" "}
                          <span className="text-[#7d808c]">
                            ({percentFormatter.format(ver.sharePct)}%)
                          </span>
                        </span>
                      </div>

                      <div
                        className="h-2.5 w-full rounded-lg bg-[#0d0e12] overflow-hidden"
                        role="progressbar"
                        aria-label={`${ver.tag}: ${numberFormatter.format(ver.total)} pobrań`}
                        aria-valuenow={ver.total}
                        aria-valuemin={0}
                        aria-valuemax={maxVersionTotal}
                      >
                        <div
                          className="h-full flex rounded-lg overflow-hidden"
                          style={{ width: `${widthPct}%` }}
                        >
                          {exeShare > 0 && (
                            <div style={{ width: `${exeShare}%` }} className="h-full bg-emerald-400/85" />
                          )}
                          {msiShare > 0 && (
                            <div style={{ width: `${msiShare}%` }} className="h-full bg-sky-400/85" />
                          )}
                          {otherShare > 0 && (
                            <div style={{ width: `${otherShare}%` }} className="h-full bg-zinc-300/75" />
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        {ver.assets.map((asset) => {
                          const colors = getExtBarColor(asset.ext);
                          return (
                            <div
                              key={asset.name}
                              className="flex items-center justify-between gap-2 rounded-lg bg-[#0d0e12] border border-white/[0.05] px-2.5 py-1.5 text-[11px] tabular-nums"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colors.dot}`} aria-hidden="true" />
                                <span className="font-mono text-[#b4b7c2] truncate">
                                  {asset.name}
                                </span>
                              </span>
                              <span className="shrink-0 font-medium text-[#f0f0f4]">
                                {numberFormatter.format(asset.downloads)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* By asset type */}
            <section
              aria-label="Podział według typu pliku"
              className="rounded-xl border border-white/[0.08] bg-[#111318] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#f0f0f4]">
                  Podział według typu pliku
                </h2>
                <span className="text-xs text-[#7d808c] tabular-nums">
                  {numberFormatter.format(summary.byAssetType.length)}{" "}
                  {summary.byAssetType.length === 1 ? "typ" : "typy"}
                </span>
              </div>

              <div className="space-y-4">
                {summary.byAssetType.map((item) => {
                  const widthPct = Math.max(
                    item.downloads > 0 ? 4 : 0,
                    Math.round((item.downloads / maxAssetTypeTotal) * 100)
                  );
                  const colors = getExtBarColor(item.ext);
                  return (
                    <div key={item.ext} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-[#f0f0f4] truncate">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${colors.dot}`} aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[#b4b7c2]">
                          <strong className="text-[#f0f0f4] font-semibold">
                            {numberFormatter.format(item.downloads)}
                          </strong>{" "}
                          {item.delta !== null && item.delta !== 0 && (
                            <span className={item.delta > 0 ? "text-emerald-400 font-medium" : "text-red-300 font-medium"}>
                              ({formatSignedDelta(item.delta)} ost. dzień)
                            </span>
                          )}{" "}
                          <span className="text-[#7d808c]">
                            ({percentFormatter.format(item.sharePct)}%)
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-2.5 w-full rounded-lg bg-[#0d0e12] overflow-hidden"
                        role="progressbar"
                        aria-label={`${item.label}: ${numberFormatter.format(item.downloads)} pobrań`}
                        aria-valuenow={item.downloads}
                        aria-valuemin={0}
                        aria-valuemax={maxAssetTypeTotal}
                      >
                        <div
                          className={`h-full rounded-lg ${colors.bar}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
