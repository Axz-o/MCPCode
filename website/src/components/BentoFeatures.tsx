"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ShieldCheck,
  HardDrive,
  Cable,
  ArrowLeftRight,
  Check,
  X,
  FolderGit2,
  ArrowRight,
  RotateCcw,
  Globe,
  Server,
  Lock,
} from "lucide-react";
import { motionEase } from "@/lib/motion";
import { Reveal, SectionHeading, SpotlightCard } from "./ui/primitives";

type Decision = "pending" | "approved" | "rejected";
type Mode = "MCP" | "API";

const CONNECTION_PATH = [
  { Icon: Globe, title: "ChatGPT", detail: "Your existing web session", tone: "text-[#d1d5db]" },
  { Icon: Lock, title: "Secure Tunnel", detail: "Encrypted HTTPS /mcp endpoint", tone: "text-[#a9b4fb]" },
  { Icon: Server, title: "Local MCP", detail: "127.0.0.1:8765/mcp", tone: "text-emerald-300" },
  { Icon: FolderGit2, title: "Your project", detail: "Stays on your disk", tone: "text-emerald-300" },
] as const;

const PERMISSIONS = [
  { label: "Read files", state: "Allowed", on: true },
  { label: "Edit files", state: "Needs approval", on: true },
  { label: "Delete files", state: "Off", on: false },
] as const;

const MODE_COPY: Record<Mode, { title: string; body: string; points: string[] }> = {
  MCP: {
    title: "MCP mode",
    body: "Mico routes your prompt through Local MCP and Secure Tunnel to the ChatGPT session you already use.",
    points: ["No API key required", "Works with your ChatGPT plan", "Same approval queue"],
  },
  API: {
    title: "API mode",
    body: "Mico talks to a provider directly with your own key, with model and reasoning effort controls in the composer.",
    points: ["Bring your own key", "Pick the model per task", "Same approval queue"],
  },
};

