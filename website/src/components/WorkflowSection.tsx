"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  FolderGit2,
  MessageSquare,
  Cable,
  Layers,
  FileDiff,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Lock,
  Check,
  X,
  RotateCcw,
} from "lucide-react";
import { MicoMascot } from "./MicoMascot";
import { withBasePath } from "@/lib/site";

type SceneId =
  | "project"
  | "prompt"
  | "tunnel"
  | "staged"
  | "diff"
  | "approve"
  | "saved";

interface WorkflowScene {
  id: SceneId;
  step: string;
  title: string;
  subtitle: string;
  detail: string;
  micoState: "default" | "working";
  micoStatus: string;
  stageLabel: string;
  badgeText: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORKFLOW_SCENES: WorkflowScene[] = [
  {
    id: "project",
    step: "01",
    title: "Select a local project",
    subtitle: "Scope folder access and permissions on disk",
    detail:
      "Choose the repository folder Mico can read. Read access is scoped to that directory, file edits require approval, and deletes stay denied.",
    micoState: "default",
    micoStatus: "Mico · scoped",
    stageLabel: "Scene 01 · Project & Permissions",
    badgeText: "Read-only by default",
    icon: FolderGit2,
  },
  {
    id: "prompt",
    step: "02",
    title: "Ask Mico in your workspace",
    subtitle: "Write your task in MCP or Direct API mode",
    detail:
      "Describe the change you want in Mico. Keep your paired ChatGPT Web session in MCP mode, or switch to your own OpenAI, Anthropic, or Gemini key.",
    micoState: "working",
    micoStatus: "Mico · listening",
    stageLabel: "Scene 02 · Mico Prompt",
    badgeText: "MCP · API ready",
    icon: MessageSquare,
  },
  {
    id: "tunnel",
    step: "03",
    title: "ChatGPT → Secure Tunnel → Local MCP",
    subtitle: "Encrypted bridge reads only the selected folder",
    detail:
      "Your prompt routes through ChatGPT Web and Secure Tunnel to Local MCP on 127.0.0.1:8765. Only files inside the chosen project are readable.",
    micoState: "working",
    micoStatus: "Mico · tunneling",
    stageLabel: "Scene 03 · Bridge Architecture",
    badgeText: "127.0.0.1:8765/mcp",
    icon: Cable,
  },
  {
    id: "staged",
    step: "04",
    title: "Proposed edits are staged",
    subtitle: "0 bytes written to disk while queued",
    detail:
      "Instead of silently overwriting files, Mico submits structured change proposals into the Approvals queue with exact line counts.",
    micoState: "working",
    micoStatus: "Mico · staged",
    stageLabel: "Scene 04 · Staged Proposal Queue",
    badgeText: "0 bytes written",
    icon: Layers,
  },
  {
    id: "diff",
    step: "05",
    title: "Inspect a readable diff",
    subtitle: "Verify every added and removed line",
    detail:
      "Open any staged file to inspect exact line numbers, removals, and additions before deciding what enters your repository.",
    micoState: "default",
    micoStatus: "Mico · diff ready",
    stageLabel: "Scene 05 · Readable Diff",
    badgeText: "Line-by-line review",
    icon: FileDiff,
  },
  {
    id: "approve",
    step: "06",
    title: "Approve or reject per file",
    subtitle: "Accept only the changes you want",
    detail:
      "Approve AuroraTooltip.tsx and aurora.css individually—or reject a file—directly in Approvals. Unapproved files never touch disk.",
    micoState: "default",
    micoStatus: "Mico · waiting",
    stageLabel: "Scene 06 · Per-File Approval",
    badgeText: "Approval-gated",
    icon: ShieldCheck,
  },
  {
    id: "saved",
    step: "07",
    title: "Saved to disk with audit card",
    subtitle: "Persistent record under the Mico reply",
    detail:
      "Approved edits write to your local workspace and Mico attaches a permanent applied-changes card under that response in chat history.",
    micoState: "default",
    micoStatus: "Mico · saved",
    stageLabel: "Scene 07 · Applied on Disk",
    badgeText: "Verified on disk",
    icon: CheckCircle2,
  },
];

const DIFF_FILES = {
  "AuroraTooltip.tsx": {
    path: "ui/src/aurora/AuroraTooltip.tsx",
    add: 34,
    del: 14,
    lines: [
      { num: 32, type: "ctx" as const, text: "export function AuroraTooltip({ content, children }: Props) {" },
      { num: 33, type: "del" as const, text: "const offset = 6;" },
      { num: 34, type: "add" as const, text: "const offset = 10;" },
      { num: 35, type: "add" as const, text: "const dismissDelayMs = 120;" },
      { num: 36, type: "ctx" as const, text: "return <TooltipRoot sideOffset={offset}>{children}</TooltipRoot>;" },
    ],
  },
  "aurora.css": {
    path: "ui/src/aurora/aurora.css",
    add: 27,
    del: 6,
    lines: [
      { num: 114, type: "ctx" as const, text: ".aurora-applied-card {" },
      { num: 115, type: "del" as const, text: "border: 1px solid rgba(255, 255, 255, 0.14);" },
      { num: 116, type: "add" as const, text: "border: 1px solid rgba(255, 255, 255, 0.08);" },
      { num: 117, type: "add" as const, text: "transition: border-color 160ms cubic-bezier(0.23, 1, 0.32, 1);" },
      { num: 118, type: "ctx" as const, text: "}" },
    ],
  },
} as const;

export function WorkflowSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedProject, setSelectedProject] = useState<"MCPCode" | "next-landing">("MCPCode");
  const [engineMode, setEngineMode] = useState<"MCP" | "API">("MCP");
  const [diffFile, setDiffFile] = useState<keyof typeof DIFF_FILES>("AuroraTooltip.tsx");
  const [fileDecisions, setFileDecisions] = useState<{
    tooltip: "pending" | "approved" | "rejected";
    css: "pending" | "approved" | "rejected";
  }>({ tooltip: "approved", css: "pending" });

  const prefersReduced = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const sceneRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastScrollY = useRef(0);

  useEffect(() => {
    lastScrollY.current = window.scrollY;
    let rafId = 0;

    const updateFromScroll = () => {
      rafId = 0;
      const currentY = window.scrollY;
      if (Math.abs(currentY - lastScrollY.current) < 2) return;
      lastScrollY.current = currentY;

      const sectionEl = sectionRef.current;
      if (!sectionEl) return;
      const rect = sectionEl.getBoundingClientRect();
      if (rect.bottom < 120 || rect.top > window.innerHeight - 120) return;

      const targetY = window.innerHeight * 0.4;
      let closestIdx = 0;
      let closestDist = Infinity;

      sceneRefs.current.forEach((el, idx) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const center = r.top + r.height * 0.5;
        const dist = Math.abs(center - targetY);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = idx;
        }
      });

      setActiveIndex((prev) => (prev === closestIdx ? prev : closestIdx));
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const activeScene = WORKFLOW_SCENES[activeIndex] ?? WORKFLOW_SCENES[0];
  const progressPct = ((activeIndex + 1) / WORKFLOW_SCENES.length) * 100;

  const approvalItems = [
    {
      key: "tooltip" as const,
      file: "AuroraTooltip.tsx",
      dir: "ui/src/aurora",
      add: 34,
      del: 14,
      status: fileDecisions.tooltip,
    },
    {
      key: "css" as const,
      file: "aurora.css",
      dir: "ui/src/aurora",
      add: 27,
      del: 6,
      status: fileDecisions.css,
    },
  ];
  const approvedFiles = approvalItems.filter((item) => item.status === "approved");
  const unappliedFiles = approvalItems.filter((item) => item.status !== "approved");
  const approvedCount = approvedFiles.length;
  const appliedAdd = approvedFiles.reduce((sum, item) => sum + item.add, 0);
  const appliedDel = approvedFiles.reduce((sum, item) => sum + item.del, 0);

  return (
    <section
      ref={sectionRef}
      id="workflow"
      className="py-16 md:py-24 border-t border-white/[0.07] bg-[#0b0c0f] overflow-x-clip"
    >
      <div className="max-w-6xl mx-auto px-5 md:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 md:mb-14">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-semibold text-[#f2f3f7] tracking-[-0.03em] mb-3 text-balance">
              One clear loop from prompt to disk
            </h2>
            <p className="text-sm sm:text-base text-[#9598a4] leading-relaxed text-pretty">
              Scroll through all seven stages of a single task—from choosing a local
              project and routing through ChatGPT to inspecting the diff and approving
              what reaches disk.
            </p>
          </div>
          <div className="font-mono text-xs text-[#7c7f8a] tabular-nums shrink-0">
            Scene {activeScene.step} / 0{WORKFLOW_SCENES.length}
          </div>
        </div>

        {/* Mobile / tablet quick scene switcher */}
        <div className="lg:hidden mb-6">
          <div
            role="tablist"
            aria-label="Workflow scenes"
            className="flex items-center gap-1.5 overflow-x-auto pb-2"
          >
            {WORKFLOW_SCENES.map((scene, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveIndex(idx)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono tabular-nums border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                    selected
                      ? "bg-[#f2f3f7] text-[#0b0c0f] border-[#f2f3f7] font-semibold"
                      : "bg-[#101217] text-[#9598a4] border-white/[0.08] hover:text-[#f2f3f7]"
                  }`}
                >
                  {scene.step}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* Left: 7 scroll-driven narrative scenes */}
          <div className="lg:col-span-5 space-y-3 lg:space-y-6 lg:pb-24">
            {WORKFLOW_SCENES.map((scene, idx) => {
              const Icon = scene.icon;
              const selected = idx === activeIndex;
              const passed = idx < activeIndex;

              return (
                <button
                  key={scene.id}
                  ref={(el) => {
                    sceneRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-pressed={selected}
                  className={`relative w-full text-left rounded-xl p-4 sm:p-5 lg:py-6 border transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.995] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                    selected
                      ? "bg-[#151820] border-white/[0.18] surface-specular"
                      : passed
                      ? "bg-[#101217]/80 border-white/[0.08] hover:border-white/[0.14]"
                      : "bg-[#101217]/50 border-white/[0.06] hover:border-white/[0.12] hover:bg-[#13151b]"
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-3.5 bottom-3.5 w-[2px] rounded-full bg-[#f2f3f7]"
                    />
                  )}
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                        selected
                          ? "bg-white/[0.09] border-white/[0.18] text-[#f2f3f7]"
                          : passed
                          ? "bg-emerald-500/10 border-emerald-400/20 text-emerald-300"
                          : "bg-white/[0.03] border-white/[0.07] text-[#7c7f8a]"
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-[11px] font-medium text-[#7c7f8a] tabular-nums">
                          {scene.step}
                        </span>
                        <span
                          className={`text-sm font-semibold truncate ${
                            selected ? "text-[#f2f3f7]" : "text-[#c7c9d3]"
                          }`}
                        >
                          {scene.title}
                        </span>
                      </div>
                      <p className="text-xs text-[#8b8e9a] mb-1">{scene.subtitle}</p>
                      {selected && (
                        <p className="text-xs sm:text-sm text-[#b8bac4] leading-relaxed pt-1.5 text-pretty">
                          {scene.detail}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="pt-2">
              <Link
                href="/guides/connect-chatgpt/"
                className="group inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#f2f3f7] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1 py-0.5"
              >
                <span>Read the Connect to ChatGPT guide</span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[#9598a4] transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>

          {/* Right: Sticky interactive preview stage */}
          <div className="lg:col-span-7 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-white/[0.1] bg-[#101217] surface-specular overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
              {/* Progress hairline */}
              <div className="h-[2px] w-full bg-white/[0.05]">
                <div
                  className="h-full bg-[#f2f3f7] transition-[width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {/* Stage header with reacting Mico */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#12141a] border-b border-white/[0.07]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MicoMascot
                    size={26}
                    state={activeScene.micoState}
                    label={activeScene.micoStatus}
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-medium text-[#f2f3f7] truncate">
                      {activeScene.stageLabel}
                    </div>
                    <div className="font-mono text-[10px] text-[#7c7f8a]">
                      {activeScene.micoStatus}
                    </div>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  {activeScene.badgeText}
                </span>
              </div>

              {/* Interactive stage body */}
              <div className="min-h-[360px] sm:min-h-[410px] flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  {activeScene.id === "project" && (
                    <motion.div
                      key="project"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-5"
                    >
                      <div className="space-y-2">
                        <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#7c7f8a]">
                          Local projects
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {(
                            [
                              { id: "MCPCode", path: "D:\\Pulpit\\MCPCode", files: "142 files" },
                              { id: "next-landing", path: "D:\\Projects\\next-landing", files: "64 files" },
                            ] as const
                          ).map((proj) => {
                            const active = selectedProject === proj.id;
                            return (
                              <button
                                key={proj.id}
                                type="button"
                                onClick={() => setSelectedProject(proj.id)}
                                aria-pressed={active}
                                className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                                  active
                                    ? "bg-[#151820] border-white/[0.18]"
                                    : "bg-[#0b0c0f] border-white/[0.07] hover:border-white/[0.12]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#f2f3f7]">
                                    <FolderGit2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                                    {proj.id}
                                  </span>
                                  <span className="font-mono text-[10px] text-[#7c7f8a] tabular-nums">
                                    {proj.files}
                                  </span>
                                </div>
                                <div className="font-mono text-[11px] text-[#7c7f8a] truncate">
                                  {proj.path}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#e5e7eb]">
                            Scoped permissions · <span className="font-mono">{selectedProject}</span>
                          </span>
                          <Lock className="w-3.5 h-3.5 text-[#7c7f8a]" aria-hidden="true" />
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                          <div className="rounded-lg bg-[#151820] border border-white/[0.06] p-2.5">
                            <span className="block text-[10px] text-[#7c7f8a] mb-0.5">read</span>
                            <span className="text-emerald-400">allow</span>
                          </div>
                          <div className="rounded-lg bg-[#151820] border border-white/[0.06] p-2.5">
                            <span className="block text-[10px] text-[#7c7f8a] mb-0.5">edit</span>
                            <span className="text-[#f2f3f7]">approval</span>
                          </div>
                          <div className="rounded-lg bg-[#151820] border border-white/[0.06] p-2.5">
                            <span className="block text-[10px] text-[#7c7f8a] mb-0.5">delete</span>
                            <span className="text-[#7c7f8a]">deny</span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeScene.id === "prompt" && (
                    <motion.div
                      key="prompt"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-[#7c7f8a]">
                          Active engine in Mico
                        </span>
                        <div className="inline-flex items-center p-0.5 rounded-full bg-[#0b0c0f] border border-white/[0.09]">
                          {(["MCP", "API"] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setEngineMode(m)}
                              aria-pressed={engineMode === m}
                              className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                                engineMode === m
                                  ? "bg-[#f2f3f7] text-[#0b0c0f] font-semibold"
                                  : "text-[#9598a4] hover:text-[#f2f3f7]"
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 space-y-3">
                        <div className="text-[11px] font-mono text-[#7c7f8a]">
                          You → Mico ({selectedProject})
                        </div>
                        <p className="text-sm text-[#f2f3f7] leading-relaxed">
                          &ldquo;Polish the Aurora tooltip spacing and add the applied changes
                          card under Mico replies.&rdquo;
                        </p>
                        <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#7c7f8a]">
                          <span>
                            {engineMode === "MCP"
                              ? "Target: ChatGPT Web (paired session)"
                              : "Target: Direct API (OpenAI / Claude / Gemini)"}
                          </span>
                          <span className="text-emerald-400">Scoped to {selectedProject}</span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.07] overflow-hidden">
                        <Image
                          src={withBasePath("/screenshots/mico-chat.png")}
                          alt="Mico chat workspace in MCP Code"
                          width={1440}
                          height={900}
                          className="w-full h-44 object-cover object-top block"
                        />
                      </div>
                    </motion.div>
                  )}

                  {activeScene.id === "tunnel" && (
                    <motion.div
                      key="tunnel"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-4"
                    >
                      <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#7c7f8a]">
                        End-to-end request path
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          {
                            step: "01",
                            title: "ChatGPT Web",
                            meta: "Paired connector session",
                            note: "Sends tool calls only for the active task.",
                          },
                          {
                            step: "02",
                            title: "Secure Tunnel",
                            meta: "Encrypted HTTPS /mcp",
                            note: "Terminates cleanly into your local bridge.",
                          },
                          {
                            step: "03",
                            title: "Local MCP",
                            meta: "127.0.0.1:8765",
                            note: "Enforces project root & permission gates.",
                          },
                          {
                            step: "04",
                            title: selectedProject,
                            meta: "Local repository on disk",
                            note: "Reads scoped files; writes stay blocked.",
                          },
                        ].map((hop) => (
                          <div
                            key={hop.step}
                            className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-3.5"
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#6d707c] mb-1 tabular-nums">
                              <span>HOP {hop.step}</span>
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                            </div>
                            <div className="text-sm font-semibold text-[#f2f3f7]">{hop.title}</div>
                            <div className="text-[11px] font-mono text-emerald-400/90 mb-1.5">
                              {hop.meta}
                            </div>
                            <p className="text-xs text-[#9598a4]">{hop.note}</p>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {activeScene.id === "staged" && (
                    <motion.div
                      key="staged"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-4"
                    >
                      <div className="rounded-xl border border-white/[0.08] bg-[#151820] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-[#f2f3f7]">
                            Pending proposal from Mico
                          </span>
                          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-400/20">
                            0 bytes written to disk
                          </span>
                        </div>
                        <div className="space-y-2 text-xs font-mono">
                          <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#0b0c0f] border border-white/[0.06]">
                            <span className="text-[#f2f3f7] truncate min-w-0">
                              AuroraTooltip.tsx{" "}
                              <span className="text-[#7c7f8a]">· ui/src/aurora</span>
                            </span>
                            <span className="shrink-0 ml-3 flex items-center gap-2 tabular-nums">
                              <span className="text-emerald-400">+34</span>
                              <span className="text-red-400">−14</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#0b0c0f] border border-white/[0.06]">
                            <span className="text-[#f2f3f7] truncate min-w-0">
                              aurora.css{" "}
                              <span className="text-[#7c7f8a]">· ui/src/aurora</span>
                            </span>
                            <span className="shrink-0 ml-3 flex items-center gap-2 tabular-nums">
                              <span className="text-emerald-400">+27</span>
                              <span className="text-red-400">−6</span>
                            </span>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-[#9598a4] leading-relaxed">
                        Proposed edits sit in a staging buffer inside MCP Code. Your working
                        tree on disk remains untouched until you review and accept.
                      </p>
                    </motion.div>
                  )}

                  {activeScene.id === "diff" && (
                    <motion.div
                      key="diff"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {(Object.keys(DIFF_FILES) as (keyof typeof DIFF_FILES)[]).map((name) => {
                          const active = diffFile === name;
                          const f = DIFF_FILES[name];
                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() => setDiffFile(name)}
                              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                                active
                                  ? "bg-[#151820] border-white/[0.18] text-[#f2f3f7]"
                                  : "bg-[#0b0c0f] border-white/[0.07] text-[#8b8e9a] hover:text-[#f2f3f7]"
                              }`}
                            >
                              <span>{name}</span>
                              <span className="text-emerald-400 tabular-nums">+{f.add}</span>
                              <span className="text-red-400 tabular-nums">−{f.del}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] overflow-hidden font-mono text-[13px] sm:text-sm leading-relaxed">
                        <div className="px-3.5 py-2 border-b border-white/[0.06] text-[#a2a5af] text-xs truncate">
                          @@ {DIFF_FILES[diffFile].path}
                        </div>
                        <div className="p-3 space-y-1.5 tabular-nums overflow-x-auto">
                          {DIFF_FILES[diffFile].lines.map((line) => (
                            <div
                              key={`${diffFile}-${line.num}-${line.type}`}
                              className={`flex items-center gap-3 px-2.5 py-1 rounded whitespace-nowrap ${
                                line.type === "del"
                                  ? "text-red-300/90 bg-red-500/[0.08]"
                                  : line.type === "add"
                                  ? "text-emerald-300/90 bg-emerald-500/[0.08]"
                                  : "text-[#8b8e9a]"
                              }`}
                            >
                              <span className="w-6 text-right opacity-60 select-none shrink-0">
                                {line.num}
                              </span>
                              <span className="w-3 shrink-0 select-none">
                                {line.type === "del" ? "−" : line.type === "add" ? "+" : " "}
                              </span>
                              <span>{line.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeScene.id === "approve" && (
                    <motion.div
                      key="approve"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#f2f3f7] tabular-nums">
                          Approvals queue ({approvedCount}/2 approved)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFileDecisions({ tooltip: "approved", css: "pending" })
                          }
                          className="inline-flex items-center gap-1.5 text-[#7c7f8a] hover:text-[#f2f3f7] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1 py-0.5"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      </div>

                      {(
                        [
                          {
                            key: "tooltip" as const,
                            file: "AuroraTooltip.tsx",
                            delta: "+34 −14",
                          },
                          {
                            key: "css" as const,
                            file: "aurora.css",
                            delta: "+27 −6",
                          },
                        ] as const
                      ).map((row) => {
                        const status = fileDecisions[row.key];
                        return (
                          <div
                            key={row.key}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 border font-mono text-xs ${
                              status === "approved"
                                ? "bg-[#151820] border-emerald-500/25"
                                : status === "rejected"
                                ? "bg-[#0b0c0f] border-red-500/20 opacity-75"
                                : "bg-[#0b0c0f] border-amber-400/20"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[#f2f3f7] truncate">{row.file}</div>
                              <div className="text-[11px] text-[#7c7f8a] tabular-nums">
                                {row.delta} ·{" "}
                                {status === "approved"
                                  ? "Approved for disk"
                                  : status === "rejected"
                                  ? "Rejected (skipped)"
                                  : "Waiting for decision"}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 font-sans">
                              <button
                                type="button"
                                onClick={() =>
                                  setFileDecisions((prev) => ({
                                    ...prev,
                                    [row.key]: "rejected",
                                  }))
                                }
                                aria-pressed={status === "rejected"}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                                  status === "rejected"
                                    ? "bg-red-500/20 border-red-400/40 text-red-200"
                                    : "bg-white/[0.03] border-white/[0.09] text-[#9598a4] hover:text-white"
                                }`}
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFileDecisions((prev) => ({
                                    ...prev,
                                    [row.key]: "approved",
                                  }))
                                }
                                aria-pressed={status === "approved"}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 ${
                                  status === "approved"
                                    ? "bg-emerald-500/25 border-emerald-400/45 text-emerald-200"
                                    : "bg-emerald-500/15 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/25"
                                }`}
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Approve
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}

                  {activeScene.id === "saved" && (
                    <motion.div
                      key="saved"
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="p-5 sm:p-7 space-y-4"
                    >
                      {/* Native React Mico reply & workspace audit header */}
                      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c0f] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-2 font-medium text-[#f2f3f7]">
                            <MicoMascot size={20} state="default" label="Mico" />
                            <span>Mico reply · {selectedProject}</span>
                          </span>
                          <span className="font-mono text-[11px] text-[#7c7f8a] tabular-nums">
                            {unappliedFiles.some((f) => f.status === "pending")
                              ? "1 pending in queue"
                              : approvedCount > 0
                              ? "Audit saved locally"
                              : "No files written"}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#b8bac4] leading-relaxed">
                          {approvedCount === 0
                            ? "No proposed edits were applied to disk. Pending or rejected changes remain outside your repository."
                            : approvedCount === 1
                            ? "Applied your approved change to disk and attached a persistent summary card to this message."
                            : "Applied both approved changes to disk and attached a persistent summary card to this message."}
                        </p>
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#12141a] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#f2f3f7] tabular-nums">
                            {approvedCount > 0 ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                            )}
                            {approvedCount === 0
                              ? "0 files written to disk"
                              : `${approvedCount} ${
                                  approvedCount === 1 ? "changed file" : "changed files"
                                } applied to disk`}
                          </span>
                          <span className="font-mono flex items-center gap-2 tabular-nums">
                            <span className="text-emerald-400">+{appliedAdd}</span>
                            <span className="text-red-400">−{appliedDel}</span>
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs font-mono">
                          {approvedFiles.map((item) => (
                            <div
                              key={item.key}
                              className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#0b0c0f] border border-emerald-500/25"
                            >
                              <span className="inline-flex items-center gap-1.5 text-[#f2f3f7] truncate min-w-0">
                                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{item.file}</span>
                                <span className="text-[#7c7f8a] hidden sm:inline">
                                  · {item.dir} · applied
                                </span>
                              </span>
                              <span className="shrink-0 flex items-center gap-2 tabular-nums">
                                <span className="text-emerald-400">+{item.add}</span>
                                <span className="text-red-400">−{item.del}</span>
                              </span>
                            </div>
                          ))}

                          {unappliedFiles.map((item) => (
                            <div
                              key={item.key}
                              className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#0b0c0f]/70 border border-white/[0.06] text-[#8b8e9a]"
                            >
                              <span className="truncate min-w-0">
                                {item.file}{" "}
                                <span className="text-[#6d707c]">
                                  (not on disk ·{" "}
                                  {item.status === "rejected" ? "rejected" : "pending approval"})
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveIndex(5)}
                                className="shrink-0 text-[11px] font-sans font-medium text-[#b8bac4] hover:text-white underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1"
                              >
                                Review
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Stage footer navigation */}
                <div className="px-4 py-2.5 bg-[#0d0f13] border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-[#7c7f8a]">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="hover:text-[#f2f3f7] disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1 py-0.5"
                  >
                    ← Previous scene
                  </button>
                  <span className="tabular-nums">
                    Simulated preview · {activeIndex + 1} of {WORKFLOW_SCENES.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeIndex === WORKFLOW_SCENES.length - 1}
                    onClick={() =>
                      setActiveIndex((i) => Math.min(WORKFLOW_SCENES.length - 1, i + 1))
                    }
                    className="hover:text-[#f2f3f7] disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 rounded px-1 py-0.5"
                  >
                    Next scene →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
