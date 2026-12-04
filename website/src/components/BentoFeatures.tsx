"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { SpotlightCard } from "./SpotlightCard";

const EASE = [0.22, 1, 0.36, 1] as const;

export function BentoFeatures() {
  const [mode, setMode] = useState<"MCP" | "API">("MCP");
  const [approved, setApproved] = useState(false);
  const reduced = useReducedMotion();

  return (
    <section className="bg-black py-28 md:py-40">
      <div className="mx-auto max-w-6xl px-6 md:px-8">
        <div className="mx-auto mb-20 max-w-2xl text-center">
          <h2 className="text-4xl font-semibold tracking-[-0.035em] text-[#f5f5f7] sm:text-5xl md:text-6xl">
            Built around your approval.
          </h2>
          <p className="mt-5 text-lg text-[#86868b] sm:text-xl">
            Your project stays on your computer. AI only suggests changes.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <SpotlightCard className="md:col-span-7">
            <div className="flex h-full flex-col justify-between gap-10 p-8 sm:p-10">
              <div>
                <h3 className="text-2xl font-semibold tracking-tight text-[#f5f5f7] sm:text-[28px]">Nothing is written until you say so.</h3>
                <p className="mt-3 text-[17px] leading-relaxed text-[#a1a1a6]">Every edit waits for you. Approve a file and it lands on disk.</p>
              </div>
              <div className="space-y-2 text-[15px]">
                <div className="flex items-center justify-between rounded-2xl bg-[#2c2c2e] px-4 py-3">
                  <span className="text-[#f5f5f7]">AuroraTooltip.tsx</span>
                  <span className="text-[#30d158]">Approved</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-[#2c2c2e] px-4 py-3">
                  <span className="text-[#f5f5f7]">aurora.css</span>
                  <AnimatePresence mode="wait" initial={false}>
                    {approved ? (
                      <motion.button
                        key="done"
                        type="button"
                        onClick={() => setApproved(false)}
                        initial={reduced ? false : { opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ type: "spring", stiffness: 500, damping: 30 }}
                        className="text-[#30d158]"
                      >
                        Approved
                      </motion.button>
                    ) : (
                      <motion.button
                        key="pending"
                        type="button"
                        onClick={() => setApproved(true)}
                        whileTap={{ scale: 0.94 }}
                        exit={{ opacity: 0 }}
                        className="rounded-full bg-[#0a84ff] px-4 py-1 text-[15px] font-medium text-white"
                      >
                        Approve
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard className="md:col-span-5" delay={0.06}>
            <div className="p-8 sm:p-10">
              <h3 className="text-2xl font-semibold tracking-tight text-[#f5f5f7] sm:text-[28px]">Use the plan you already pay for.</h3>
              <p className="mt-3 text-[17px] leading-relaxed text-[#a1a1a6]">
                Connect an eligible ChatGPT workspace, or use your own OpenAI, Anthropic, xAI, or Google API key.
              </p>
            </div>
          </SpotlightCard>

          <SpotlightCard className="md:col-span-5" delay={0.1}>
            <div className="p-8 sm:p-10">
              <h3 className="text-2xl font-semibold tracking-tight text-[#f5f5f7] sm:text-[28px]">Your code stays home.</h3>
              <p className="mt-3 text-[17px] leading-relaxed text-[#a1a1a6]">
                Project files, permissions and chat history stay in your local workspace. New projects start read-only.
              </p>
            </div>
          </SpotlightCard>

          <SpotlightCard className="md:col-span-7" delay={0.14}>
            <div className="flex h-full flex-col justify-between gap-8 p-8 sm:p-10">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                <h3 className="text-2xl font-semibold tracking-tight text-[#f5f5f7] sm:text-[28px]">Switch engines anytime.</h3>
                <div className="relative inline-flex shrink-0 self-start rounded-full bg-[#2c2c2e] p-1">
                  {(["MCP", "API"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`relative z-10 rounded-full px-5 py-1.5 text-[15px] font-medium transition-colors ${mode === m ? "text-black" : "text-[#a1a1a6]"}`}
                    >
                      {mode === m && (
                        <motion.span
                          layoutId="bento-mode-pill"
                          transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 35 }}
                          className="absolute inset-0 -z-10 rounded-full bg-[#f5f5f7]"
                        />
                      )}
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <AnimatePresence mode="wait">
                  <motion.p
                    key={mode}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE }}
                    className="text-[17px] leading-relaxed text-[#a1a1a6]"
                  >
                    {mode === "MCP"
                      ? "Quick Setup connects the project you choose to ChatGPT through the MCP Code Gateway."
                      : "API uses your own key, with model and reasoning controls right in Mico."}
                  </motion.p>
                </AnimatePresence>
                <Link href="/guides/connect-chatgpt/" className="mt-4 inline-block text-[17px] text-[#2997ff] underline-offset-4 hover:underline">
                  Setup guide
                </Link>
              </div>
            </div>
          </SpotlightCard>
        </div>
      </div>
    </section>
  );
}
