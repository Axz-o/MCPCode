"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Menu,
  X,
  ArrowUpRight,
  Download,
  ChevronDown,
  ArrowRight,
  BookOpen,
  Newspaper,
  Terminal,
  ShieldCheck,
  Star,
  Laptop,
} from "lucide-react";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { DownloadButton } from "./DownloadButton";
import type { GuideMeta, NewsMeta } from "@/lib/content";

interface NavbarClientProps {
  guides: GuideMeta[];
  news: NewsMeta[];
}

type DropdownKind = "guides" | "news" | null;

export function NavbarClient({ guides, news }: NavbarClientProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<DropdownKind>(null);
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openDropdown = (kind: DropdownKind) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpenMenu(kind);
  };

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpenMenu(null), 130);
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/" || pathname === "";
    return pathname?.startsWith(href);
  };

  const latestGuide = guides[0];
  const latestNews = news[0];
  const release = useGitHubRelease();

  return (
    <motion.header
      initial={prefersReduced ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-x-0 top-0 z-50 px-3 pt-3 md:px-5"
    >
      <div
        ref={navRef}
        className={`relative mx-auto flex h-12 max-w-6xl items-center justify-between gap-3 rounded-2xl border px-3 transition-[background-color,border-color,box-shadow] duration-200 md:px-3.5 ${
          scrolled || mobileOpen
            ? "border-white/[0.13] bg-[#0b0c0f]/92 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
            : "border-white/[0.08] bg-[#101217]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_12px_36px_rgba(0,0,0,0.34)] backdrop-blur-xl"
        }`}
        onMouseLeave={scheduleClose}
      >
        {/* Brand: real Aurora squircle app icon */}
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <img
            src={withBasePath("/app-icon.png")}
            alt="MCP Code"
            width={28}
            height={28}
            className="w-7 h-7 rounded-lg object-cover shadow-[0_2px_10px_rgba(0,0,0,0.45)] group-hover:scale-105 transition-transform duration-150"
          />
          <span className="text-sm font-semibold text-[#f0f0f4] tracking-tight">
            {SITE_CONFIG.name}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[#a8aab4] leading-none">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
            {release.tag ?? SITE_CONFIG.releaseTag}
          </span>
        </Link>

        {/* Desktop pill navigation */}
        <nav
          aria-label="Primary"
          className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-0.5 rounded-full border border-white/[0.09] bg-black/20 p-1 shadow-inner md:flex"
        >
          <Link
            href="/"
            onMouseEnter={() => setOpenMenu(null)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
              isActive("/")
                ? "bg-white/[0.1] text-[#f0f0f4]"
                : "text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.06]"
            }`}
          >
            Overview
          </Link>

          <button
            type="button"
            onMouseEnter={() => openDropdown("guides")}
            onClick={() => openDropdown("guides")}
            aria-expanded={openMenu === "guides"}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
              openMenu === "guides" || isActive("/guides/")
                ? "bg-white/[0.1] text-[#f0f0f4]"
                : "text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.06]"
            }`}
          >
            Guides
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                openMenu === "guides" ? "rotate-180" : ""
              }`}
            />
          </button>

          <button
            type="button"
            onMouseEnter={() => openDropdown("news")}
            onClick={() => openDropdown("news")}
            aria-expanded={openMenu === "news"}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
              openMenu === "news" || isActive("/news/")
                ? "bg-white/[0.1] text-[#f0f0f4]"
                : "text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.06]"
            }`}
          >
            News
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                openMenu === "news" ? "rotate-180" : ""
              }`}
            />
          </button>

          <Link
            href="/#download"
            onMouseEnter={() => setOpenMenu(null)}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.06] transition-colors"
          >
            Download
          </Link>

          <a
            href={SITE_CONFIG.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            onMouseEnter={() => setOpenMenu(null)}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.06] transition-colors"
          >
            GitHub
            <ArrowUpRight className="w-3 h-3 opacity-60" />
          </a>
        </nav>

        {/* Desktop CTA */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          {release.stars !== null && <a
            href={SITE_CONFIG.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.1] bg-white/[0.025] hover:bg-white/[0.06] hover:border-white/[0.16] active:scale-[0.98] text-[#d1d5db] hover:text-[#f2f3f7] text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
          >
            <Star className="w-3.5 h-3.5 text-amber-300/90" aria-hidden="true" />
            <span>Star</span>
            <span className="text-[11px] text-[#9598a4] pl-0.5 tabular-nums">{release.stars}</span>
          </a>}
          <DownloadButton label="Download" compact />
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 text-[#9496a0] hover:text-[#f0f0f4] rounded-lg bg-white/[0.04] border border-white/[0.08]"
          aria-label="Toggle navigation"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={16} /> : <Menu size={16} />}
        </button>

        {/* Aurora-native mega dropdown */}
        <AnimatePresence>
          {openMenu && (
            <motion.div
              key={openMenu}
              onMouseEnter={() => openDropdown(openMenu)}
              onMouseLeave={scheduleClose}
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.985 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="origin-top absolute left-1/2 top-[calc(100%+10px)] hidden w-[560px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#111319]/98 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_28px_80px_rgba(0,0,0,0.88)] backdrop-blur-2xl md:block"
            >
              {openMenu === "guides" && (
                <div>
                  <div className="px-4 py-2.5 bg-[#0f1116] border-b border-white/[0.07] flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-[#9496a0]">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Setup & Troubleshooting Guides
                    </span>
                    <Link
                      href="/guides/"
                      onClick={() => setOpenMenu(null)}
                      className="inline-flex items-center gap-1 font-medium text-[#f0f0f4] hover:text-white transition-colors"
                    >
                      All guides
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="p-2.5 space-y-1">
                    {latestGuide && <Link href={`/guides/${latestGuide.slug}/`} onClick={() => setOpenMenu(null)} className="flex items-center justify-between gap-4 rounded-xl px-3.5 py-3.5 bg-white/[0.045] hover:bg-white/[0.08] transition-colors group">
                      <span className="min-w-0"><strong className="block text-sm font-semibold text-[#f0f0f4]">{latestGuide.title}</strong><span className="block mt-1 text-xs text-[#a8aab4]">{latestGuide.readingTime} · Complete setup guide</span></span>
                      <ArrowRight className="w-4 h-4 shrink-0 text-[#9496a0] group-hover:translate-x-0.5 transition-transform" />
                    </Link>}
                    <div className="px-3.5 pt-3 pb-1 text-[11px] font-medium text-[#a8aab4]">Popular guides</div>
                    <div className="space-y-0.5">
                      {[
                        {
                          title: "Install on Chromebook",
                          desc: "Install the public .deb beta through ChromeOS Linux.",
                          href: "/guides/install-on-chromebook/",
                          Icon: Laptop,
                        },
                        {
                          title: "API Mode & Google Gemini",
                          desc: "Use OpenAI, Anthropic, xAI, and Gemini keys with workspace tools.",
                          href: "/guides/api-mode-providers/",
                          Icon: Terminal,
                        },
                        {
                          title: "Reviewing Diffs & Permissions",
                          desc: "Docked single-file Accept/Reject controls and project safety toggles.",
                          href: "/guides/reviewing-and-approving-diffs/",
                          Icon: ShieldCheck,
                        },
                        {
                          title: "Troubleshooting MCP & Tunnels",
                          desc: "Fix port 8765 conflicts, tunnel diagnostics, and update checks.",
                          href: "/guides/troubleshooting-mcp-and-tunnel/",
                          Icon: BookOpen,
                        },
                      ].map((row) => {
                        const RowIcon = row.Icon;
                        return (
                          <Link
                            key={row.title}
                            href={row.href}
                            onClick={() => setOpenMenu(null)}
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg hover:bg-white/[0.055] transition-colors"
                          >
                            <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center bg-white/[0.055] text-[#d1d5db]">
                              <RowIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[#f0f0f4] leading-snug mb-0.5">
                                {row.title}
                              </div>
                              <div className="text-xs text-[#a8aab4] leading-snug">
                                {row.desc}
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {openMenu === "news" && (
                <div>
                  <div className="px-4 py-2.5 bg-[#0f1116] border-b border-white/[0.07] flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-[#9496a0]">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      Release Notes & Announcements
                    </span>
                    <Link
                      href="/news/"
                      onClick={() => setOpenMenu(null)}
                      className="inline-flex items-center gap-1 font-medium text-[#f0f0f4] hover:text-white transition-colors"
                    >
                      All news
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="p-3.5 grid grid-cols-12 gap-3.5">
                    {latestNews && (
                      <Link
                        href={`/news/${latestNews.slug}/`}
                        onClick={() => setOpenMenu(null)}
                        className="col-span-5 rounded-xl border border-white/[0.09] bg-[#0d0e12] overflow-hidden flex flex-col justify-between group hover:border-white/[0.18] transition-colors"
                      >
                        <div className="relative h-28 overflow-hidden border-b border-white/[0.07]">
                          <img
                            src={withBasePath("/screenshots/mico-chat.png")}
                            alt={`MCP Code ${SITE_CONFIG.releaseTag}`}
                            className="w-full h-full object-cover object-top opacity-90 group-hover:scale-[1.03] transition-transform duration-300"
                          />
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#0d0e12]/90 border border-white/[0.12] text-[10px] font-medium text-sky-300">
                            {SITE_CONFIG.releaseTag}
                          </span>
                        </div>
                        <div className="p-3">
                          <div className="text-xs font-semibold text-[#f0f0f4] leading-snug mb-1 group-hover:text-white">
                            {latestNews.title}
                          </div>
                          <div className="text-[11px] text-[#7d808c]">
                            {latestNews.date}
                          </div>
                        </div>
                      </Link>
                    )}

                    <div className="col-span-7 flex flex-col justify-between gap-1">
                      {news.map((post) => (
                        <Link
                          key={post.slug}
                          href={`/news/${post.slug}/`}
                          onClick={() => setOpenMenu(null)}
                          className="flex items-start gap-3 p-2.5 rounded-xl border border-transparent hover:border-white/[0.08] hover:bg-[#191c24] transition-colors"
                        >
                          <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center border border-white/[0.09] bg-[#1a1d26] text-[#d1d5db]">
                            <Newspaper className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#f0f0f4] leading-snug mb-0.5">
                              {post.title}
                            </div>
                            <div className="text-[11px] text-[#8b8e98]">
                              {post.date}
                            </div>
                          </div>
                        </Link>
                      ))}

                      <a
                        href={SITE_CONFIG.releasesUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-start gap-3 p-2.5 rounded-xl border border-transparent hover:border-white/[0.08] hover:bg-[#191c24] transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center border border-white/[0.09] bg-[#1a1d26] text-[#d1d5db]">
                          <Download className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#f0f0f4] leading-snug mb-0.5">
                            GitHub Releases
                          </div>
                          <div className="text-[11px] text-[#8b8e98]">
                            Windows installers, Chromebook beta, and release history
                          </div>
                        </div>
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden mt-2 rounded-2xl border border-white/[0.1] bg-[#0d0e12]/96 px-4 py-4 shadow-[0_24px_60px_rgba(0,0,0,0.62)] backdrop-blur-2xl space-y-2"
          >
            {[
              { label: "Overview", href: "/" },
              { label: "Guides", href: "/guides/" },
              { label: "News", href: "/news/" },
              { label: "Download", href: "/#download" },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3 py-2.5 rounded-lg text-sm font-medium ${
                  isActive(item.href)
                    ? "bg-white/[0.08] text-[#f0f0f4]"
                    : "text-[#9496a0] hover:text-[#f0f0f4] hover:bg-white/[0.05]"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <DownloadButton label="Download for Windows" className="mt-2 w-full" />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
