"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ChevronDown, Menu, X, ArrowRight, Newspaper, BookOpen } from "lucide-react";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import { DownloadButton } from "./DownloadButton";
import type { GuideMeta, NewsMeta } from "@/lib/content";

interface NavbarClientProps {
  guides: GuideMeta[];
  news: NewsMeta[];
}

type MenuLink = { title: string; desc?: string; href: string };
type NavItem = { key: string; label: string; href?: string; links?: MenuLink[] };

const EASE = [0.22, 1, 0.36, 1] as const;

export function NavbarClient({ guides, news }: NavbarClientProps) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [dir, setDir] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [mobile, setMobile] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items: NavItem[] = [
    { key: "home", label: "Home", href: "/" },
    {
      key: "news",
      label: "News",
      links: [
        ...news.slice(0, 3).map((n) => ({ title: n.title, desc: n.date, href: `/news/${n.slug}/` })),
        { title: "All news", desc: "Release notes and announcements", href: "/news/" },
      ],
    },
    {
      key: "guides",
      label: "Guides",
      links: [
        ...guides.slice(0, 3).map((g) => ({ title: g.title, desc: g.readingTime, href: `/guides/${g.slug}/` })),
        { title: "All guides", desc: "Setup and troubleshooting", href: "/guides/" },
      ],
    },
    { key: "pricing", label: "Pricing", href: "/pricing/" },
  ];

  const order = items.map((i) => i.key);
  const active = items.find((i) => i.key === open && i.links);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const enter = (key: string, hasMenu: boolean) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setHovered(key);
    if (!hasMenu) {
      setOpen(null);
      return;
    }
    if (open && open !== key) setDir(order.indexOf(key) > order.indexOf(open) ? 1 : -1);
    else setDir(0);
    setOpen(key);
  };

  const leave = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setOpen(null);
      setHovered(null);
    }, 140);
  };

  const keepOpen = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 md:pt-4">
      <motion.div
        initial={{ maxWidth: 760 }}
        animate={{ maxWidth: scrolled ? 680 : 760 }}
        transition={{ duration: reduced ? 0 : 0.4, ease: EASE }}
        className={`relative flex h-11 w-full items-center justify-between gap-2 rounded-full border px-2 transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled
            ? "border-white/[0.10] bg-[#141414]/90 shadow-[0_16px_48px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
            : "border-white/[0.07] bg-[#181818]/70 backdrop-blur-xl"
        }`}
        onMouseLeave={leave}
      >
        <Link href="/" className="flex shrink-0 items-center gap-2 pl-1">
          <img src={withBasePath("/app-icon.png")} alt="" width={26} height={26} className="h-[22px] w-[22px] rounded-md" />
          <span className="text-[13px] font-semibold tracking-tight text-[#f2f2f2]">{SITE_CONFIG.name}</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center md:flex">
          {items.map((item) => {
            const hasMenu = !!item.links;
            const isHover = hovered === item.key;
            const inner = (
              <>
                {isHover && (
                  <motion.span
                    layoutId="nav-hover-pill"
                    className="absolute inset-0 rounded-full bg-white/[0.07]"
                    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{item.label}</span>
                {hasMenu && (
                  <motion.span
                    className="relative"
                    animate={{ rotate: open === item.key ? 180 : 0 }}
                    transition={{ duration: 0.2, ease: EASE }}
                  >
                    <ChevronDown className="h-3 w-3 opacity-50" />
                  </motion.span>
                )}
              </>
            );
            const cls = `relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors ${
              isHover || open === item.key ? "text-[#f2f2f2]" : "text-[#a3a3a3]"
            }`;
            return hasMenu ? (
              <button
                key={item.key}
                type="button"
                className={cls}
                aria-expanded={open === item.key}
                onMouseEnter={() => enter(item.key, true)}
                onFocus={() => enter(item.key, true)}
                onClick={() => setOpen(open === item.key ? null : item.key)}
              >
                {inner}
              </button>
            ) : (
              <Link
                key={item.key}
                href={item.href!}
                className={cls}
                onMouseEnter={() => enter(item.key, false)}
                onFocus={() => enter(item.key, false)}
              >
                {inner}
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 md:block">
          <DownloadButton label="Download" compact />
        </div>

        <button
          type="button"
          className="rounded-full p-2 text-[#a3a3a3] md:hidden"
          aria-label="Toggle navigation"
          aria-expanded={mobile}
          onClick={() => setMobile((v) => !v)}
        >
          {mobile ? <X size={18} /> : <Menu size={18} />}
        </button>

        {/* One shared panel that morphs between menus */}
        <AnimatePresence>
          {active && (
            <motion.div
              key="panel"
              onMouseEnter={keepOpen}
              onMouseLeave={leave}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.22, ease: EASE }}
              style={{ transformOrigin: "top center", x: "-50%" }}
              className="absolute left-1/2 top-[calc(100%+10px)] hidden w-[440px] md:block"
            >
              <motion.div
                layout
                transition={{ duration: reduced ? 0 : 0.3, ease: EASE }}
                className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#161616]/95 p-2 shadow-[0_24px_70px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
              >
                <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                  <motion.ul
                    key={active.key}
                    custom={dir}
                    initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 36 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, x: dir * -36 }}
                    transition={{ duration: 0.26, ease: EASE }}
                    className="space-y-0.5"
                  >
                    {active.links!.map((l) => (
                      <li key={l.href + l.title}>
                        <Link
                          href={l.href}
                          onClick={() => setOpen(null)}
                          className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.06]"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-[#cfcfcf]">
                            {active.key === "news" ? <Newspaper className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-[#f2f2f2]">{l.title}</span>
                            {l.desc && <span className="block truncate text-xs text-[#8a8a8a]">{l.desc}</span>}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 -translate-x-1 text-[#8a8a8a] opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                        </Link>
                      </li>
                    ))}
                  </motion.ul>
                </AnimatePresence>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {mobile && (
          <motion.nav
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="absolute inset-x-3 top-[60px] rounded-2xl border border-white/[0.09] bg-[#141414]/95 p-3 backdrop-blur-2xl md:hidden"
          >
            {items.map((item) => (
              <Link
                key={item.key}
                href={item.href ?? item.links![item.links!.length - 1].href}
                onClick={() => setMobile(false)}
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-[#cfcfcf] hover:bg-white/[0.05]"
              >
                {item.label}
              </Link>
            ))}
            <DownloadButton label="Download" className="mt-2 w-full" />
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
