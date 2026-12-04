"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { SITE_CONFIG } from "@/lib/site";
import { DownloadButton } from "./DownloadButton";

type FooterLink = { label: string; href: string; external?: boolean };

const GROUPS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "/" },
      { label: "How it works", href: "/#workflow" },
      { label: "Download", href: "/#download" },
      { label: "Changelog", href: "/changelog/" },
      { label: "News", href: "/news/" },
    ],
  },
  {
    title: "Guides",
    links: [
      { label: "All guides", href: "/guides/" },
      { label: "Connect to ChatGPT", href: "/guides/connect-chatgpt/" },
      { label: "Install on Chromebook", href: "/guides/install-on-chromebook/" },
      { label: "Use your own API key", href: "/guides/api-mode-providers/" },
      { label: "Review changes", href: "/guides/reviewing-and-approving-diffs/" },
      { label: "Troubleshooting", href: "/guides/troubleshooting-mcp-and-tunnel/" },
    ],
  },
  {
    title: "GitHub",
    links: [
      { label: "Source code", href: SITE_CONFIG.repoUrl, external: true },
      { label: "Windows releases", href: SITE_CONFIG.releasesUrl, external: true },
      { label: "Chromebook beta", href: SITE_CONFIG.chromeOsReleaseUrl, external: true },
      { label: "Report an issue", href: `${SITE_CONFIG.repoUrl}/issues`, external: true },
    ],
  },
];

export function Footer() {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 80, damping: 26, mass: 0.4 });
  const y = useTransform(smooth, [0, 1], ["60%", "0%"]);
  const opacity = useTransform(smooth, [0, 0.6], [0, 1]);

  return (
    <footer className="bg-black">
      <div className="mx-auto max-w-6xl px-6 md:px-8">
        {/* Closing line */}
        <div className="flex flex-col items-start justify-between gap-8 border-t border-white/[0.1] py-20 md:flex-row md:items-end md:py-28">
          <h2 className="max-w-xl text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-[#f5f5f7] sm:text-5xl md:text-6xl">
            Try it on your next change.
          </h2>
          <div className="flex items-center gap-6">
            <DownloadButton label="Download" />
            <Link href="/guides/connect-chatgpt/" className="text-[17px] text-[#2997ff] underline-offset-4 hover:underline">
              Setup guide
            </Link>
          </div>
        </div>

        {/* Links */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 pb-20 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <p className="text-[15px] font-semibold text-[#f5f5f7]">{SITE_CONFIG.name}</p>
            <p className="mt-2 max-w-[220px] text-[15px] leading-relaxed text-[#86868b]">
              AI suggests. You approve. Your code stays on your computer.
            </p>
          </div>
          {GROUPS.map((g) => (
            <div key={g.title}>
              <p className="mb-4 text-[15px] font-semibold text-[#f5f5f7]">{g.title}</p>
              <ul className="space-y-3">
                {g.links.map((l) => (
                  <li key={l.label}>
                    {l.external ? (
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[15px] text-[#86868b] transition-colors hover:text-[#f5f5f7]"
                      >
                        {l.label}
                      </a>
                    ) : (
                      <Link href={l.href} className="text-[15px] text-[#86868b] transition-colors hover:text-[#f5f5f7]">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-white/[0.1] py-6 text-[13px] text-[#6e6e73] sm:flex-row">
          <span>© {new Date().getFullYear()} AX Labs</span>
          <span>{SITE_CONFIG.releaseTag}</span>
        </div>
      </div>

      {/* The one big moment: wordmark rising from the bottom edge */}
      <div ref={ref} className="relative h-[clamp(7rem,22vw,20rem)] overflow-hidden">
        <motion.p
          aria-hidden
          style={reduced ? undefined : { y, opacity }}
          className="absolute inset-x-0 bottom-[-0.18em] select-none whitespace-nowrap text-center text-[clamp(5rem,21vw,19rem)] font-semibold leading-none tracking-[-0.06em] text-[#1c1c1e]"
        >
          MCP Code
        </motion.p>
      </div>
    </footer>
  );
}
