"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MessageSquare, FileDiff, ShieldCheck, ArrowRight, Check, ArrowUp } from "lucide-react";
import { motionEase } from "@/lib/motion";
import { Reveal, SectionHeading } from "./ui/primitives";

type StepId = "task" | "proposal" | "approval";

const WORKFLOW_STEPS: {
  id: StepId;
  step: string;
  title: string;
  subtitle: string;
  detail: string;
  stage: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "task",
    step: "01",
    title: "Ask Mico in your project",
    subtitle: "Send a task from the local chat workspace",
    detail:
      "Pick a local project and describe what you need. In MCP mode the request travels through Local MCP and Secure Tunnel to ChatGPT, with read access scoped to that folder.",
    stage: "Mico chat",
    icon: MessageSquare,
  },
  {
    id: "proposal",
    step: "02",
    title: "Review the proposed changes",
    subtitle: "Edits are staged. Nothing is written yet.",
    detail:
      "Instead of overwriting files, the model submits structured change proposals. You see every file path and the exact line delta before deciding what to keep.",
    stage: "Staged proposal",
    icon: FileDiff,
  },
  {
    id: "approval",
    step: "03",
    title: "Approve locally",
    subtitle: "Apply the files you accept, keep a record",
    detail:
      "Accept or reject each file in Approvals. Once applied, a summary card stays attached to that response in chat, so you can always see what changed and when.",
    stage: "Approvals",
    icon: ShieldCheck,
  },
];

const FILES = [
  { name: "AuroraTooltip.tsx", dir: "ui/src/aurora", add: 34, del: 14 },
  { name: "aurora.css", dir: "ui/src/aurora", add: 27, del: 6 },
] as const;

function FileRow({
  file,
  status,
}: {
  file: (typeof FILES)[number];
  status?: "pending" | "applied";
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#0a0b0e] px-3 py-2 font-mono text-xs">
      <span className="flex min-w-0 items-center gap-2">
        {status === "applied" && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />}
        {status === "pending" && (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
        )}
        <span className="truncate text-[#f0f0f4]">
          {file.name} <span className="text-[#7d808c]">· {file.dir}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-emerald-400">+{file.add}</span>
        <span className="text-red-400">−{file.del}</span>
      </span>
    </div>
  );
}

function TaskStage() {
  return (
    <div className="flex min-h-[300px] flex-col justify-between gap-5">
      <div className="space-y-4">
        <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.08] px-4 py-2.5 text-sm text-[#f0f0f4]">
          Tooltips close too quickly near the window edge. Can you fix the offset and add a short dismiss delay?
        </div>
        <div className="max-w-[90%] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#d1d5db]">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#f3f3f6] text-[9px] font-bold text-[#16161a]">
              M
            </span>
            Mico
            <span className="font-normal text-[#7d808c]">· reading 2 files</span>
          </div>
          <p className="text-sm leading-relaxed text-[#b4b7c2]">
            I looked at <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-[#e5e7eb]">AuroraTooltip.tsx</code> and
            the tooltip styles. I can raise the offset and add a 120 ms dismiss delay. I will stage the edits for your review.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0a0b0e] px-4 py-2.5">
        <span className="flex-1 text-sm text-[#5f626c]">Message Mico…</span>
        <span className="rounded-md border border-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-[#8a8d98]">MCP</span>
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#f0f0f4] text-[#0d0e12]">
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

function ProposalStage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[#f0f0f4]">Pending proposal from Mico</span>
        <span className="rounded-md border border-amber-400/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
          2 files waiting for approval
        </span>
      </div>
      <div className="space-y-2">
        {FILES.map((file) => (
          <FileRow key={file.name} file={file} status="pending" />
        ))}
      </div>
      <pre className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0a0b0e] py-3 font-mono text-[12px] leading-6">
        <code className="block min-w-max">
          <span className="block px-4 text-[#6b6e7a]">@@ ui/src/aurora/AuroraTooltip.tsx</span>
          <span className="block bg-red-500/[0.09] px-4 text-red-300/90">− const offset = 6;</span>
          <span className="block bg-emerald-500/[0.09] px-4 text-emerald-300/90">+ const offset = 10;</span>
          <span className="block bg-emerald-500/[0.09] px-4 text-emerald-300/90">+ const dismissDelayMs = 120;</span>
        </code>
      </pre>
      <p className="text-xs text-[#7d808c]">Nothing has been written to disk at this point.</p>
    </div>
  );
}

function ApprovalStage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#f0f0f4]">
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          2 changed files applied
        </span>
        <span className="flex items-center gap-2 font-mono text-xs">
          <span className="text-emerald-400">+61</span>
          <span className="text-red-400">−20</span>
        </span>
      </div>
      <div className="space-y-2">
        {FILES.map((file) => (
          <FileRow key={file.name} file={file} status="applied" />
        ))}
      </div>
      <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.05] px-4 py-3">
        <p className="text-xs font-medium text-emerald-200">Applied changes card</p>
        <p className="mt-1 text-xs leading-relaxed text-[#b4b7c2]">
          This summary stays under the response that produced it and is stored locally, so it
          survives restarts.
        </p>
      </div>
    </div>
  );
}

