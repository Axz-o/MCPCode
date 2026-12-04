"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useMotionValueEvent,
} from "framer-motion";

type StepId = "task" | "proposal" | "approval";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS: { id: StepId; n: string; title: string; detail: string }[] = [
  {
    id: "task",
    n: "1",
    title: "Ask Mico in your project",
    detail: "Pick a local project and write what you need. Your request reaches ChatGPT with read access limited to that folder.",
  },
  {
    id: "proposal",
    n: "2",
    title: "Review the proposed changes",
    detail: "Mico suggests edits instead of writing them. You see every file and every changed line first. Nothing touches the disk yet.",
  },
  {
    id: "approval",
    n: "3",
    title: "Approve what you want",
    detail: "Accept files one by one. Approved changes are written to disk and summarised under the message that made them.",
  },
];

function Preview({ id }: { id: StepId }) {
  if (id === "task") {
    return (
      <div className="flex h-[420px] flex-col p-6 text-[15px] sm:p-8">
        <p className="mb-6 text-[13px] text-[#86868b]">demo-app</p>
        <div className="flex-1 space-y-4">
          <div className="ml-auto max-w-[75%] rounded-[20px] bg-[#0a84ff] px-4 py-2.5 text-white">
            Make the tooltip appear a bit further from the button.
          </div>
          <div className="max-w-[80%] rounded-[20px] bg-[#2c2c2e] px-4 py-2.5 text-[#f5f5f7]">
            I read AuroraTooltip.tsx. I&apos;ll propose a change to the offset. Nothing will be saved until you approve it.
          </div>
        </div>
        <div className="mt-6 rounded-full bg-[#2c2c2e] px-5 py-3 text-[#6e6e73]">Message Mico</div>
      </div>
    );
  }
  if (id === "proposal") {
    return (
      <div className="flex h-[420px] flex-col justify-center space-y-3 p-6 text-[15px] sm:p-8">
        <p className="text-[#86868b]">2 files waiting for review</p>
        {[
          ["AuroraTooltip.tsx", "+34", "−14"],
          ["aurora.css", "+27", "−6"],
        ].map(([f, a, d]) => (
          <div key={f} className="flex items-center justify-between rounded-2xl bg-[#2c2c2e] px-4 py-3">
            <span className="text-[#f5f5f7]">{f}</span>
            <span className="tabular-nums">
              <span className="text-[#30d158]">{a}</span> <span className="text-[#ff453a]">{d}</span>
            </span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex h-[420px] flex-col">
      <div className="flex-1 space-y-4 p-6 text-[15px] sm:p-8">
        <div className="flex items-center justify-between">
          <span className="text-[#f5f5f7]">AuroraTooltip.tsx</span>
          <span className="rounded-full bg-[#0a84ff] px-4 py-1 font-medium text-white">Approve</span>
        </div>
        <div className="overflow-hidden rounded-2xl bg-[#2c2c2e] text-[14px] leading-7">
          <div className="px-4 text-[#86868b]">export function AuroraTooltip() {"{"}</div>
          <div className="bg-[#ff453a]/15 px-4 text-[#ff8a80]">−   const offset = 6;</div>
          <div className="bg-[#30d158]/15 px-4 text-[#7ee2a0]">+   const offset = 10;</div>
          <div className="bg-[#30d158]/15 px-4 text-[#7ee2a0]">+   const dismissDelay = 120;</div>
          <div className="px-4 text-[#86868b]">{"}"}</div>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-[#2c2c2e] px-4 py-3">
          <span className="text-[#f5f5f7]">aurora.css</span>
          <span className="text-[#30d158]">Approved</span>
        </div>
      </div>
      <p className="border-t border-white/[0.06] px-6 py-3 text-[15px] text-[#86868b] sm:px-8">2 files written to disk</p>
    </div>
  );
}

export function WorkflowSection() {
  const reduced = useReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // The section is pinned while you scroll through this tall track.
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ["start start", "end end"] });
  // Spring smooths out fast flicks of the scroll wheel.
  const smooth = useSpring(scrollYProgress, { stiffness: 90, damping: 28, mass: 0.4 });
  const lineHeight = useTransform(smooth, [0.05, 0.9], ["0%", "100%"]);

  useMotionValueEvent(smooth, "change", (v) => {
    const i = Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)));
    setActiveIndex((prev) => (prev === i ? prev : i));
  });

  const active = STEPS[activeIndex];

  return (
    <section id="workflow" className="bg-black">
      {/* Desktop: pinned, scroll-driven */}
      <div ref={trackRef} className="relative hidden h-[360vh] lg:block">
        <div className="sticky top-0 flex h-screen items-center">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-12 items-center gap-16 px-8">
            <div className="col-span-5">
              <h2 className="text-5xl font-semibold tracking-[-0.035em] text-[#f5f5f7] md:text-6xl">From prompt to disk.</h2>
              <p className="mt-4 text-xl text-[#86868b]">Three steps. You decide at the last one.</p>

              <div className="relative mt-14 pl-10">
                <div className="absolute bottom-2 left-[11px] top-2 w-px bg-[#2c2c2e]" />
                <motion.div
                  style={{ height: reduced ? "100%" : lineHeight }}
                  className="absolute left-[11px] top-2 w-px bg-[#f5f5f7]"
                />
                <div className="space-y-9">
                  {STEPS.map((s, i) => {
                    const on = i === activeIndex;
                    const seen = i <= activeIndex;
                    return (
                      <div key={s.id} className="relative">
                        <motion.span
                          animate={{ color: seen ? "#f5f5f7" : "#48484a" }}
                          className="absolute -left-10 top-0 w-6 bg-black text-center text-xl font-semibold tabular-nums leading-8"
                        >
                          {s.n}
                        </motion.span>
                        <motion.h3
                          animate={{ color: on ? "#f5f5f7" : "#6e6e73" }}
                          transition={{ duration: 0.4 }}
                          className="text-2xl font-semibold leading-8 tracking-tight"
                        >
                          {s.title}
                        </motion.h3>
                        <motion.div
                          initial={false}
                          animate={{ height: on ? "auto" : 0, opacity: on ? 1 : 0 }}
                          transition={{ duration: 0.55, ease: EASE }}
                          className="overflow-hidden"
                        >
                          <p className="pt-3 text-[17px] leading-relaxed text-[#a1a1a6]">{s.detail}</p>
                        </motion.div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <Link href="/guides/connect-chatgpt/" className="mt-12 inline-block pl-10 text-[17px] text-[#2997ff] underline-offset-4 hover:underline">
                Read the setup guide
              </Link>
            </div>

            <div className="col-span-7">
              <div className="overflow-hidden rounded-[28px] bg-[#1c1c1e]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={active.id}
                    initial={reduced ? false : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -24 }}
                    transition={{ duration: 0.5, ease: EASE }}
                  >
                    <Preview id={active.id} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile: simple stacked list */}
      <div className="px-6 py-28 lg:hidden">
        <h2 className="text-4xl font-semibold tracking-[-0.035em] text-[#f5f5f7]">From prompt to disk.</h2>
        <p className="mt-4 text-lg text-[#86868b]">Three steps. You decide at the last one.</p>
        <div className="mt-14 space-y-16">
          {STEPS.map((s) => (
            <div key={s.id}>
              <p className="text-xl font-semibold text-[#f5f5f7]">
                <span className="mr-3 tabular-nums text-[#6e6e73]">{s.n}</span>
                {s.title}
              </p>
              <p className="mt-3 text-[17px] leading-relaxed text-[#a1a1a6]">{s.detail}</p>
              <div className="mt-6 overflow-hidden rounded-[22px] bg-[#1c1c1e]">
                <Preview id={s.id} />
              </div>
            </div>
          ))}
        </div>
        <Link href="/guides/connect-chatgpt/" className="mt-12 inline-block text-[17px] text-[#2997ff]">
          Read the setup guide
        </Link>
      </div>
    </section>
  );
}
