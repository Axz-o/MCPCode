"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ShieldCheck,
  Lock,
  FolderGit2,
  ArrowRight,
  RotateCcw,
  Check,
} from "lucide-react";

const THREE_FACTS = [
  {
    index: "01",
    title: "Choose a project.",
    body: "Select a local repository folder. Read access stays scoped to that directory, edits require approval, and deletes stay denied by default.",
    meta: "read: allow · edit: approval · delete: deny",
  },
  {
    index: "02",
    title: "Work in ChatGPT.",
    body: "Pair ChatGPT Web over Local MCP and Secure Tunnel, or switch to your own OpenAI, Anthropic, or Gemini API key mid-project without losing context.",
    meta: "MCP 127.0.0.1:8765 · Direct API",
  },
  {
    index: "03",
    title: "Review changes before they reach disk.",
    body: "Proposed edits wait in Approvals with exact line deltas. Nothing writes to your repository until you accept each file.",
    meta: "Staged queue · Per-file diff",
  },
] as const;

const ROUTE_STEPS = {
  MCP: [
    { label: "ChatGPT Web", detail: "Paired session" },
    { label: "Secure Tunnel", detail: "Encrypted HTTPS" },
    { label: "Local MCP", detail: "127.0.0.1:8765" },
    { label: "Project", detail: "Scoped read" },
  ],
  API: [
    { label: "Mico Workspace", detail: "Local context" },
    { label: "Direct API", detail: "OpenAI · Claude · Gemini" },
    { label: "Your Key", detail: "Stored locally" },
    { label: "Project", detail: "Approval-gated" },
  ],
} as const;

