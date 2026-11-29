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
  const [selectedDay, setSelectedDay] = useState<DailyStatPoint | null>(null);
  const [showTable, setShowTable] = useState(false);

  const visibleSeries = useMemo(
    () => filterDailySeries(summary.dailySeries, range),
    [summary.dailySeries, range]
  );

  const maxIncrement = useMemo(() => {
    let max = 0;
    for (const day of visibleSeries) {
      const value = day.delta === null ? 0 : Math.max(0, day.delta);
      if (value > max) max = value;
    }
    return Math.max(max, 1);
  }, [visibleSeries]);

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

  const formattedSyncTime = formatFetchedAt(summary.lastFetchedAt);
  const hasData = summary.latestDate !== null;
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

      {/* Stale data banner */}
      {summary.isStale && !error && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2"
        >
          <Clock className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>
            Ostatni zapis z GitHub Releases ma ponad 26 godzin ({formattedSyncTime ?? summary.latestDate}). Sprawdź harmonogram workflow zbierania statystyk.
          </span>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !hasData && (
        <div className="space-y-4" aria-busy="true" aria-label="Ładowanie statystyk pobrań">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-white/[0.08] bg-[#111318] p-5 space-y-3 animate-pulse motion-reduce:animate-none"
              >
                <div className="h-3 w-28 rounded bg-white/[0.06]" />
                <div className="h-8 w-24 rounded bg-white/[0.08]" />
                <div className="h-3 w-36 rounded bg-white/[0.04]" />
              </div>
            ))}
          </div>
          <div className="h-64 rounded-xl border border-white/[0.08] bg-[#111318] animate-pulse motion-reduce:animate-none" />
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && !hasData && (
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
              <div className="text-xs font-medium text-[#9496a0]">
                Łączne pobrania assetów
              </div>
              <div className="text-3xl font-semibold text-[#f0f0f4] mt-2 tabular-nums tracking-[-0.02em]">
                {numberFormatter.format(summary.totalDownloads)}
              </div>
              <div className="text-xs text-[#7d808c] mt-1">
                Suma liczników GitHub Releases
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111318] p-5">
              <div className="text-xs font-medium text-[#9496a0]">
                Zmiana ostatniego dnia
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
              <div className="text-xs text-[#7d808c] mt-1">
                {summary.latestDelta === null
                  ? "Wymaga co najmniej 2 dni pomiarów"
                  : "Względem poprzedniego snapshotu"}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111318] p-5">
              <div className="text-xs font-medium text-[#9496a0]">
                Śledzone wydania i pliki
              </div>
              <div className="text-3xl font-semibold text-[#f0f0f4] mt-2 tabular-nums tracking-[-0.02em]">
                {numberFormatter.format(summary.trackedReleasesCount)}{" "}
                <span className="text-base font-normal text-[#9496a0]">
                  / {numberFormatter.format(summary.trackedAssetsCount)} plików
                </span>
              </div>
              <div className="text-xs text-[#7d808c] mt-1">
                Aktywne w ostatnim pomiarze ({summary.latestDate})
              </div>
            </div>
          </section>

          {/* Daily bar chart */}
          <section
            aria-labelledby={chartHeadingId}
            className="rounded-xl border border-white/[0.08] bg-[#111318] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 id={chartHeadingId} className="text-sm font-semibold text-[#f0f0f4]">
                  Dzienne przyrosty pobrań
                </h2>
                <p className="text-xs text-[#7d808c] mt-0.5">
                  Przyrost pobrań assetów między kolejnymi snapshotami (UTC)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                <span className="font-mono text-[#d1d5db] tabular-nums">
                  {activeDay.date}
                </span>
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span className="text-[#9496a0]">
                    Przyrost:{" "}
                    <strong className="text-emerald-400 font-semibold">
                      {activeDay.delta === null
                        ? "Pomiar początkowy"
                        : `${formatSignedDelta(activeDay.delta)} pobrań`}
                    </strong>
                  </span>
                  <span className="text-[#9496a0]">
                    Stan licznika:{" "}
                    <strong className="text-[#f0f0f4] font-medium">
                      {numberFormatter.format(activeDay.total)}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            {/* Pure CSS/SVG bar chart with dedicated Y-axis gutter */}
            <div
              role="region"
              aria-label={`Wykres słupkowy dziennych przyrostów pobrań dla ${visibleSeries.length} dni. Najwyższy dzienny przyrost: ${numberFormatter.format(maxIncrement)}.`}
              className="w-full pt-2"
            >
              <div className="flex items-stretch gap-2">
                {/* Non-overlapping Y-axis gutter */}
                <div
                  aria-hidden="true"
                  className="w-9 shrink-0 h-48 flex flex-col justify-between text-right text-[10px] font-mono text-[#7d808c] tabular-nums pb-1"
                >
                  <span>{numberFormatter.format(maxIncrement)}</span>
                  <span>{numberFormatter.format(Math.round(maxIncrement * 0.5))}</span>
                  <span>0</span>
                </div>

                <div className="relative flex-1 min-w-0 h-48 flex items-end gap-1 sm:gap-1.5 border-b border-white/[0.08] pb-1">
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

                  {visibleSeries.map((day) => {
                    const increment = day.delta === null ? 0 : Math.max(0, day.delta);
                    const heightPct =
                      day.delta === null
                        ? 4
                        : increment === 0
                          ? 3
                          : Math.max(8, Math.round((increment / maxIncrement) * 100));
                    const isSelected = activeDay?.date === day.date;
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
                        className="relative z-10 flex-1 min-w-0 h-full flex items-end group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 rounded-sm"
                      >
                        <span
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-md transition-[opacity,transform,background-color] duration-150 ease-out motion-reduce:transition-none ${
                            day.delta === null
                              ? "bg-white/[0.14]"
                              : increment > 0
                                ? isSelected
                                  ? "bg-emerald-400"
                                  : "bg-emerald-400/70 group-hover:bg-emerald-400"
                                : "bg-white/[0.12] group-hover:bg-white/[0.22]"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clean non-clipping X-axis date range labels */}
              <div className="pl-11 flex items-center justify-between gap-2 pt-2 text-[11px] font-mono text-[#7d808c] tabular-nums">
                <span>{firstDayLabel}</span>
                {midDayLabel && <span>{midDayLabel}</span>}
                {lastDayLabel && <span>{lastDayLabel}</span>}
              </div>
            </div>

            {/* Accessible data table */}
            {showTable && (
              <div id={tablePanelId} className="overflow-x-auto border-t border-white/[0.08] pt-3">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-[#0d0e12] text-[#9496a0] border-b border-white/[0.06]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Data (UTC)</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Stan licznika</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Przyrost dzienny</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {[...visibleSeries].reverse().map((day) => (
                      <tr key={day.date} className="hover:bg-white/[0.02]">
                        <td className="px-3.5 py-2.5 font-mono text-[#d1d5db]">
                          {day.date}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-[#f0f0f4] font-medium">
                          {numberFormatter.format(day.total)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span
                            className={
                              day.delta !== null && day.delta > 0
                                ? "text-emerald-400 font-medium"
                                : "text-[#9496a0]"
                            }
                          >
                            {day.delta === null
                              ? "Pomiar początkowy"
                              : `${formatSignedDelta(day.delta)} pobrań`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Horizontal breakdown charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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
                  {summary.byVersion.length === 1 ? "wydanie" : "wydań"}
                </span>
              </div>

              <div className="space-y-3.5">
                {summary.byVersion.map((ver) => {
                  const widthPct = Math.max(
                    ver.total > 0 ? 4 : 0,
                    Math.round((ver.total / maxVersionTotal) * 100)
                  );
                  return (
                    <div key={ver.tag} className="space-y-1.5">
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
                        className="h-2 w-full rounded-lg bg-[#0d0e12] overflow-hidden"
                        role="progressbar"
                        aria-label={`${ver.tag}: ${numberFormatter.format(ver.total)} pobrań`}
                        aria-valuenow={ver.total}
                        aria-valuemin={0}
                        aria-valuemax={maxVersionTotal}
                      >
                        <div
                          className="h-full rounded-lg bg-emerald-400/80"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#7d808c] tabular-nums">
                        {ver.assets.map((asset) => (
                          <span key={asset.name} className="truncate max-w-full">
                            <span className="font-mono">{asset.name}</span>:{" "}
                            {numberFormatter.format(asset.downloads)}
                          </span>
                        ))}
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

              <div className="space-y-3.5">
                {summary.byAssetType.map((item) => {
                  const widthPct = Math.max(
                    item.downloads > 0 ? 4 : 0,
                    Math.round((item.downloads / maxAssetTypeTotal) * 100)
                  );
                  return (
                    <div key={item.ext} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#f0f0f4] truncate">
                          {item.label}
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
                        className="h-2 w-full rounded-lg bg-[#0d0e12] overflow-hidden"
                        role="progressbar"
                        aria-label={`${item.label}: ${numberFormatter.format(item.downloads)} pobrań`}
                        aria-valuenow={item.downloads}
                        aria-valuemin={0}
                        aria-valuemax={maxAssetTypeTotal}
                      >
                        <div
                          className="h-full rounded-lg bg-white/75"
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
