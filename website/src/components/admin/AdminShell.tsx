"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  ShieldCheck,
} from "lucide-react";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import type { GuideMeta, NewsMeta } from "@/lib/content";
import type { ChangelogEntry } from "@/lib/changelog";

export type AdminSection = "overview" | "downloads" | "releases" | "content";

export interface AdminContent {
  news: NewsMeta[];
  guides: GuideMeta[];
  changelog: ChangelogEntry[];
}

export const ADMIN_SECTIONS: {
  id: AdminSection;
  label: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", label: "Przegląd", hint: "Stan strony i wydań", Icon: LayoutDashboard },
  { id: "downloads", label: "Pobrania", hint: "Statystyki z GitHub Releases", Icon: BarChart3 },
  { id: "releases", label: "Wydania", hint: "Wersje i pliki na GitHub", Icon: Package },
  { id: "content", label: "Treści", hint: "News, poradniki, changelog", Icon: FileText },
];

export function parseSectionParam(raw: string | null | undefined): AdminSection {
  return ADMIN_SECTIONS.some((item) => item.id === raw) ? (raw as AdminSection) : "overview";
}

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

export function AdminShell({
  section,
  onSectionChange,
  onSignOut,
  busy,
  children,
}: {
  section: AdminSection;
  onSectionChange: (next: AdminSection) => void;
  onSignOut: () => void;
  busy: boolean;
  children: React.ReactNode;
}) {
  const active = ADMIN_SECTIONS.find((item) => item.id === section) ?? ADMIN_SECTIONS[0];

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col lg:flex-row">
      {/* Sidebar (desktop) / top bar (mobile) */}
      <aside className="border-b border-white/[0.07] bg-[#0d0e12] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <Link href="/" className={`flex items-center gap-3 rounded-lg ${focusRing}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withBasePath("/app-icon.png")}
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-cover"
            />
            <span>
              <span className="block text-sm font-semibold tracking-[-0.01em] text-[#f0f0f4]">
                {SITE_CONFIG.name}
              </span>
              <span className="block text-[11px] text-[#7d808c]">Panel administratora</span>
            </span>
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={onSignOut}
            aria-label="Wyloguj"
            className={`rounded-lg border border-white/[0.1] p-2 text-[#9496a0] transition-colors hover:text-[#f0f0f4] disabled:opacity-50 lg:hidden ${focusRing}`}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Sekcje panelu"
          className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0"
        >
          {ADMIN_SECTIONS.map(({ id, label, hint, Icon }) => {
            const selected = id === section;
            return (
              <button
                key={id}
                type="button"
                aria-current={selected ? "page" : undefined}
                onClick={() => onSectionChange(id)}
                className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${focusRing} ${
                  selected
                    ? "bg-white/[0.08] text-[#f0f0f4]"
                    : "text-[#9496a0] hover:bg-white/[0.04] hover:text-[#f0f0f4]"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${selected ? "text-emerald-300" : ""}`} aria-hidden="true" />
                <span>
                  <span className="block text-[13px] font-medium">{label}</span>
                  <span className="hidden text-[11px] text-[#6f727c] lg:block">{hint}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="hidden space-y-1 border-t border-white/[0.07] p-3 lg:block">
          <div className="flex items-center gap-2 px-3 py-2 text-[11px] text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Sesja AAL2 · hasło + TOTP
          </div>
          <a
            href={SITE_CONFIG.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center justify-between rounded-xl px-3 py-2 text-[13px] text-[#9496a0] transition-colors hover:bg-white/[0.04] hover:text-[#f0f0f4] ${focusRing}`}
          >
            Repozytorium
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <Link
            href="/"
            className={`flex items-center justify-between rounded-xl px-3 py-2 text-[13px] text-[#9496a0] transition-colors hover:bg-white/[0.04] hover:text-[#f0f0f4] ${focusRing}`}
          >
            Strona publiczna
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={onSignOut}
            className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-[#9496a0] transition-colors hover:bg-white/[0.04] hover:text-[#f0f0f4] disabled:opacity-50 ${focusRing}`}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Wyloguj
          </button>
        </div>
      </aside>

      <main id="admin-main" className="min-w-0 flex-1 px-5 py-7 md:px-8 lg:py-9">
        <header className="mb-7">
          <p className="eyebrow mb-2">{SITE_CONFIG.repoSlug}</p>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#f0f0f4] sm:text-3xl">
            {active.label}
          </h1>
          <p className="mt-1 text-sm text-[#9496a0]">{active.hint}</p>
        </header>
        {children}
      </main>
    </div>
  );
}