function CardLabel({
  Icon,
  children,
  accent = false,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={`mb-4 inline-flex items-center gap-2 text-xs font-medium ${
        accent ? "text-emerald-300" : "text-[#a4a7b0]"
      }`}
    >
      <span
        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
          accent
            ? "border-emerald-400/25 bg-emerald-400/[0.08]"
            : "border-white/[0.09] bg-white/[0.04] text-[#e5e7eb]"
        }`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      {children}
    </div>
  );
}

export function BentoFeatures() {
  const [mode, setMode] = useState<Mode>("MCP");
  const [decision, setDecision] = useState<Decision>("pending");
  const prefersReduced = useReducedMotion();

  const swap = {
    initial: prefersReduced ? (false as const) : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 },
    transition: { duration: 0.2, ease: motionEase },
  };

  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="relative bg-[#0d0e12] py-20 md:py-28"
    >
      <div className="hairline absolute inset-x-0 top-0" aria-hidden="true" />
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHeading
          id="features-heading"
          eyebrow="What it is"
          title={
            <>
              AI gets context.
              <br />
              <span className="text-[#7d808c]">You keep the final say.</span>
            </>
          }
          description="MCP Code sits between your repository and the model. It hands over structured, scoped access to the project you choose, and nothing reaches disk without your decision."
          className="mb-12 md:mb-14"
        />

        <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-12">
          {/* Approval-gated writes */}
          <Reveal className="md:col-span-7">
            <SpotlightCard className="flex h-full flex-col justify-between gap-7 p-6 sm:p-7">
              <div>
                <CardLabel Icon={ShieldCheck} accent>
                  Approval-gated writes
                </CardLabel>
                <h3 className="mb-2 text-xl font-semibold tracking-[-0.02em] text-[#f0f0f4] sm:text-2xl">
                  Review every diff before it touches disk
                </h3>
                <p className="max-w-lg text-sm leading-relaxed text-[#9a9ca6]">
                  Proposed edits wait in Approvals. Accept or reject them file by file.
                  Try it on the sample change below.
                </p>
              </div>

              <div className="inset-panel overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5 text-xs">
                  <span className="truncate font-mono text-[#d1d5db]">
                    ui/src/aurora/<span className="text-[#f0f0f4]">AuroraTooltip.tsx</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono">
                    <span className="text-emerald-400">+2</span>
                    <span className="text-red-400">−1</span>
                  </span>
                </div>
                <pre className="overflow-x-auto px-0 py-2 font-mono text-[12px] leading-6">
                  <code className="block min-w-max">
                    <span className="block px-4 text-[#6b6e7a]">  const placement = usePlacement(anchor);</span>
                    <span className="block bg-red-500/[0.09] px-4 text-red-300/90">− const offset = 6;</span>
                    <span className="block bg-emerald-500/[0.09] px-4 text-emerald-300/90">+ const offset = 10;</span>
                    <span className="block bg-emerald-500/[0.09] px-4 text-emerald-300/90">+ const dismissDelayMs = 120;</span>
                  </code>
                </pre>
                <div
                  aria-live="polite"
                  className="flex min-h-[52px] items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2.5"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {decision === "pending" ? (
                      <motion.div key="pending" {...swap} className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
                        <span className="inline-flex items-center gap-2 text-xs text-amber-200/90">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                          Waiting for your decision
                        </span>
                        <span className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDecision("rejected")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#d1d5db] transition-colors hover:border-white/[0.2] hover:bg-white/[0.07]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => setDecision("approved")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-[#062014] transition-colors hover:bg-emerald-300"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Approve
                          </button>
                        </span>
                      </motion.div>
                    ) : (
                      <motion.div key={decision} {...swap} className="flex w-full items-center justify-between gap-3">
                        <span
                          className={`inline-flex items-center gap-2 text-xs font-medium ${
                            decision === "approved" ? "text-emerald-300" : "text-[#b4b7c2]"
                          }`}
                        >
                          {decision === "approved" ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {decision === "approved"
                            ? "Approved. The change is written to disk."
                            : "Rejected. The file is untouched."}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDecision("pending")}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[#8a8d98] transition-colors hover:bg-white/[0.05] hover:text-[#f0f0f4]"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Reset
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </SpotlightCard>
          </Reveal>

          {/* Connection path */}
          <Reveal delay={0.06} className="md:col-span-5">
            <SpotlightCard className="flex h-full flex-col justify-between gap-7 p-6 sm:p-7">
              <div>
                <CardLabel Icon={Cable}>Local MCP and Secure Tunnel</CardLabel>
                <h3 className="mb-2 text-xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
                  One visible path to your project
                </h3>
                <p className="text-sm leading-relaxed text-[#9a9ca6]">
                  ChatGPT reaches your workspace through an encrypted tunnel to a server
                  bound to localhost. You can see and stop every hop.
                </p>
              </div>

              <ol className="relative space-y-2">
                <svg
                  aria-hidden="true"
                  className="absolute left-[19px] top-5 h-[calc(100%-40px)] w-px overflow-visible"
                  preserveAspectRatio="none"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="100%"
                    stroke="rgba(110, 231, 183, 0.45)"
                    strokeWidth="1"
                    className="dash-travel"
                  />
                </svg>
                {CONNECTION_PATH.map(({ Icon, title, detail, tone }) => (
                  <li key={title} className="relative flex items-center gap-3">
                    <span className="relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0a0b0e]">
                      <Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <span className="whitespace-nowrap text-[13px] font-medium text-[#f0f0f4]">{title}</span>
                      <span className="font-mono text-[11px] text-[#7d808c] sm:truncate">{detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </SpotlightCard>
          </Reveal>

          {/* Local-first */}
          <Reveal delay={0.04} className="md:col-span-5">
            <SpotlightCard className="flex h-full flex-col justify-between gap-7 p-6 sm:p-7">
              <div>
                <CardLabel Icon={HardDrive}>Local-first</CardLabel>
                <h3 className="mb-2 text-xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
                  Your code stays on your disk
                </h3>
                <p className="text-sm leading-relaxed text-[#9a9ca6]">
                  Projects, permissions, chat history and the record of applied changes
                  live in your local workspace. Access is set per project.
                </p>
              </div>

              <div className="inset-panel divide-y divide-white/[0.06]">
                <div className="flex items-center gap-2 px-4 py-2.5 font-mono text-[11px] text-[#8a8d98]">
                  <FolderGit2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  D:\Projects\sample-workspace
                </div>
                {PERMISSIONS.map((item) => (
                  <div key={item.label} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <span className="text-[#d1d5db]">{item.label}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        item.on ? "text-emerald-300" : "text-[#7d808c]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${item.on ? "bg-emerald-400" : "bg-[#55586a]"}`}
                      />
                      {item.state}
                    </span>
                  </div>
                ))}
              </div>
            </SpotlightCard>
          </Reveal>

          {/* MCP / API switch */}
          <Reveal delay={0.1} className="md:col-span-7">
            <SpotlightCard className="flex h-full flex-col justify-between gap-7 p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <CardLabel Icon={ArrowLeftRight}>Two ways to run a task</CardLabel>
                  <h3 className="mb-2 text-xl font-semibold tracking-[-0.02em] text-[#f0f0f4]">
                    Switch between MCP and API in the same project
                  </h3>
                  <p className="max-w-md text-sm leading-relaxed text-[#9a9ca6]">
                    Use the ChatGPT plan you already have, or your own provider key.
                    The project, history and approvals stay the same.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Connection mode"
                  className="relative inline-flex shrink-0 items-center self-start rounded-full border border-white/[0.09] bg-[#0a0b0e] p-1"
                >
                  {(["MCP", "API"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={mode === item}
                      onClick={() => setMode(item)}
                      className={`relative z-10 rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                        mode === item ? "font-semibold text-[#0d0e12]" : "text-[#9496a0] hover:text-[#f0f0f4]"
                      }`}
                    >
                      {mode === item && (
                        <motion.span
                          layoutId="bento-mode-pill"
                          transition={
                            prefersReduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }
                          }
                          className="absolute inset-0 -z-10 rounded-full bg-[#f0f0f4]"
                        />
                      )}
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div className="inset-panel p-4 sm:p-5" aria-live="polite">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={mode} {...swap}>
                    <p className="text-sm leading-relaxed text-[#b4b7c2]">
                      <span className="font-semibold text-[#f0f0f4]">{MODE_COPY[mode].title}.</span>{" "}
                      {MODE_COPY[mode].body}
                    </p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {MODE_COPY[mode].points.map((point) => (
                        <li
                          key={point}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-[#c5c7ce]"
                        >
                          <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                </AnimatePresence>
                <Link
                  href={mode === "MCP" ? "/guides/connect-chatgpt/" : "/guides/api-mode-providers/"}
                  className="group mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#f0f0f4]"
                >
                  {mode === "MCP" ? "Connect to ChatGPT guide" : "API mode guide"}
                  <ArrowRight
                    className="h-3.5 w-3.5 text-[#9496a0] transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </SpotlightCard>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