export function BentoFeatures() {
  const [mode, setMode] = useState<"MCP" | "API">("MCP");
  const [secondApproved, setSecondApproved] = useState(false);
  const prefersReduced = useReducedMotion();

  const fileCount = secondApproved ? 2 : 1;
  const totalAdd = secondApproved ? 61 : 34;
  const totalDel = secondApproved ? 20 : 14;
  const activeRoute = ROUTE_STEPS[mode];

  return (
    <section className="py-16 md:py-24 border-t border-white/[0.07] bg-[#0b0c0f]">
      <div className="max-w-6xl mx-auto px-5 md:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 md:mb-12">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#f2f3f7] tracking-[-0.03em] mb-3 text-balance">
              What MCP Code does
            </h2>
            <p className="text-sm sm:text-base text-[#9598a4] leading-relaxed text-pretty">
              Your repository stays on your disk while ChatGPT and API models get
              structured, approval-gated access.
            </p>
          </div>
          <Link
            href="/guides/connect-chatgpt/"
            className="group inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#b8bac4] hover:text-[#f2f3f7] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded-md px-1 py-0.5"
          >
            <span>Architecture &amp; setup</span>
            <ArrowRight
              className="w-3.5 h-3.5 text-[#7c7f8a] transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>

        {/* Single architectural split: three concrete facts + one authentic desktop artifact */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#101217] surface-specular overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Three concrete facts */}
          <div className="lg:col-span-5 divide-y divide-white/[0.07] border-b lg:border-b-0 lg:border-r border-white/[0.07] flex flex-col justify-between">
            {THREE_FACTS.map((fact) => (
              <div key={fact.index} className="p-6 sm:p-7 flex-1 flex flex-col justify-center">
                <div className="flex items-baseline gap-3 mb-2">
                  <span className="font-mono text-[11px] font-medium text-[#6d707c] tabular-nums shrink-0">
                    {fact.index}
                  </span>
                  <h3 className="text-base sm:text-lg font-semibold text-[#f2f3f7] tracking-[-0.015em]">
                    {fact.title}
                  </h3>
                </div>
                <p className="text-sm text-[#9598a4] leading-relaxed pl-7 mb-2.5 text-pretty">
                  {fact.body}
                </p>
                <div className="pl-7 font-mono text-[11px] text-[#6d707c]">
                  {fact.meta}
                </div>
              </div>
            ))}
          </div>

          {/* Right: One authentic desktop/product artifact */}
          <div className="lg:col-span-7 p-5 sm:p-7 bg-[#0d0f13] flex flex-col justify-between gap-5">
            {/* Desktop workspace header bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex items-center gap-2 text-xs font-mono text-[#e5e7eb] truncate">
                  <FolderGit2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span translate="no">MCPCode</span>
                  <span className="text-[#5c5f6b]">·</span>
                  <span className="text-[#7c7f8a]" translate="no">127.0.0.1:8765/mcp</span>
                </span>
              </div>

              <div
                role="group"
                aria-label="Connection mode"
                className="inline-flex items-center p-1 rounded-full bg-[#101217] border border-white/[0.09] shrink-0 relative"
              >
                {(["MCP", "API"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setMode(item)}
                    aria-pressed={mode === item}
                    className={`relative px-3.5 py-1 rounded-full text-xs font-medium transition-colors z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      mode === item
                        ? "text-[#0b0c0f] font-semibold"
                        : "text-[#9598a4] hover:text-[#f2f3f7]"
                    }`}
                  >
                    {mode === item && (
                      <motion.span
                        layoutId="bento-mode-pill"
                        transition={
                          prefersReduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 460, damping: 34 }
                        }
                        className="absolute inset-0 rounded-full bg-[#f2f3f7] -z-10"
                      />
                    )}
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Live connection path + permission state */}
            <div className="rounded-xl border border-white/[0.08] bg-[#101217] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#7c7f8a]">
                <span>
                  {mode === "MCP" ? "ACTIVE BRIDGE ROUTE" : "DIRECT API ROUTE"}{" "}
                  <span className="text-[#5c5f6b]">· Simulated preview</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Read-only until approved
                </span>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={mode}
                  initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {activeRoute.map((node, i) => (
                    <div
                      key={node.label}
                      className="rounded-lg bg-[#0b0c0f] border border-white/[0.06] px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#5c5f6b] mb-1 tabular-nums">
                        <span>0{i + 1}</span>
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" aria-hidden="true" />
                      </div>
                      <div className="text-xs font-medium text-[#f2f3f7] truncate">
                        {node.label}
                      </div>
                      <div className="text-[11px] font-mono text-[#7c7f8a] truncate">
                        {node.detail}
                      </div>
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Interactive Approval-gated diff card */}
            <div className="rounded-xl border border-white/[0.08] bg-[#101217] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-[#f2f3f7] tabular-nums">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  {fileCount} {fileCount === 1 ? "changed file" : "changed files"} applied
                </span>
                <span className="font-mono flex items-center gap-2 tabular-nums">
                  <span className="text-emerald-400">+{totalAdd}</span>
                  <span className="text-red-400">−{totalDel}</span>
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-mono py-2 px-3 rounded-lg bg-[#151820] border border-white/[0.06]">
                <span className="text-[#e5e7eb] truncate min-w-0">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    AuroraTooltip.tsx{" "}
                    <span className="text-[#7c7f8a]">· ui/src/aurora</span>
                  </span>
                </span>
                <span className="shrink-0 ml-2 flex items-center gap-2 tabular-nums">
                  <span className="text-emerald-400">+34</span>
                  <span className="text-red-400">−14</span>
                </span>
              </div>

              <AnimatePresence mode="wait">
                {secondApproved ? (
                  <motion.div
                    key="approved-row"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                    className="flex items-center justify-between text-xs font-mono py-2 px-3 rounded-lg bg-[#151820] border border-emerald-500/25"
                  >
                    <span className="text-[#e5e7eb] truncate min-w-0 inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      aurora.css <span className="text-[#7c7f8a]">· ui/src/aurora</span>
                    </span>
                    <span className="shrink-0 ml-2 flex items-center gap-2.5 tabular-nums">
                      <span className="text-emerald-400">+27</span>
                      <span className="text-red-400">−6</span>
                      <button
                        type="button"
                        onClick={() => setSecondApproved(false)}
                        aria-label="Reset approval demo"
                        title="Reset demo"
                        className="text-[#7c7f8a] hover:text-[#f2f3f7] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded p-0.5"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  </motion.div>
                ) : (
                  <motion.div
                    key="pending-row"
                    initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                    className="flex items-center justify-between text-xs font-mono py-2 px-3 rounded-lg bg-[#151820]/70 border border-amber-400/20"
                  >
                    <span className="text-[#b8bac4] truncate min-w-0">
                      aurora.css <span className="text-[#7c7f8a]">(staged · not on disk)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSecondApproved(true)}
                      className="shrink-0 ml-2 px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-[0.97] border border-emerald-400/30 text-emerald-300 text-[11px] font-sans font-medium transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50"
                    >
                      Approve
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
