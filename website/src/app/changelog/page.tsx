import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Calendar, Tag } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SITE_CONFIG, absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Changelog",
  description: "Version history, new features, improvements, and bug fixes for MCP Code.",
  alternates: {
    canonical: absoluteUrl("/changelog/"),
  },
  openGraph: {
    title: "Changelog — MCP Code",
    description: "Version history, new features, improvements, and bug fixes for MCP Code.",
    url: absoluteUrl("/changelog/"),
    type: "website",
  },
};

interface ChangelogEntry {
  version: string;
  date: string;
  tag: string;
  sections: {
    label: "Added" | "Improved" | "Fixed";
    items: string[];
  }[];
}

const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: "0.3.0",
    date: "2026-11-28",
    tag: "v0.3.0",
    sections: [
      {
        label: "Added",
        items: [
          "Zero Friction Gateway for pairing MCP Code with ChatGPT through an OAuth 2.1 connection flow.",
          "Read-only and Staged edits modes with mandatory local approval before a proposed file change reaches disk.",
          "Signed Windows updater bundles with in-app update verification.",
        ],
      },
      {
        label: "Improved",
        items: [
          "ChatGPT widget message delivery now uses an atomic lease so two open tabs cannot process the same command.",
          "Valid desktop connections resume after restarts and temporary network interruptions without bypassing revoked access.",
          "Project mismatch messages now show which project is connected before a prompt can be sent.",
        ],
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-22",
    tag: "v0.2.0",
    sections: [
      {
        label: "Added",
        items: [
          "Google Gemini provider support in API Mode with model selection, 503 retry, and distinct 503/429/timeout messages.",
          "Post-update What’s New changelog modal and in-app updater download/launch support.",
          "Docked Review changes bar above the chat composer with single-file Accept/Reject buttons and Markdown chat formatting.",
          "Changelog page on the MCP Code website.",
        ],
      },
      {
        label: "Improved",
        items: [
          "Circular color swatch picker for UI Accent color in Settings → Appearance.",
          "Refined project customization popover with folder path display and one-click path copy.",
          "Edge-aware hover tooltips with keyboard shortcut badges.",
        ],
      },
    ],
  },
  {
    version: "0.1.3-alpha",
    date: "2026-11-21",
    tag: "v0.1.3-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Unified Review changes card in Chat with collapsible file rows (New, Edited, Deleted), +/- line counts, inline diff preview, and Reject all / Accept all actions.",
          "Accent color picker in Settings → Appearance (Blue, Sage, Teal, Plum, Graphite).",
        ],
      },
    ],
  },
  {
    version: "0.1.2-alpha",
    date: "2026-11-21",
    tag: "v0.1.2-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Inline bulk Approve all and Reject all controls for pending changes directly in the Chat timeline.",
        ],
      },
    ],
  },
  {
    version: "0.1.1-alpha",
    date: "2026-11-21",
    tag: "v0.1.1-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Bulk Approve all and Reject all actions in Settings → Approvals.",
          "Simple / Advanced mode switch in Settings → Connections with an inline 4-step ChatGPT setup flow.",
        ],
      },
      {
        label: "Fixed",
        items: [
          "Fixed button icon and label wrapping in Settings → Connections.",
          "Cleaned up orphaned tunnel-client.exe processes before starting Secure Tunnel and surfaced the last tunnel log line on startup failure.",
        ],
      },
    ],
  },
  {
    version: "0.1.0-alpha",
    date: "2026-11-21",
    tag: "v0.1.0-alpha",
    sections: [
      {
        label: "Added",
        items: [
          "Aurora desktop UI built with React, TypeScript, Vite, Motion, and Tauri v2, backed by a private Python MCP sidecar.",
          "Local Streamable HTTP MCP server (127.0.0.1:8765/mcp) with Bearer token authentication and per-project permissions.",
          "Mico Chat supporting both MCP (paired with ChatGPT Web) and direct API providers.",
          "Secure Tunnel lifecycle management, diagnostics, DPAPI credential storage, Meet Mico onboarding, and in-app update checks.",
        ],
      },
    ],
  },
];

const BADGE_STYLES: Record<"Added" | "Improved" | "Fixed", string> = {
  Added: "bg-emerald-500/10 text-emerald-300 border-emerald-400/25",
  Improved: "bg-blue-500/10 text-blue-300 border-blue-400/25",
  Fixed: "bg-amber-500/10 text-amber-300 border-amber-400/25",
};

export default function ChangelogPage() {
  return (
    <div className="min-h-screen bg-[#0b0c0f] text-[#f2f3f7] flex flex-col">
      <Navbar />
      <main className="flex-1 pt-28 pb-20">
        <div className="max-w-4xl mx-auto px-5 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10 pb-8 border-b border-white/[0.07]">
            <div>
              <h1 className="text-3xl sm:text-4xl font-semibold text-[#f2f3f7] tracking-[-0.03em] mb-3">
                Changelog
              </h1>
              <p className="text-sm sm:text-base text-[#9598a4] max-w-2xl leading-relaxed">
                Every notable release, feature, and bug fix shipped in MCP Code.
              </p>
            </div>
            <Link
              href={SITE_CONFIG.releasesUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-[#e5e7eb] transition-colors"
            >
              <span>GitHub Releases</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-6">
            {CHANGELOG_ENTRIES.map((entry) => (
              <section
                key={entry.version}
                className="rounded-2xl border border-white/[0.08] bg-[#111318] p-6 sm:p-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-white/[0.07]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-400/20">
                      <Tag className="w-3.5 h-3.5" />
                      v{entry.version}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#7d808c]">
                      <Calendar className="w-3.5 h-3.5" />
                      {entry.date}
                    </span>
                  </div>
                  {entry.date !== "Upcoming" && (
                    <Link
                      href={`${SITE_CONFIG.releasesUrl}/tag/${entry.tag}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#9496a0] hover:text-[#f0f0f4] transition-colors"
                    >
                      <span>Release assets</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>

                <div className="space-y-4">
                  {entry.sections.map((section) => (
                    <div key={section.label} className="space-y-2">
                      <span
                        className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${BADGE_STYLES[section.label]}`}
                      >
                        {section.label}
                      </span>
                      <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#c7c9d1] leading-relaxed">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
