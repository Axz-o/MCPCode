"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, Check, BookOpen, Download, FileText } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { motionEase } from "@/lib/motion";
import { formatBytes, useGitHubRelease, type ReleaseInfo } from "@/lib/useGitHubRelease";
import { DownloadButton } from "./DownloadButton";
import { Reveal, SectionHeading } from "./ui/primitives";

type PlatformId = "windows" | "chromeos" | "macos";

function WindowsLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M2 3.5h9.5v9.5H2V3.5zm10.5 0H22v9.5h-9.5V3.5zM2 14h9.5v9.5H2V14zm10.5 0H22v9.5h-9.5V14z" />
    </svg>
  );
}

function AppleLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

function LinuxLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2c-2.3 0-3.8 1.6-3.8 4.1 0 1 .2 1.9.4 2.7-.9 1.2-2.4 3.3-2.4 5.7 0 2.1.8 3.7 2 4.7-.5.3-.9.7-.9 1.2 0 .9 1.3 1.6 3 1.6.9 0 1.7-.2 2.2-.5.5.3 1.3.5 2.2.5 1.7 0 3-.7 3-1.6 0-.5-.4-.9-.9-1.2 1.2-1 2-2.6 2-4.7 0-2.4-1.5-4.5-2.4-5.7.2-.8.4-1.7.4-2.7C15.8 3.6 14.3 2 12 2zm-1.4 4.1c.4 0 .7.4.7.9s-.3.9-.7.9-.7-.4-.7-.9.3-.9.7-.9zm2.8 0c.4 0 .7.4.7.9s-.3.9-.7.9-.7-.4-.7-.9.3-.9.7-.9zM12 8.7c.9 0 1.7.5 1.7.9 0 .4-.8 1-1.7 1s-1.7-.6-1.7-1c0-.4.8-.9 1.7-.9zm0 3.2c1.8 0 3.2 1.8 3.2 4.1 0 1.7-.7 3-1.7 3.6-.4-.2-.9-.3-1.5-.3s-1.1.1-1.5.3c-1-.6-1.7-1.9-1.7-3.6 0-2.3 1.4-4.1 3.2-4.1z" />
    </svg>
  );
}

interface PlatformConfig {
  id: PlatformId;
  name: string;
  osRequirement: string;
  available: boolean;
  statusLabel: string;
  glow: string;
  Icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
  guideHref: string;
  guideLabel: string;
}

const PLATFORMS: PlatformConfig[] = [
  {
    id: "windows",
    name: "Windows",
    osRequirement: "Windows 11, 64-bit",
    available: true,
    statusLabel: "Stable",
    glow: "rgba(96, 165, 250, 0.16)",
    Icon: WindowsLogo,
    highlights: [
      "Desktop app with the Aurora interface",
      "Bundled Local MCP server on port 8765",
      "Secure Tunnel diagnostics and ChatGPT pairing",
      "Signed updates verified inside the app",
    ],
    guideHref: "/guides/connect-chatgpt/",
    guideLabel: "Setup guide",
  },
  {
    id: "chromeos",
    name: "Chromebook",
    osRequirement: "ChromeOS Linux, Intel or AMD x64",
    available: true,
    statusLabel: "Public beta",
    glow: "rgba(52, 211, 153, 0.14)",
    Icon: LinuxLogo,
    highlights: [
      "Native .deb package for ChromeOS Linux",
      "AppImage included as an alternative",
      "Local MCP, Secure Tunnel and Approvals",
      "Beta build, feedback welcome on GitHub",
    ],
    guideHref: "/guides/install-on-chromebook/",
    guideLabel: "Chromebook install guide",
  },
  {
    id: "macos",
    name: "macOS",
    osRequirement: "No build has been published",
    available: false,
    statusLabel: "Not available",
    glow: "rgba(167, 139, 250, 0.08)",
    Icon: AppleLogo,
    highlights: [],
    guideHref: "/guides/connect-chatgpt/",
    guideLabel: "Setup guide",
  },
];

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(parsed);
}

