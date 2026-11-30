"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, Eye, HardDrive, ShieldCheck, Star } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { motionEase } from "@/lib/motion";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { AuroraHeroFrame } from "./AuroraHeroFrame";
import { DownloadButton } from "./DownloadButton";
import { MicoMascot } from "./MicoMascot";

const TRUST_POINTS = [
  { Icon: HardDrive, label: "Projects stay on your disk" },
  { Icon: Eye, label: "Read-only by default" },
  { Icon: ShieldCheck, label: "Every edit needs your approval" },
] as const;

export function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const release = useGitHubRelease();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });

  const windowY = useTransform(scrollYProgress, [0, 0.7], [0, 28]);
  const windowScale = useTransform(scrollYProgress, [0, 0.7], [1, 0.972]);
  const lightY = useTransform(scrollYProgress, [0, 1], [0, 120]);

  const tag = release.tag ?? SITE_CONFIG.releaseTag;
  const enter = (delay: number, y = 14) => ({
    initial: prefersReduced ? (false as const) : { opacity: 0, y },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay, ease: motionEase },
  });

  return (
    <section
      ref={ref}
      aria-labelledby="hero-heading"
      className="grain relative overflow-hidden bg-[#0d0e12] pb-16 pt-32 md:pb-24 md:pt-40"
    >
      {/* Background: masked grid, two slow light sources, top beam */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse 75% 55% at 50% 22%, #000 0%, transparent 72%)",
            WebkitMaskImage: "radial-gradient(ellipse 75% 55% at 50% 22%, #000 0%, transparent 72%)",
          }}
        />
        <motion.div style={prefersReduced ? undefined : { y: lightY }} className="absolute inset-0">
          <div
            className="ambient left-1/2 top-[-180px] h-[460px] w-[820px] -translate-x-1/2"
            style={{ background: "rgba(139, 156, 249, 0.2)" }}
          />
          <div
            className="ambient left-[8%] top-[240px] h-[320px] w-[420px]"
            style={{ background: "rgba(52, 211, 153, 0.08)", animationDelay: "-6s" }}
          />
        </motion.div>
        <div
          className="absolute left-1/2 top-0 h-[420px] w-[900px] -translate-x-1/2"
          style={{
            background:
              "radial-gradient(ellipse 60% 55% at 50% 0%, rgba(255,255,255,0.09) 0%, transparent 70%)",
          }}
        />
      </div>

      <div className="relative z-10 mx-auto flex max-w-5xl flex-col items-center px-5 text-center md:px-8">
        <motion.div {...enter(0, 8)}>
          <Link
            href="/news/mcp-code-v0-3-0/"
            className="group mb-8 inline-flex items-center gap-2.5 rounded-full border border-white/[0.1] bg-white/[0.035] py-1.5 pl-1.5 pr-3 shadow-[0_10px_30px_rgba(0,0,0,0.3)] backdrop-blur transition-colors hover:border-white/[0.2] hover:bg-white/[0.06]"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/[0.12] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
              <span className="live-dot" aria-hidden="true" />
              {tag}
            </span>
            <span className="text-[11px] font-medium text-[#b4b7c2] sm:text-xs">
              Windows 11 and Chromebook beta
            </span>
            <ArrowRight
              aria-hidden="true"
              className="h-3 w-3 text-[#777a84] transition-transform group-hover:translate-x-0.5 group-hover:text-[#f0f0f4]"
            />
          </Link>
        </motion.div>

        <motion.h1
          id="hero-heading"
          {...enter(0.06)}
          className="mb-6 max-w-4xl text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.05em] text-[#f0f0f4] sm:text-6xl md:text-7xl lg:text-[5rem]"
        >
          <span className="inline-flex items-center justify-center gap-3 sm:gap-5">
            MCP Code
            <span className="inline-flex translate-y-0.5 items-center justify-center align-middle drop-shadow-[0_8px_28px_rgba(139,156,249,0.35)]">
              <MicoMascot size={56} state="default" label="Mico" />
            </span>
          </span>
          <span className="mt-2 block bg-gradient-to-b from-[#b9bcc8] to-[#6d707c] bg-clip-text text-transparent">
            Your code. Your control.
          </span>
        </motion.h1>

        <motion.p
          {...enter(0.12, 10)}
          className="mx-auto mb-9 max-w-2xl text-base leading-relaxed text-[#a4a7b0] sm:text-lg"
        >
          The local workspace for AI coding. Connect a project on your disk to ChatGPT,
          keep it read-only by default, and approve every proposed edit as a readable diff
          before anything is written.
        </motion.p>

        <motion.div
          {...enter(0.18, 8)}
          className="mb-6 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center"
        >
          <DownloadButton label={`Download ${tag}`} />
          <Link
            href="/guides/connect-chatgpt/"
            className="group inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-6 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.22] hover:bg-white/[0.07]"
          >
            See how it connects
            <ArrowRight
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[#8a8d98] transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        </motion.div>

        <motion.div
          {...enter(0.22, 6)}
          className="mb-12 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#7d808c]"
        >
          <span>Free and open source</span>
          <span aria-hidden="true" className="h-3 w-px bg-white/[0.12]" />
          <a
            href={SITE_CONFIG.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-1.5 text-[#a4a7b0] transition-colors hover:text-[#f0f0f4]"
          >
            <Star aria-hidden="true" className="h-3.5 w-3.5 text-amber-300/90" />
            {release.stars !== null ? `${release.stars} on GitHub` : "Source on GitHub"}
            <ArrowUpRight
              aria-hidden="true"
              className="h-3 w-3 opacity-50 transition-opacity group-hover:opacity-100"
            />
          </a>
        </motion.div>

        <motion.ul
          {...enter(0.26, 6)}
          className="mb-14 flex flex-col items-center gap-3 text-xs text-[#9a9ca6] sm:flex-row sm:gap-0 sm:text-[13px]"
        >
          {TRUST_POINTS.map(({ Icon, label }, index) => (
            <li key={label} className="inline-flex items-center">
              {index > 0 && (
                <span aria-hidden="true" className="mx-5 hidden h-3.5 w-px bg-white/[0.12] sm:block" />
              )}
              <span className="inline-flex items-center gap-2">
                <Icon aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400/85" />
                {label}
              </span>
            </li>
          ))}
        </motion.ul>
      </div>

      {/* Product: the interactive replica of the desktop app */}
      <motion.div
        {...enter(0.32, 28)}
        className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 md:px-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-6 -top-10 bottom-0"
          style={{
            background:
              "radial-gradient(ellipse 62% 52% at 50% 38%, rgba(118, 136, 245, 0.2) 0%, transparent 72%)",
            filter: "blur(40px)",
          }}
        />

        <motion.div
          style={prefersReduced ? undefined : { y: windowY, scale: windowScale }}
          className="relative rounded-[18px] bg-gradient-to-b from-white/[0.24] via-white/[0.07] to-white/[0.02] p-px shadow-[0_40px_110px_-20px_rgba(0,0,0,0.9),0_0_0_1px_rgba(0,0,0,0.4)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-16 -top-px h-px bg-gradient-to-r from-transparent via-white/60 to-transparent"
          />
          <div className="overflow-hidden rounded-[17px] bg-[#0d0e12]">
            <AuroraHeroFrame />
          </div>
        </motion.div>

        <p className="mt-10 text-center text-xs leading-relaxed text-[#7d808c]">
          <span className="mr-2 inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#a4a7b0]">
            Live demo
          </span>
          This is the real interface running on sample data. Open Chats, Approvals or Settings.
        </p>
      </motion.div>
    </section>
  );
}
