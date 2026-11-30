"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { formatBytes, versionFromTag } from "@/lib/githubReleases";
import type { ReleaseStatsSummary } from "@/lib/adminStats";
import type { AdminContent, AdminSection } from "./AdminShell";

const numberFormatter = new Intl.NumberFormat("pl-PL");
const dateFormatter = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium" });

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const card = "rounded-xl border border-white/[0.08] bg-[#111318] p-5";

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : dateFormatter.format(parsed);
}

function signed(delta: number | null): string {
  if (delta === null) return "—";
  if (delta > 0) return `+${numberFormatter.format(delta)}`;
  if (delta < 0) return `−${numberFormatter.format(Math.abs(delta))}`;
  return "0";
}

function SectionLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group inline-flex items-center gap-1 rounded-md text-xs font-medium text-[#c5c7ce] hover:text-[#f0f0f4] ${focusRing}`}
    >
      {children}
      <ArrowRight
        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </button>
  );
}

export function AdminOverviewView({
  summary,
  statsLoading,
  content,
  onNavigate,
}: {
  summary: ReleaseStatsSummary;
  statsLoading: boolean;
  content: AdminContent;
  onNavigate: (section: AdminSection) => void;
}) {
  const release = useGitHubRelease();
  const hasStats = summary.latestDate !== null;
  const latestNews = content.news[0] ?? null;
  const latestChangelog = content.changelog[0] ?? null;

  const attention = useMemo(() => {
    const items: { text: string; section: AdminSection }[] = [];
    if (hasStats && summary.isStale) {
      items.push({ text: "Statystyki pobrań są starsze niż 26 godzin.", section: "downloads" });
    }
    if (!statsLoading && !hasStats) {
      items.push({ text: "Brak zapisanych pomiarów pobrań.", section: "downloads" });
    }
    if (release.checked && release.tag && release.tag !== SITE_CONFIG.releaseTag) {
      items.push({
        text: `Na GitHub jest ${release.tag}, a strona ma ustawione ${SITE_CONFIG.releaseTag}.`,
        section: "releases",
      });
    }
    if (release.checked && release.tag) {
      const version = versionFromTag(release.tag);
      if (!content.changelog.some((entry) => entry.version === version)) {
        items.push({ text: `Wydanie ${release.tag} nie ma wpisu w changelogu.`, section: "content" });
      }
      if (!content.news.some((post) => post.version === version)) {
        items.push({ text: `Wydanie ${release.tag} nie ma wpisu w News.`, section: "content" });
      }
    }
    if (release.checked && !release.isDirectAsset) {
      items.push({
        text: release.rateLimited
          ? "GitHub API ogranicza zapytania; przyciski pobierania kierują na stronę wydań."
          : "Nie potwierdzono instalatora Windows w najnowszym wydaniu.",
        section: "releases",
      });
    }
    const incomplete = content.news.filter((post) => !post.summary).length;
    if (incomplete > 0) {
      items.push({ text: `Wpisy News bez podsumowania: ${incomplete}.`, section: "content" });
    }
    return items;
  }, [content, hasStats, release, statsLoading, summary.isStale]);

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <section aria-label="Najważniejsze liczby" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={card}>
          <p className="text-xs font-medium text-[#9496a0]">Łączne pobrania</p>
          {statsLoading && !hasStats ? (
            <div className="mt-3 h-8 w-24 animate-pulse rounded bg-white/[0.07] motion-reduce:animate-none" />
          ) : (
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.02em] text-[#f0f0f4]">
              {hasStats ? numberFormatter.format(summary.totalDownloads) : "—"}
            </p>
          )}
          <p className="mt-1 text-xs tabular-nums text-[#7d808c]">
            {hasStats ? `Zmiana ostatniego dnia: ${signed(summary.latestDelta)}` : "Brak pomiarów"}
          </p>
        </div>

        <div className={card}>
          <p className="text-xs font-medium text-[#9496a0]">Najnowsze wydanie</p>
          {!release.checked ? (
            <div className="mt-3 h-8 w-24 animate-pulse rounded bg-white/[0.07] motion-reduce:animate-none" />
          ) : (
            <p className="mt-2 font-mono text-3xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
              {release.tag ?? "—"}
            </p>
          )}
          <p className="mt-1 text-xs tabular-nums text-[#7d808c]">
            {release.isDirectAsset
              ? `${formatDate(release.publishedAt)} · ${formatBytes(release.sizeBytes) ?? ""}`
              : release.checked
                ? "Instalator niepotwierdzony"
                : "Sprawdzanie GitHub…"}
          </p>
        </div>

        <div className={card}>
          <p className="text-xs font-medium text-[#9496a0]">Opublikowane treści</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.02em] text-[#f0f0f4]">
            {numberFormatter.format(content.news.length + content.guides.length)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-[#7d808c]">
            News: {content.news.length} · Poradniki: {content.guides.length} · Changelog: {content.changelog.length}
          </p>
        </div>

        <div className={card}>
          <p className="text-xs font-medium text-[#9496a0]">Gwiazdki GitHub</p>
          {!release.checked ? (
            <div className="mt-3 h-8 w-16 animate-pulse rounded bg-white/[0.07] motion-reduce:animate-none" />
          ) : (
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.02em] text-[#f0f0f4]">
              {release.stars === null ? "—" : numberFormatter.format(release.stars)}
            </p>
          )}
          <p className="mt-1 text-xs text-[#7d808c]">{SITE_CONFIG.repoSlug}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Attention list */}
        <section aria-labelledby="attention-heading" className={`${card} xl:col-span-2`}>
          <h2 id="attention-heading" className="text-sm font-semibold text-[#f0f0f4]">
            Wymaga uwagi
          </h2>
          {attention.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {release.checked && !statsLoading
                ? "Wszystko się zgadza: wydanie, treści i statystyki są spójne."
                : "Sprawdzanie stanu…"}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {attention.map((item) => (
                <li key={item.text} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="flex items-start gap-2 text-sm text-[#d1d5db]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    {item.text}
                  </span>
                  <SectionLink onClick={() => onNavigate(item.section)}>Przejdź</SectionLink>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* What the site publishes */}
        <section aria-labelledby="published-heading" className={card}>
          <h2 id="published-heading" className="text-sm font-semibold text-[#f0f0f4]">
            Co widzi odwiedzający
          </h2>
          <dl className="mt-3 divide-y divide-white/[0.06] text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9496a0]">Wersja w konfiguracji</dt>
              <dd className="font-mono text-[#f0f0f4]">{SITE_CONFIG.releaseTag}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9496a0]">Przycisk pobierania</dt>
              <dd className="text-right text-[#f0f0f4]">
                {release.isDirectAsset ? "Bezpośredni instalator" : release.checked ? "Strona wydań" : "…"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9496a0]">Ostatni news</dt>
              <dd className="min-w-0 text-right">
                {latestNews ? (
                  <Link href={`/news/${latestNews.slug}/`} className={`block truncate text-[#f0f0f4] hover:underline ${focusRing}`}>
                    {latestNews.date}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9496a0]">Ostatni changelog</dt>
              <dd className="font-mono text-[#f0f0f4]">{latestChangelog ? `v${latestChangelog.version}` : "—"}</dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
            <SectionLink onClick={() => onNavigate("content")}>Treści</SectionLink>
            <SectionLink onClick={() => onNavigate("releases")}>Wydania</SectionLink>
            <Link
              href="/"
              className={`inline-flex items-center gap-1 rounded-md text-xs font-medium text-[#c5c7ce] hover:text-[#f0f0f4] ${focusRing}`}
            >
              Strona publiczna
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      {/* Top versions */}
      <section aria-labelledby="top-heading" className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="top-heading" className="text-sm font-semibold text-[#f0f0f4]">
            Pobrania według wydania
          </h2>
          <SectionLink onClick={() => onNavigate("downloads")}>Pełne statystyki</SectionLink>
        </div>
        {statsLoading && !hasStats ? (
          <div className="mt-4 h-24 animate-pulse rounded-lg bg-white/[0.04] motion-reduce:animate-none" />
        ) : summary.byVersion.length === 0 ? (
          <p className="mt-4 text-xs text-[#9496a0]">
            Brak pomiarów. Kolektor dzienny zapisuje je raz na dobę o 06:00 UTC.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {summary.byVersion.slice(0, 5).map((ver) => (
              <li key={ver.tag} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="truncate font-mono font-medium text-[#f0f0f4]">{ver.tag}</span>
                  <span className="shrink-0 tabular-nums text-[#9496a0]">
                    <strong className="font-semibold text-[#f0f0f4]">{numberFormatter.format(ver.total)}</strong>{" "}
                    ({ver.sharePct}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#0d0e12]">
                  <div
                    className="h-full rounded-full bg-emerald-400/85"
                    style={{ width: `${Math.max(ver.total > 0 ? 3 : 0, ver.sharePct)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
