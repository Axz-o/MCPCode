"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;

const FAQ_ITEMS = [
  {
    q: "Can AI change my files without asking?",
    a: "Projects are read-only by default. If you enable staged edits and project edit permission, proposals appear in Review changes. MCP Code applies them only after you accept them locally.",
  },
  {
    q: "Do I need an OpenAI API key?",
    a: "Not for the ChatGPT connection. Custom MCP access depends on your ChatGPT plan and workspace permissions. API Mode is separate and uses your own provider API key.",
  },
  {
    q: "How does ChatGPT reach my project?",
    a: "Quick Setup connects the project you selected through the MCP Code Gateway. You add its server URL in ChatGPT and authorize the connection with OAuth and a one-time code.",
  },
  {
    q: "Where are applied changes saved?",
    a: "Accepted edits are written to the selected project folder on your computer. MCP Code also shows an applied-changes summary under the reply that proposed them.",
  },
  {
    q: "Where do I get MCP Code?",
    a: "Download the current Windows release from GitHub Releases. A public x86_64 Chromebook/Linux beta is also available; see its setup guide for requirements.",
  },
];

function PlusMinus({ open }: { open: boolean }) {
  return (
    <span aria-hidden className="relative h-4 w-4 shrink-0">
      <span className="absolute left-0 top-1/2 h-[1.5px] w-4 -translate-y-1/2 rounded bg-[#86868b]" />
      <motion.span
        animate={{ rotate: open ? 90 : 0, opacity: open ? 0 : 1 }}
        transition={{ duration: 0.3, ease: EASE }}
        className="absolute left-1/2 top-0 h-4 w-[1.5px] -translate-x-1/2 rounded bg-[#86868b]"
      />
    </span>
  );
}

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const reduced = useReducedMotion();

  return (
    <section className="bg-black py-28 md:py-40">
      <div className="mx-auto max-w-3xl px-6">
        <div className="mb-16 text-center">
          <h2 className="text-4xl font-semibold tracking-[-0.035em] text-[#f5f5f7] sm:text-5xl md:text-6xl">Questions.</h2>
          <p className="mt-5 text-lg text-[#86868b] sm:text-xl">The short answers.</p>
        </div>

        <div className="border-t border-white/[0.1]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.q} className="border-b border-white/[0.1]">
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-6 py-6 text-left"
                >
                  <span className="text-xl font-semibold tracking-tight text-[#f5f5f7] sm:text-2xl">{item.q}</span>
                  <PlusMinus open={isOpen} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.45, ease: EASE }}
                      className="overflow-hidden"
                    >
                      <p className="max-w-2xl pb-7 text-[17px] leading-relaxed text-[#a1a1a6]">{item.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        <p className="mt-12 text-center text-[17px] text-[#86868b]">
          More questions?{" "}
          <Link href="/guides/connect-chatgpt/" className="text-[#2997ff] underline-offset-4 hover:underline">
            Read the setup guide
          </Link>
        </p>
      </div>
    </section>
  );
}