function windowsMeta(release: ReleaseInfo): string {
  if (release.isDirectAsset) {
    return [release.tag, release.filename, formatBytes(release.sizeBytes), formatDate(release.publishedAt)]
      .filter(Boolean)
      .join(" · ");
  }
  if (!release.checked) return "Checking the current Windows installer on GitHub…";
  if (release.rateLimited) return "GitHub is rate limiting requests right now. The releases page has every installer.";
  if (release.accessRestricted) return "Installers are in a private repository. GitHub access is required.";
  return "The installer could not be confirmed automatically. The releases page has every build.";
}

export function DownloadSection() {
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformId>("windows");
  const prefersReduced = useReducedMotion();
  const release = useGitHubRelease();

  const platform = PLATFORMS.find((p) => p.id === selectedPlatform) ?? PLATFORMS[0];
  const PlatformIcon = platform.Icon;

  // Linux packages come from the API when reachable, else from the pinned config.
  const linuxTag = release.linux?.tag ?? SITE_CONFIG.chromeOsBetaTag;
  const debUrl = release.linux ? release.linux.debUrl : SITE_CONFIG.chromeOsDebUrl;
  const appImageUrl = release.linux ? release.linux.appImageUrl : SITE_CONFIG.chromeOsAppImageUrl;
  const linuxReleaseUrl = release.linux?.releaseUrl ?? SITE_CONFIG.chromeOsReleaseUrl;
  const debSize = formatBytes(release.linux?.debSizeBytes);

  const statusTag =
    release.tag ?? (release.checked ? SITE_CONFIG.releaseTag : "Checking releases…");
  const statusLive = platform.available && (platform.id === "chromeos" || release.isDirectAsset);

  return (
    <section
      id="download"
      aria-labelledby="download-heading"
      className="grain relative scroll-mt-20 overflow-hidden bg-[#0d0e12] py-20 md:py-28"
    >
      <div className="hairline absolute inset-x-0 top-0" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="ambient left-1/2 top-24 h-[380px] w-[720px] -translate-x-1/2"
        style={{ background: "rgba(139, 156, 249, 0.1)" }}
      />

      <div className="relative z-10 mx-auto max-w-5xl px-5 md:px-8">
        <SectionHeading
          id="download-heading"
          align="center"
          eyebrow="Get started"
          title="Download MCP Code"
          description="Install the app, pick a project folder, and pair it with ChatGPT. The setup guide walks through it in a few minutes."
          className="mb-9"
        />

        <Reveal className="mb-8 flex flex-col items-center gap-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1 font-mono text-[11px] text-[#d1d5db]">
            {release.isDirectAsset ? (
              <span className="live-dot" aria-hidden="true" />
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-[#8b8e98]" aria-hidden="true" />
            )}
            Latest release {statusTag}
          </span>

          <div
            role="group"
            aria-label="Operating system"
            className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#0a0b0e] p-1"
          >
            {PLATFORMS.map((p) => {
              const Icon = p.Icon;
              const isSelected = selectedPlatform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedPlatform(p.id)}
                  className={`relative z-10 inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium transition-colors sm:px-5 sm:text-sm ${
                    isSelected ? "font-semibold text-[#0d0e12]" : "text-[#9496a0] hover:text-[#f0f0f4]"
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="download-os-pill"
                      transition={
                        prefersReduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }
                      }
                      className="absolute inset-0 -z-10 rounded-full bg-[#f0f0f4]"
                    />
                  )}
                  <Icon className="h-4 w-4" />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </Reveal>

        <Reveal delay={0.06}>
          <div className="relative rounded-[22px] bg-gradient-to-b from-white/[0.18] via-white/[0.06] to-white/[0.02] p-px shadow-[0_40px_100px_-30px_rgba(0,0,0,0.9)]">
            <div className="overflow-hidden rounded-[21px] bg-[#101217]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={platform.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: motionEase }}
                  className="grid grid-cols-1 md:grid-cols-12"
                >
                  <div
                    className="flex flex-col justify-between gap-8 border-b border-white/[0.07] p-6 sm:p-9 md:col-span-7 md:border-b-0 md:border-r"
                    style={{
                      backgroundImage: `radial-gradient(520px circle at 0% 0%, ${platform.glow}, transparent 62%)`,
                    }}
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/[0.12] bg-white/[0.05] text-[#f0f0f4] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                        <PlatformIcon className="h-7 w-7" />
                      </div>
                      <div>
                        <div className="mb-1 flex flex-wrap items-center gap-2.5">
                          <h3 className="text-2xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
                            {platform.name}
                          </h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              statusLive
                                ? "border-emerald-400/25 bg-emerald-500/[0.12] text-emerald-300"
                                : "border-white/[0.1] bg-white/[0.05] text-[#9496a0]"
                            }`}
                          >
                            {platform.id === "windows" && !release.isDirectAsset
                              ? release.checked
                                ? "See releases"
                                : "Checking…"
                              : platform.statusLabel}
                          </span>
                        </div>
                        <p className="text-sm text-[#9496a0]">{platform.osRequirement}</p>
                      </div>
                    </div>

                    {platform.id === "windows" && (
                      <div className="space-y-4">
                        <DownloadButton label="Download for Windows" />
                        <p className="font-mono text-[11px] leading-relaxed text-[#8a8d98]">
                          {windowsMeta(release)}
                        </p>
                      </div>
                    )}

                    {platform.id === "chromeos" && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                          {debUrl && (
                            <a
                              href={debUrl}
                              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#f0f0f4] px-6 py-3 text-sm font-semibold text-[#0d0e12] shadow-[0_0_24px_rgba(255,255,255,0.14)] transition-colors hover:bg-white"
                            >
                              <Download className="h-4 w-4" aria-hidden="true" />
                              Download .deb
                            </a>
                          )}
                          {appImageUrl && (
                            <a
                              href={appImageUrl}
                              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-5 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
                            >
                              AppImage
                            </a>
                          )}
                          {!debUrl && !appImageUrl && (
                            <a
                              href={linuxReleaseUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#f0f0f4] px-6 py-3 text-sm font-semibold text-[#0d0e12] transition-colors hover:bg-white"
                            >
                              View release
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        <p className="font-mono text-[11px] leading-relaxed text-[#8a8d98]">
                          {[linuxTag, ".deb recommended", debSize, "public prerelease"].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    )}

                    {platform.id === "macos" && (
                      <div className="space-y-4">
                        <p className="max-w-md text-sm leading-relaxed text-[#9496a0]">
                          There is no macOS build yet, and no release date has been announced.
                          Watch the repository to hear about new platforms.
                        </p>
                        <a
                          href={SITE_CONFIG.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-5 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
                        >
                          Follow on GitHub
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#9496a0]" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col justify-between gap-7 bg-[#0c0d11] p-6 sm:p-9 md:col-span-5">
                    {platform.highlights.length > 0 ? (
                      <div>
                        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6f727c]">
                          Included
                        </p>
                        <ul className="space-y-3">
                          {platform.highlights.map((item) => (
                            <li key={item} className="flex items-start gap-2.5 text-sm text-[#b4b7c2]">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div>
                        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6f727c]">
                          Available today
                        </p>
                        <p className="text-sm leading-relaxed text-[#b4b7c2]">
                          MCP Code currently ships for Windows 11 and, as a public beta, for
                          Chromebooks with Linux enabled.
                        </p>
                      </div>
                    )}

                    <Link
                      href={platform.guideHref}
                      className="group inline-flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.18] hover:bg-white/[0.06]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-[#9496a0]" aria-hidden="true" />
                        {platform.guideLabel}
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-[#9496a0] transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.1} className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-[#9496a0]">
          <Link href="/changelog/" className="inline-flex items-center gap-1.5 transition-colors hover:text-[#f0f0f4]">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Changelog
          </Link>
          <Link href="/news/mcp-code-v0-3-0/" className="transition-colors hover:text-[#f0f0f4]">
            Release notes
          </Link>
          <a
            href={SITE_CONFIG.releasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-[#f0f0f4]"
          >
            All releases on GitHub
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
          <a
            href={`${SITE_CONFIG.repoUrl}/blob/main/LICENSE`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-[#f0f0f4]"
          >
            MIT licensed
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
        </Reveal>
      </div>
    </section>
  );
}
