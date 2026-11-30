"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight, Check, ChevronDown, Search, X } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import {
  formatBytes,
  isInstallerAsset,
  totalDownloads,
  versionFromTag,
  type ReleaseEntry,
} from "@/lib/githubReleases";
import type { AdminContent } from "./AdminShell";

type ChannelFilter = "all" | "stable" | "prerelease";

const FILTERS: { value: ChannelFilter; label: string }[] = [
  { value: "all", label: "Wszystkie" },
  { value: "stable", label: "Stabilne" },
  { value: "prerelease", label: "Pre-release" },
];

const numberFormatter = new Intl.NumberFormat("pl-PL");
const dateFormatter = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium" });

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "—" : dateFormatter.format(parsed);
}

function Coverage({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
        ok
          ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
          : "border-white/[0.08] bg-white/[0.03] text-[#7d808c]"
      }`}
    >
      {ok ? <Check className="h-3 w-3" aria-hidden="true" /> : <X className="h-3 w-3" aria-hidden="true" />}
      {label}
    </span>
  );
}

export function AdminReleasesView({ content }: { content: AdminContent }) {
  const release = useGitHubRelease();
  const [filter, setFilter] = useState<ChannelFilter>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const changelogVersions = useMemo(
    () => new Set(content.changelog.map((entry) => entry.version)),
    [content.changelog]
  );
  const newsVersions = useMemo(
    () => new Set(content.news.map((post) => post.version).filter(Boolean)),
    [content.news]
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return release.releases.filter((item: ReleaseEntry) => {
      if (filter !== "all" && item.channel !== filter) return false;
      if (!needle) return true;
      return (
        item.tag.toLowerCase().includes(needle) ||
        item.name.toLowerCase().includes(needle) ||
        item.assets.some((asset) => asset.name.toLowerCase().includes(needle))
      );
    });
  }, [release.releases, filter, query]);

  const configMismatch =
    release.checked && release.tag !== null && release.tag !== SITE_CONFIG.releaseTag;

  return (
    <div className="space-y-5">
      {configMismatch && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>
            Najnowszy instalator na GitHub to <strong>{release.tag}</strong>, a w{" "}
            <code className="font-mono">src/lib/site.ts</code> ustawiono{" "}
            <strong>{SITE_CONFIG.releaseTag}</strong>. Zaktualizuj <code className="font-mono">releaseTag</code>,
            aby stopka i przyciski pokazywały tę samą wersję.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Kanał wydania"
          className="inline-flex w-fit items-center rounded-lg border border-white/[0.08] bg-[#0d0e12] p-0.5"
        >
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${focusRing} ${
                filter === item.value
                  ? "bg-white/[0.12] text-[#f0f0f4]"
                  : "text-[#9496a0] hover:text-[#f0f0f4]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="relative block">
            <span className="sr-only">Szukaj wydania lub pliku</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6f727c]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Szukaj tagu lub pliku"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0d0e12] py-2 pl-9 pr-3 text-xs text-[#f0f0f4] placeholder:text-[#5a5c68] focus:border-white/[0.28] focus:outline-none sm:w-60"
            />
          </label>
          <a
            href={`${SITE_CONFIG.releasesUrl}/new`}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111318] px-3 py-2 text-xs font-medium text-[#f0f0f4] transition-colors hover:bg-[#161920] ${focusRing}`}
          >
            Nowe wydanie
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {!release.checked && (
        <div aria-label="Ładowanie wydań" className="space-y-2">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-14 animate-pulse rounded-xl border border-white/[0.08] bg-[#111318] motion-reduce:animate-none"
            />
          ))}
        </div>
      )}

      {release.checked && release.releases.length === 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#111318] p-8 text-center">
          <h2 className="text-sm font-semibold text-[#f0f0f4]">
            {release.rateLimited ? "Limit zapytań GitHub API" : "Nie udało się pobrać wydań"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#9496a0]">
            {release.rateLimited
              ? "Anonimowe API GitHub pozwala na 60 zapytań na godzinę z jednego adresu. Spróbuj ponownie za chwilę."
              : "GitHub API nie odpowiedziało lub repozytorium nie ma jeszcze opublikowanych wydań."}
          </p>
          <a
            href={SITE_CONFIG.releasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#f0f0f4] hover:bg-white/[0.05] ${focusRing}`}
          >
            Otwórz wydania na GitHub
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </section>
      )}

      {release.checked && release.releases.length > 0 && visible.length === 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#111318] p-8 text-center">
          <h2 className="text-sm font-semibold text-[#f0f0f4]">Brak wyników</h2>
          <p className="mt-2 text-xs text-[#9496a0]">Żadne wydanie nie pasuje do filtra.</p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setQuery("");
            }}
            className={`mt-4 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#f0f0f4] hover:bg-white/[0.05] ${focusRing}`}
          >
            Wyczyść filtry
          </button>
        </section>
      )}

      {visible.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111318]">
          {visible.map((item, index) => {
            const isOpen = expanded === item.tag;
            const version = versionFromTag(item.tag);
            const panelId = `release-${index}`;
            return (
              <li key={item.tag} className="border-b border-white/[0.06] last:border-b-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setExpanded(isOpen ? null : item.tag)}
                  className={`flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.02] ${focusRing}`}
                >
                  <span className="min-w-0 flex-1 basis-full sm:basis-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[#f0f0f4]">{item.tag}</span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
                          item.channel === "stable"
                            ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-400/20 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {item.channel === "stable" ? "Stabilne" : "Pre-release"}
                      </span>
                      {item.tag === release.tag && (
                        <span className="rounded-md border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-medium text-sky-300">
                          Na stronie
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block truncate text-xs text-[#7d808c]">{item.name}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Coverage ok={changelogVersions.has(version)} label="Changelog" />
                    <Coverage ok={newsVersions.has(version)} label="News" />
                  </span>
                  <span className="w-24 text-right text-xs tabular-nums text-[#9496a0]">
                    {formatDate(item.publishedAt)}
                  </span>
                  <span className="w-20 text-right text-xs tabular-nums text-[#f0f0f4]">
                    {numberFormatter.format(totalDownloads(item))} pobr.
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#7d808c] transition-transform duration-150 motion-reduce:transition-none ${
                      isOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div id={panelId} className="border-t border-white/[0.06] bg-[#0d0e12] px-4 py-4">
                    {item.assets.length === 0 ? (
                      <p className="text-xs text-[#7d808c]">To wydanie nie ma plików.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs tabular-nums">
                          <thead className="text-[#7d808c]">
                            <tr>
                              <th className="pb-2 pr-4 font-medium">Plik</th>
                              <th className="pb-2 pr-4 font-medium">Rozmiar</th>
                              <th className="pb-2 text-right font-medium">Pobrania</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {item.assets.map((asset) => (
                              <tr key={asset.name}>
                                <td className="py-2 pr-4">
                                  <a
                                    href={asset.url}
                                    className={`font-mono hover:underline ${
                                      isInstallerAsset(asset) ? "text-[#f0f0f4]" : "text-[#9496a0]"
                                    }`}
                                  >
                                    {asset.name}
                                  </a>
                                </td>
                                <td className="py-2 pr-4 text-[#9496a0]">{formatBytes(asset.sizeBytes) ?? "< 0,1 MB"}</td>
                                <td className="py-2 text-right text-[#f0f0f4]">
                                  {asset.downloads === null ? "—" : numberFormatter.format(asset.downloads)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#f0f0f4] hover:underline ${focusRing}`}
                    >
                      Edytuj opis wydania na GitHub
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-[#6f727c]">
        Dane na żywo z publicznego GitHub API. Szkice wydań nie są tu widoczne, bo strona nie używa
        żadnego tokenu.
      </p>
    </div>
  );
}