export function WorkflowSection() {
  const [active, setActive] = useState<StepId>("task");
  const prefersReduced = useReducedMotion();
  const activeIndex = WORKFLOW_STEPS.findIndex((item) => item.id === active);
  const activeStep = WORKFLOW_STEPS[activeIndex];

  return (
    <section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="relative scroll-mt-20 overflow-hidden bg-[#0b0c10] py-20 md:py-28"
    >
      <div className="hairline absolute inset-x-0 top-0" aria-hidden="true" />
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <SectionHeading
          id="workflow-heading"
          eyebrow="How it works"
          title="One clear loop from prompt to disk"
          description="Follow a single task: ask Mico, inspect what the model wants to change, and approve only the edits you want written."
          className="mb-12 md:mb-14"
        />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-10">
          {/* Steps with a progress rail */}
          <Reveal className="lg:col-span-5">
            <ol className="relative space-y-2.5">
              <span
                aria-hidden="true"
                className="absolute bottom-8 left-[27px] top-8 w-px bg-white/[0.08] sm:left-[31px]"
              />
              <motion.span
                aria-hidden="true"
                className="absolute left-[27px] top-8 w-px origin-top bg-gradient-to-b from-emerald-300 to-emerald-400/40 sm:left-[31px]"
                style={{ height: "calc(100% - 4rem)" }}
                initial={false}
                animate={{ scaleY: activeIndex / (WORKFLOW_STEPS.length - 1) }}
                transition={prefersReduced ? { duration: 0 } : { duration: 0.5, ease: motionEase }}
              />
              {WORKFLOW_STEPS.map((item, index) => {
                const Icon = item.icon;
                const selected = active === item.id;
                const done = index < activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActive(item.id)}
                      className={`relative w-full rounded-2xl border p-4 text-left transition-colors sm:p-5 ${
                        selected
                          ? "border-white/[0.14] bg-white/[0.045] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                          : "border-transparent hover:bg-white/[0.025]"
                      }`}
                    >
                      <span className="flex items-start gap-4">
                        <span
                          className={`relative z-10 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
                            selected
                              ? "border-emerald-300 bg-emerald-400 text-[#062014]"
                              : done
                                ? "border-emerald-400/50 bg-[#0b0c10] text-emerald-300"
                                : "border-white/[0.14] bg-[#0b0c10] text-[#7d808c]"
                          }`}
                        >
                          {done ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${selected ? "text-[#f0f0f4]" : "text-[#7d808c]"}`}
                              aria-hidden="true"
                            />
                            <span
                              className={`text-[15px] font-semibold tracking-[-0.01em] ${
                                selected ? "text-[#f0f0f4]" : "text-[#b4b7c2]"
                              }`}
                            >
                              {item.title}
                            </span>
                          </span>
                          <span className="mt-1 block text-xs text-[#8a8d98]">{item.subtitle}</span>
                          <AnimatePresence initial={false}>
                            {selected && (
                              <motion.span
                                key="detail"
                                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                                transition={{ duration: 0.28, ease: motionEase }}
                                className="block overflow-hidden"
                              >
                                <span className="block pt-3 text-sm leading-relaxed text-[#b4b7c2]">
                                  {item.detail}
                                </span>
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            <Link
              href="/guides/reviewing-and-approving-diffs/"
              className="group mt-6 inline-flex items-center gap-2 pl-4 text-sm font-medium text-[#f0f0f4] sm:pl-5"
            >
              Read the diff review guide
              <ArrowRight
                className="h-3.5 w-3.5 text-[#9496a0] transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </Reveal>

          {/* Stage */}
          <Reveal delay={0.08} className="lg:col-span-7">
            <div className="relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-8 rounded-[40px] opacity-70"
                style={{
                  background:
                    "radial-gradient(ellipse 60% 50% at 60% 30%, rgba(52, 211, 153, 0.09), transparent 70%)",
                  filter: "blur(30px)",
                }}
              />
              <div className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#101217] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_30px_80px_-30px_rgba(0,0,0,0.9)]">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-white/[0.02] px-4 py-3">
                  <span className="flex items-center gap-3">
                    <span className="flex gap-1.5" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                    </span>
                    <span className="font-mono text-[11px] text-[#8a8d98]">
                      {activeStep.step} / {activeStep.stage}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                    <span className="live-dot" aria-hidden="true" />
                    Approval-gated
                  </span>
                </div>

                <div className="min-h-[340px] p-5 sm:min-h-[360px] sm:p-7" aria-live="polite">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={active}
                      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                      transition={{ duration: 0.24, ease: motionEase }}
                      className="h-full min-h-[300px]"
                    >
                      {active === "task" && <TaskStage />}
                      {active === "proposal" && <ProposalStage />}
                      {active === "approval" && <ApprovalStage />}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
