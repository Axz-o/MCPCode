"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Check, Pencil, Plus, Search } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { changelogItemCount } from "@/lib/changelog";
import type { AdminContent } from "./AdminShell";

type ContentTab = "news" | "guides" | "changelog";

const TABS: { value: ContentTab; label: string }[] = [
  { value: "news", label: "News" },
  { value: "guides", label: "Poradniki" },
  { value: "changelog", label: "Changelog" },
];

const CONTENT_BRANCH = "main";
const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const inputClass =
  "w-full rounded-lg border border-white/[0.1] bg-[#0d0e12] px-3 py-2 text-sm text-[#f0f0f4] placeholder:text-[#5a5c68] focus:border-white/[0.28] focus:outline-none";

function editUrl(path: string): string {
  return `${SITE_CONFIG.repoUrl}/edit/${CONTENT_BRANCH}/website/${path}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function yamlString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function Issues({ issues }: { issues: string[] }) {
  if (issues.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
        <Check className="h-3 w-3" aria-hidden="true" />
        Kompletne
      </span>
    );
  }
  return (
    <span
      title={issues.join(", ")}
      className="inline-flex items-center gap-1 rounded-md border border-amber-400/20 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-300"
    >
      <AlertCircle className="h-3 w-3" aria-hidden="true" />
      {issues.join(", ")}
    </span>
  );
}

function RowActions({ viewHref, editHref }: { viewHref: string; editHref: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <Link
        href={viewHref}
        className={`rounded-md border border-white/[0.08] px-2 py-1 text-[11px] font-medium text-[#c5c7ce] hover:bg-white/[0.05] ${focusRing}`}
      >
        Podgląd
      </Link>
      <a
        href={editHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1 rounded-md border border-white/[0.08] px-2 py-1 text-[11px] font-medium text-[#c5c7ce] hover:bg-white/[0.05] ${focusRing}`}
      >
        <Pencil className="h-3 w-3" aria-hidden="true" />
        Edytuj
      </a>
    </span>
  );
}

function NewPostForm({ existingSlugs, onClose }: { existingSlugs: Set<string>; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [version, setVersion] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitted, setSubmitted] = useState(false);

  const slug = slugify(title);
  const errors = {
    title: title.trim().length < 4 ? "Tytuł musi mieć co najmniej 4 znaki." : slug && existingSlugs.has(slug) ? "Wpis o takim adresie już istnieje." : null,
    summary: summary.trim().length < 20 ? "Podsumowanie musi mieć co najmniej 20 znaków." : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? null : "Podaj datę w formacie RRRR-MM-DD.",
    version: version.trim() === "" || /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version.trim()) ? null : "Wersja w formacie 0.3.0 (bez „v”).",
  };
  const valid = !errors.title && !errors.summary && !errors.date && !errors.version;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    const frontmatter = [
      "---",
      `title: ${yamlString(title.trim())}`,
      `summary: ${yamlString(summary.trim())}`,
      `date: ${yamlString(date)}`,
      ...(version.trim() ? [`version: ${yamlString(version.trim())}`] : []),
      "---",
      "",
      "Treść wpisu w Markdown.",
      "",
    ].join("\n");
    const url = `${SITE_CONFIG.repoUrl}/new/${CONTENT_BRANCH}/website/content/news?filename=${encodeURIComponent(
      `${slug}.md`
    )}&value=${encodeURIComponent(frontmatter)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const field = (id: string, label: string, error: string | null, control: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-[#b4b7c2]">
        {label}
      </label>
      {control}
      {submitted && error ? (
        <p id={`${id}-error`} role="alert" className="text-[11px] text-red-300">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-[#6f727c]">{hint}</p>
      ) : null}
    </div>
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 rounded-xl border border-white/[0.1] bg-[#111318] p-5"
    >
      <div>
        <h2 className="text-sm font-semibold text-[#f0f0f4]">Nowy wpis w News</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#9496a0]">
          Formularz przygotuje plik Markdown i otworzy go w edytorze GitHub. Wpis pojawi się na
          stronie po commicie do <code className="font-mono">{CONTENT_BRANCH}</code> i wdrożeniu.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {field(
            "post-title",
            "Tytuł",
            errors.title,
            <input
              id="post-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={submitted && Boolean(errors.title)}
              aria-describedby={submitted && errors.title ? "post-title-error" : undefined}
              className={inputClass}
              placeholder="MCP Code v0.3.1"
            />,
            slug ? `Adres: /news/${slug}/` : "Z tytułu powstanie adres wpisu."
          )}
        </div>
        <div className="sm:col-span-2">
          {field(
            "post-summary",
            "Podsumowanie",
            errors.summary,
            <textarea
              id="post-summary"
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              aria-invalid={submitted && Boolean(errors.summary)}
              aria-describedby={submitted && errors.summary ? "post-summary-error" : undefined}
              className={inputClass}
              placeholder="Jedno lub dwa zdania widoczne na liście i w podglądach linków."
            />,
            `${summary.trim().length} znaków`
          )}
        </div>
        {field(
          "post-date",
          "Data publikacji",
          errors.date,
          <input
            id="post-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={submitted && Boolean(errors.date)}
            className={inputClass}
          />
        )}
        {field(
          "post-version",
          "Wersja (opcjonalnie)",
          errors.version,
          <input
            id="post-version"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            aria-invalid={submitted && Boolean(errors.version)}
            aria-describedby={submitted && errors.version ? "post-version-error" : undefined}
            className={inputClass}
            placeholder="0.3.1"
          />,
          "Łączy wpis z wydaniem w sekcji Wydania."
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          className={`inline-flex items-center gap-1.5 rounded-lg bg-[#f0f0f4] px-3.5 py-2 text-xs font-semibold text-[#0d0e12] transition-colors hover:bg-white ${focusRing}`}
        >
          Otwórz szkic na GitHub
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className={`rounded-lg border border-white/[0.1] px-3.5 py-2 text-xs font-medium text-[#9496a0] hover:text-[#f0f0f4] ${focusRing}`}
        >
          Anuluj
        </button>
      </div>
    </form>
  );
}

export function AdminContentView({ content }: { content: AdminContent }) {
  const [tab, setTab] = useState<ContentTab>("news");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const needle = query.trim().toLowerCase();

  const news = useMemo(
    () => content.news.filter((p) => !needle || `${p.title} ${p.slug} ${p.version ?? ""}`.toLowerCase().includes(needle)),
    [content.news, needle]
  );
  const guides = useMemo(
    () => content.guides.filter((g) => !needle || `${g.title} ${g.slug}`.toLowerCase().includes(needle)),
    [content.guides, needle]
  );
  const changelog = useMemo(
    () => content.changelog.filter((c) => !needle || c.version.toLowerCase().includes(needle)),
    [content.changelog, needle]
  );
  const newsSlugs = useMemo(() => new Set(content.news.map((p) => p.slug)), [content.news]);

  const counts: Record<ContentTab, number> = {
    news: content.news.length,
    guides: content.guides.length,
    changelog: content.changelog.length,
  };
  const visibleCount = tab === "news" ? news.length : tab === "guides" ? guides.length : changelog.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Rodzaj treści"
          className="inline-flex w-fit items-center rounded-lg border border-white/[0.08] bg-[#0d0e12] p-0.5"
        >
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={tab === item.value}
              onClick={() => setTab(item.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${focusRing} ${
                tab === item.value ? "bg-white/[0.12] text-[#f0f0f4]" : "text-[#9496a0] hover:text-[#f0f0f4]"
              }`}
            >
              {item.label}{" "}
              <span className="tabular-nums text-[#7d808c]">{counts[item.value]}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="relative block">
            <span className="sr-only">Szukaj w treściach</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6f727c]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0d0e12] py-2 pl-9 pr-3 text-xs text-[#f0f0f4] placeholder:text-[#5a5c68] focus:border-white/[0.28] focus:outline-none sm:w-52"
            />
          </label>
          {tab === "news" && !creating && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#f0f0f4] px-3 py-2 text-xs font-semibold text-[#0d0e12] hover:bg-white ${focusRing}`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nowy wpis
            </button>
          )}
          {tab === "guides" && (
            <a
              href={`${SITE_CONFIG.repoUrl}/new/${CONTENT_BRANCH}/website/content/guides`}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111318] px-3 py-2 text-xs font-medium text-[#f0f0f4] hover:bg-[#161920] ${focusRing}`}
            >
              Nowy poradnik
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          {tab === "changelog" && (
            <a
              href={editUrl("src/lib/changelog.ts")}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111318] px-3 py-2 text-xs font-medium text-[#f0f0f4] hover:bg-[#161920] ${focusRing}`}
            >
              Edytuj changelog
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {tab === "news" && creating && (
        <NewPostForm existingSlugs={newsSlugs} onClose={() => setCreating(false)} />
      )}

      {visibleCount === 0 ? (
        <section className="rounded-xl border border-white/[0.08] bg-[#111318] p-8 text-center">
          <h2 className="text-sm font-semibold text-[#f0f0f4]">
            {needle ? "Brak wyników" : "Brak treści w tej sekcji"}
          </h2>
          <p className="mt-2 text-xs text-[#9496a0]">
            {needle ? "Zmień frazę wyszukiwania." : "Dodaj pierwszy plik w repozytorium."}
          </p>
        </section>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111318]">
          {tab === "news" &&
            news.map((post) => {
              const issues = [
                ...(post.summary ? [] : ["brak podsumowania"]),
                ...(post.version ? [] : ["brak wersji"]),
              ];
              return (
                <li
                  key={post.slug}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.06] px-4 py-3 last:border-b-0"
                >
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block truncate text-sm font-medium text-[#f0f0f4]">{post.title}</span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-[#7d808c]">
                      {post.date} · {post.version ? `v${post.version} · ` : ""}content/news/{post.slug}.md
                    </span>
                  </span>
                  <Issues issues={issues} />
                  <RowActions viewHref={`/news/${post.slug}/`} editHref={editUrl(`content/news/${post.slug}.md`)} />
                </li>
              );
            })}

          {tab === "guides" &&
            guides.map((guide) => {
              const issues = [
                ...(guide.description ? [] : ["brak opisu"]),
                ...(guide.updatedAt ? [] : ["brak daty aktualizacji"]),
              ];
              return (
                <li
                  key={guide.slug}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.06] px-4 py-3 last:border-b-0"
                >
                  <span className="w-6 text-center font-mono text-[11px] tabular-nums text-[#7d808c]">
                    {guide.order}
                  </span>
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block truncate text-sm font-medium text-[#f0f0f4]">{guide.title}</span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-[#7d808c]">
                      {guide.readingTime}
                      {guide.updatedAt ? ` · aktualizacja ${guide.updatedAt}` : ""} · content/guides/{guide.slug}.md
                    </span>
                  </span>
                  <Issues issues={issues} />
                  <RowActions viewHref={`/guides/${guide.slug}/`} editHref={editUrl(`content/guides/${guide.slug}.md`)} />
                </li>
              );
            })}

          {tab === "changelog" &&
            changelog.map((entry) => (
              <li
                key={entry.version}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.06] px-4 py-3 last:border-b-0"
              >
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block font-mono text-sm font-semibold text-[#f0f0f4]">v{entry.version}</span>
                  <span className="mt-0.5 block text-[11px] text-[#7d808c]">
                    {entry.date} · {entry.sections.map((s) => `${s.label} ${s.items.length}`).join(" · ")}
                  </span>
                </span>
                <span className="text-xs tabular-nums text-[#9496a0]">{changelogItemCount(entry)} pozycji</span>
                <RowActions viewHref="/changelog/" editHref={editUrl("src/lib/changelog.ts")} />
              </li>
            ))}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-[#6f727c]">
        Lista pokazuje treści z ostatniego wdrożenia strony. Strona jest statyczna, więc zmiany
        publikuje commit do <code className="font-mono">{CONTENT_BRANCH}</code>; „Edytuj” otwiera plik w
        edytorze GitHub.
      </p>
    </div>
  );
}
