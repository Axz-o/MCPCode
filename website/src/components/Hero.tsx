"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import { BookOpen, Lock, CheckCircle2, Cpu, Star, ArrowRight } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { AuroraHeroFrame } from "./AuroraHeroFrame";
import { DownloadButton } from "./DownloadButton";
import { MicoMascot } from "./MicoMascot";

export function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const release = useGitHubRelease();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });

  const windowY = useTransform(scrollYProgress, [0, 0.7], [0, 20]);
  const windowScale = useTransform(scrollYProgress, [0, 0.7], [1, 0.98]);

  return (
    <section
      ref={ref}
      className="relative pt-28 pb-14 md:pt-36 md:pb-20 overflow-hidden bg-[#0b0c0f]"
    >
      {/* Subtle architectural dot matrix */}
      <div
        className="absolute inset-0 pointer-events-none opacity-80"
        style={{
          backgroundImage:
            "radial-gradient(circle, rgba(255,255,255,0.032) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      {/* Restrained monochrome top spotlight */}
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[840px] h-[340px] pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 62% 58% at 50% 0%, rgba(255,255,255,0.06) 0%, transparent 72%)",
        }}
      />

      <div className="relative z-10 max-w-5xl mx-auto px-5 md:px-8 text-center flex flex-col items-center">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
          className="inline-flex items-center gap-2.5 px-1.5 py-1 rounded-full border border-white/[0.1] bg-[#12141a]/90 mb-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_24px_rgba(0,0,0,0.35)]"
        >
          <span className="px-2.5 py-0.5 rounded-full bg-[#f2f3f7] text-[#0b0c0f] text-[10px] font-semibold tracking-[0.06em] uppercase tabular-nums">
            Latest
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-[#b8bac4] pr-2.5 tabular-nums">
            {release.tag ?? SITE_CONFIG.releaseTag} · Windows 11 + Chromebook beta
          </span>
        </motion.div>

        <motion.h1
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.04, ease: [0.23, 1, 0.32, 1] }}
          className="text-[2.65rem] sm:text-6xl md:text-[4.5rem] font-semibold text-[#f2f3f7] tracking-[-0.045em] leading-[0.98] mb-5 max-w-4xl text-balance"
        >
          <span className="inline-flex items-center justify-center gap-3 sm:gap-4">
            <span translate="no">MCP Code</span>
            <span className="inline-flex translate-y-0.5 items-center justify-center align-middle">
              <MicoMascot
                size={52}
                state="default"
                label="Mico"
                interactiveCycle
              />
            </span>
          </span>
          <span className="mt-2 block text-[#8b8e9a]">Your code. Your control.</span>
        </motion.h1>

        <motion.p
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.23, 1, 0.32, 1] }}
          className="text-[15px] sm:text-lg text-[#9fa2ae] max-w-xl mx-auto leading-relaxed mb-8 text-pretty"
        >
          Stop copying source code into ChatGPT. Connect your local project, keep it
          read-only by default, and approve every proposed edit in a readable diff.
        </motion.p>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.12, ease: [0.23, 1, 0.32, 1] }}
          className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 w-full sm:w-auto mb-7"
        >
          <DownloadButton label={`Download ${release.tag ?? SITE_CONFIG.releaseTag}`} />
          <Link
            href="/guides/connect-chatgpt/"
            className="group inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-white/[0.11] bg-white/[0.025] hover:bg-white/[0.06] hover:border-white/[0.18] active:scale-[0.98] text-[#f2f3f7] text-sm font-medium transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
          >
            <BookOpen className="w-4 h-4 text-[#9598a4]" aria-hidden="true" />
            <span>Connect to ChatGPT</span>
            <ArrowRight
              className="h-3.5 w-3.5 text-[#7c7f8a] transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
          {release.stars !== null && (
            <a
              href={SITE_CONFIG.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-white/[0.11] bg-white/[0.025] hover:bg-white/[0.06] hover:border-white/[0.18] active:scale-[0.98] text-[#f2f3f7] text-sm font-medium transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
            >
              <Star className="w-3.5 h-3.5 text-amber-300/90" aria-hidden="true" />
              <span>Star on GitHub</span>
              <span className="text-xs text-[#9598a4] tabular-nums">{release.stars}</span>
            </a>
          )}
        </motion.div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.16 }}
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] sm:text-xs text-[#888b96] mb-10"
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-400/85" aria-hidden="true" />
            Read-only by default
          </span>
          <span className="hidden sm:inline-block h-3 w-px bg-white/[0.1]" aria-hidden="true" />
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/85" aria-hidden="true" />
            Every file edit needs approval
          </span>
          <span className="hidden sm:inline-block h-3 w-px bg-white/[0.1]" aria-hidden="true" />
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-emerald-400/85" aria-hidden="true" />
            Windows 11 + Chromebook beta
          </span>
        </motion.div>
      </div>

      {/* Main visual: interactive TSX replica of MCP Code */}
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 md:px-8">
        <div
          aria-hidden="true"
          className="absolute -inset-6 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 68% 50% at 50% 42%, rgba(255, 255, 255, 0.055) 0%, transparent 72%)",
            filter: "blur(32px)",
          }}
        />

        <motion.div
          style={prefersReduced ? undefined : { y: windowY, scale: windowScale }}
          className="relative rounded-2xl p-[1px] bg-gradient-to-b from-white/[0.2] via-white/[0.07] to-white/[0.02] shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
        >
          <div className="rounded-[15px] overflow-hidden h-[520px] sm:h-[580px] md:h-[640px] bg-[#0e0f13]">
            <AuroraHeroFrame />
          </div>
        </motion.div>
        <p className="mt-3.5 text-center text-xs text-[#7c7f8b]">
          Interactive 1:1 preview of MCP Code. Click through Chats, Approvals, Settings, or ? → Replay introduction.
        </p>
      </div>
    </section>
  );
}
