"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import { SITE_CONFIG } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { AuroraHeroFrame } from "./AuroraHeroFrame";
import { DownloadButton } from "./DownloadButton";

const EASE = [0.22, 1, 0.36, 1] as const;

export function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const release = useGitHubRelease();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 0.5], [0.94, 1]);

  const rise = (delay: number) => ({
    initial: reduced ? false : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay, ease: EASE },
  });

  return (
    <section ref={ref} className="relative bg-black pb-24 pt-36 md:pb-32 md:pt-44">
      <div className="mx-auto flex max-w-3xl flex-col items-center px-6 text-center">
        <motion.p {...rise(0)} className="mb-5 text-sm font-medium text-[#86868b]">
          {release.tag ?? SITE_CONFIG.releaseTag} for Windows 11 and Chromebook
        </motion.p>

        <motion.h1
          {...rise(0.06)}
          className="text-[3rem] font-semibold leading-[1.02] tracking-[-0.04em] text-[#f5f5f7] sm:text-7xl md:text-[5.5rem]"
        >
          Your code.
          <br />
          Your call.
        </motion.h1>

        <motion.p {...rise(0.12)} className="mt-6 max-w-xl text-lg leading-relaxed text-[#a1a1a6] sm:text-xl">
          Connect a local project to ChatGPT. Nothing changes on disk until you approve it.
        </motion.p>

        <motion.div {...rise(0.18)} className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
          <DownloadButton label="Download" />
          <Link
            href="/guides/connect-chatgpt/"
            className="text-[17px] text-[#2997ff] underline-offset-4 hover:underline"
          >
            See how it works
          </Link>
        </motion.div>
      </div>

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, delay: 0.3, ease: EASE }}
        className="mx-auto mt-20 max-w-6xl px-4 sm:px-6 md:mt-24"
      >
        <motion.div
          style={reduced ? undefined : { scale }}
          className="overflow-hidden rounded-[20px] border border-white/[0.08] shadow-[0_40px_120px_rgba(0,0,0,0.9)]"
        >
          <div className="h-[520px] sm:h-[600px] md:h-[680px]">
            <AuroraHeroFrame />
          </div>
        </motion.div>
        <p className="mt-4 text-center text-sm text-[#6e6e73]">
          A live preview of the app. Click around.
        </p>
      </motion.div>
    </section>
  );
}
