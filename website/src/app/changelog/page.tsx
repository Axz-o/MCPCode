import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SITE_CONFIG, absoluteUrl } from "@/lib/site";
import { CHANGELOG_ENTRIES, type ChangelogSectionLabel } from "@/lib/changelog";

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

const BADGE_STYLES: Record<ChangelogSectionLabel, string> = {
  Added: "bg-emerald-500/10 text-emerald-300 border-emerald-400/25",
  Improved: "bg-blue-500/10 text-blue-300 border-blue-400/25",
  Fixed: "bg-amber-500/10 text-amber-300 border-amber-400/25",
};

function formatDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}

export default function ChangelogPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0d0e12] text-[#f0f0f4]">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      <main id="main" className="flex-1 pb-24 pt-32">
        <div className="mx-auto max-w-4xl px-5 md:px-8">
          <header className="mb-14 flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow mb-4">Release history</p>
              <h1 className="mb-3 text-4xl font-semibold tracking-[-0.035em] text-[#f0f0f4] sm:text-5xl">
                Changelog
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-[#9a9ca6] sm:text-base">
                Every notable release, feature, and fix shipped in MCP Code.
              </p>
            </div>
            <a
              href={SITE_CONFIG.releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.03] px-4 py-2 text-xs font-medium text-[#e5e7eb] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
            >
              GitHub Releases
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </header>

          <ol className="relative space-y-12 border-l border-white/[0.08] pl-6 sm:pl-10">
            {CHANGELOG_ENTRIES.map((entry, index) => (
              <li key={entry.version} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[29px] top-2 h-2.5 w-2.5 rounded-full border sm:-left-[45px] ${
                    index === 0
                      ? "border-emerald-300 bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]"
                      : "border-white/[0.25] bg-[#0d0e12]"
                  }`}
                />
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h2 className="font-mono text-xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
                      v{entry.version}
                    </h2>
                    <time dateTime={entry.date} className="text-xs text-[#7d808c]">
                      {formatDate(entry.date)}
                    </time>
                    {index === 0 && (
                      <span className="rounded-full border border-emerald-400/25 bg-emerald-500/[0.12] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
                        Latest
                      </span>
                    )}
                  </div>
                  <a
                    href={`${SITE_CONFIG.releasesUrl}/tag/${entry.tag}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#9496a0] transition-colors hover:text-[#f0f0f4]"
                  >
                    Release assets
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div className="surface-card space-y-5 p-5 sm:p-6">
                  {entry.sections.map((section) => (
                    <div key={section.label} className="space-y-2.5">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${BADGE_STYLES[section.label]}`}
                      >
                        {section.label}
                      </span>
                      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#c7c9d1] marker:text-[#55586a]">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </main>
      <Footer />
    </div>
  );
}
