"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Plus, ArrowRight, ArrowUpRight, BookOpen, MessageCircleQuestion } from "lucide-react";
import { SITE_CONFIG } from "@/lib/site";
import { motionEase } from "@/lib/motion";
import { Reveal, SectionHeading } from "./ui/primitives";

const FAQ_ITEMS = [
  {
    q: "Can AI overwrite my project files without asking?",
    a: "No. Proposed edits go into the Approvals queue first. Nothing is written to disk until you inspect the diff and explicitly approve each file.",
  },
  {
    q: "Do I need an OpenAI API key to use MCP Code?",
    a: "No. In MCP mode, you can connect your existing ChatGPT Web session using Local MCP and Secure Tunnel. Direct API mode is optional if you want to use your own provider key.",
  },
  {
    q: "How does ChatGPT Web reach my local workspace?",
    a: "Local MCP listens on 127.0.0.1:8765/mcp, and Secure Tunnel exposes an encrypted HTTPS /mcp endpoint that you add as a connector in ChatGPT Web.",
  },
  {
    q: "Where do applied file changes get saved in chat history?",
    a: "Each approved change is recorded locally and linked to the Mico response that produced it, so the per-message summary card stays accurate across restarts.",
  },
  {
    q: "Where can I find the setup walkthrough inside the app?",
    a: "Open ? → Guides inside MCP Code, or read the Connect MCP Code to ChatGPT guide on this site.",
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const prefersReduced = useReducedMotion();
  const baseId = useId();

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative scroll-mt-20 bg-[#0b0c10] py-20 md:py-28"
    >
      <div className="hairline absolute inset-x-0 top-0" aria-hidden="true" />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 md:px-8 lg:grid-cols-12 lg:gap-14">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <SectionHeading
              id="faq-heading"
              eyebrow="Questions"
              title="Before you install"
              description="Short answers about approvals, Secure Tunnel, and pairing Mico with ChatGPT."
            />

            <Reveal delay={0.06} className="mt-8 space-y-2.5">
              <Link
                href="/guides/connect-chatgpt/"
                className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.18] hover:bg-white/[0.05]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <BookOpen className="h-4 w-4 text-[#9496a0]" aria-hidden="true" />
                  Read the setup guide
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 text-[#9496a0] transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
              <a
                href={`${SITE_CONFIG.repoUrl}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-sm font-medium text-[#f0f0f4] transition-colors hover:border-white/[0.18] hover:bg-white/[0.05]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageCircleQuestion className="h-4 w-4 text-[#9496a0]" aria-hidden="true" />
                  Ask on GitHub Issues
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#9496a0]" aria-hidden="true" />
              </a>
            </Reveal>
          </div>
        </div>

        <Reveal delay={0.05} className="lg:col-span-8">
          <ul className="border-t border-white/[0.08]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIndex === idx;
              const buttonId = `${baseId}-q-${idx}`;
              const panelId = `${baseId}-a-${idx}`;
              return (
                <li key={item.q} className="border-b border-white/[0.08]">
                  <h3>
                    <button
                      type="button"
                      id={buttonId}
                      onClick={() => setOpenIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="group flex w-full items-center justify-between gap-5 py-5 text-left"
                    >
                      <span
                        className={`text-base font-medium tracking-[-0.01em] transition-colors sm:text-[1.05rem] ${
                          isOpen ? "text-[#f0f0f4]" : "text-[#c5c7ce] group-hover:text-[#f0f0f4]"
                        }`}
                      >
                        {item.q}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color] duration-200 ${
                          isOpen
                            ? "rotate-45 border-white/[0.2] bg-white/[0.08] text-[#f0f0f4]"
                            : "border-white/[0.1] text-[#9496a0] group-hover:border-white/[0.2]"
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.26, ease: motionEase }}
                        className="overflow-hidden"
                      >
                        <p className="max-w-2xl pb-6 pr-10 text-sm leading-relaxed text-[#9a9ca6] sm:text-[0.95rem]">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
