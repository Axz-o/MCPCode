"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ShieldCheck,
  HardDrive,
  Cable,
  ArrowLeftRight,
  Lock,
  FolderGit2,
  ArrowRight,
  RotateCcw,
} from "lucide-react";

const CONNECTION_GROUPS = [
  {
    group: "MCP Mode",
    items: [
      { name: "ChatGPT Web (MCP)", meta: "Paired session" },
      { name: "Local MCP", meta: "127.0.0.1:8765" },
      { name: "Secure Tunnel", meta: "Encrypted HTTPS" },
    ],
  },
  {
    group: "Direct API",
    items: [
      { name: "OpenAI API", meta: "Your key" },
      { name: "Anthropic Claude", meta: "Your key" },
      { name: "Google Gemini", meta: "Your key" },
    ],
  },
] as const;

export function BentoFeatures() {
  const [mode, setMode] = useState<"MCP" | "API">("MCP");
  const [secondApproved, setSecondApproved] = useState(false);
  const prefersReduced = useReducedMotion();

  const fileCount = secondApproved ? 2 : 1;
  const totalAdd = secondApproved ? 61 : 34;
  const totalDel = secondApproved ? 20 : 14;

  return (
    <section className="py-16 md:py-24 border-t border-white/[0.07] bg-[#0b0c0f]">
      <div className="max-w-6xl mx-auto px-5 md:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 md:mb-12">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#f2f3f7] tracking-[-0.03em] mb-3 text-balance">
              What MCP Code does
            </h2>
            <p className="text-sm sm:text-base text-[#9598a4] leading-relaxed text-pretty">
              Your repository stays on disk while ChatGPT and API models get structured,
              approval-gated access.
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

        {/* Architectural hairline-divided grid */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#101217] surface-specular overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Cell 1 (wide): Interactive approval-gated writes */}
          <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-6 border-b border-white/[0.07] md:border-r">
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  Approval-gated writes
                </span>
                <span className="font-mono text-[11px] text-[#5c5f6b] tabular-nums">
                  Fig 01
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-[#f2f3f7] tracking-[-0.015em] mb-2">
                Review every diff before disk changes
              </h3>
              <p className="text-sm text-[#9598a4] leading-relaxed">
                Edits wait in Approvals until you accept them. Approved files appear
                immediately in the message&apos;s applied changes card.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#f2f3f7] tabular-nums">
                  {fileCount} {fileCount === 1 ? "changed file" : "changed files"}
                </span>
                <span className="font-mono flex items-center gap-2 tabular-nums">
                  <span className="text-emerald-400">+{totalAdd}</span>
                  <span className="text-red-400">−{totalDel}</span>
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-mono py-2 px-3 rounded-lg bg-[#151820] border border-white/[0.06]">
                <span className="text-[#e5e7eb] truncate min-w-0">
                  AuroraTooltip.tsx{" "}
                  <span className="text-[#7c7f8a]">· ui/src/aurora</span>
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
                    <span className="text-[#e5e7eb] truncate min-w-0">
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
                      aurora.css <span className="text-[#7c7f8a]">(pending)</span>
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

          {/* Cell 2: Structured Connections & AI Integrations Matrix */}
          <div className="md:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-6 border-b border-white/[0.07]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#9598a4]">
                  <Cable className="w-4 h-4 text-[#f2f3f7]" aria-hidden="true" />
                  Flexible connections
                </span>
                <span className="font-mono text-[11px] text-[#5c5f6b] tabular-nums">
                  Fig 02
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-[#f2f3f7] tracking-[-0.015em] mb-2">
                Use the AI plan you already have
              </h3>
              <p className="text-sm text-[#9598a4] leading-relaxed">
                Pair ChatGPT Web via Local MCP and Secure Tunnel, or use your own
                OpenAI, Anthropic, or Gemini key for direct API tasks.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] divide-y divide-white/[0.06]">
              {CONNECTION_GROUPS.map((group) => (
                <div key={group.group} className="p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#6d707c] mb-2">
                    {group.group}
                  </div>
                  <div className="space-y-1.5">
                    {group.items.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="inline-flex items-center gap-2 text-[#e5e7eb] font-medium">
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-emerald-400/80"
                            aria-hidden="true"
                          />
                          {item.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#7c7f8a]">
                          {item.meta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Cell 3: Stored on your computer */}
          <div className="md:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-6 border-b md:border-b-0 md:border-r border-white/[0.07]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#9598a4]">
                  <HardDrive className="w-4 h-4 text-[#f2f3f7]" aria-hidden="true" />
                  Local storage
                </span>
                <span className="font-mono text-[11px] text-[#5c5f6b] tabular-nums">
                  Fig 03
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-[#f2f3f7] tracking-[-0.015em] mb-2">
                Your code stays on your disk
              </h3>
              <p className="text-sm text-[#9598a4] leading-relaxed">
                Projects, read/edit/build permissions, chat history, and applied
                change records stay in your local workspace.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 space-y-2.5 text-xs font-mono">
              <div className="flex items-center justify-between text-[#e5e7eb]">
                <span className="inline-flex items-center gap-2">
                  <FolderGit2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span translate="no">127.0.0.1:8765/mcp</span>
                </span>
                <Lock className="w-3.5 h-3.5 text-[#7c7f8a]" aria-hidden="true" />
              </div>
              <div className="h-px bg-white/[0.06]" aria-hidden="true" />
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-md bg-[#151820] px-2 py-1.5 border border-white/[0.05]">
                  <span className="block text-[#7c7f8a]">read</span>
                  <span className="text-emerald-400">allow</span>
                </div>
                <div className="rounded-md bg-[#151820] px-2 py-1.5 border border-white/[0.05]">
                  <span className="block text-[#7c7f8a]">edit</span>
                  <span className="text-[#f2f3f7]">approval</span>
                </div>
                <div className="rounded-md bg-[#151820] px-2 py-1.5 border border-white/[0.05]">
                  <span className="block text-[#7c7f8a]">delete</span>
                  <span className="text-[#7c7f8a]">deny</span>
                </div>
              </div>
            </div>
          </div>

          {/* Cell 4 (wide): Animated MCP / API mode switch */}
          <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-[#9598a4]">
                    <ArrowLeftRight className="w-4 h-4 text-[#f2f3f7]" aria-hidden="true" />
                    Switch engines mid-project
                  </span>
                  <span className="font-mono text-[11px] text-[#5c5f6b] tabular-nums">
                    Fig 04
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-semibold text-[#f2f3f7] tracking-[-0.015em]">
                  Switch between MCP and API without losing context
                </h3>
              </div>

              <div className="inline-flex items-center p-1 rounded-full bg-[#0b0c0f] border border-white/[0.09] self-start shrink-0 relative">
                {(["MCP", "API"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setMode(item)}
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

            <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <AnimatePresence mode="wait">
                <motion.div
                  key={mode}
                  initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                  className="text-xs sm:text-sm text-[#b8bac4]"
                >
                  {mode === "MCP" ? (
                    <>
                      <span className="font-semibold text-[#f2f3f7]">MCP mode:</span>{" "}
                      Routes prompts from Mico through Local MCP and Secure Tunnel to
                      your paired ChatGPT Web session.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-[#f2f3f7]">API mode:</span>{" "}
                      Uses your configured OpenAI, Anthropic, or Gemini key with model
                      and reasoning effort controls directly in Mico.
                    </>
                  )}
                </motion.div>
              </AnimatePresence>

              <Link
                href="/guides/connect-chatgpt/"
                className="group inline-flex items-center gap-1.5 text-xs font-medium text-[#f2f3f7] hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1 py-0.5"
              >
                <span>Setup guide</span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[#9598a4] transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
