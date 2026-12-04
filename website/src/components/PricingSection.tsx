"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { DownloadButton } from "./DownloadButton";

const EASE = [0.22, 1, 0.36, 1] as const;

const INCLUDED = [
  "The full desktop app",
  "Projects you choose to connect",
  "ChatGPT connection and direct API Mode",
  "Every update",
];

export function PricingSection() {
  const reduced = useReducedMotion();

  return (
    <section id="pricing" className="bg-black py-28 md:py-40">
      <div className="mx-auto max-w-3xl px-6 text-center">
        <motion.p
          initial={reduced ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.9, ease: EASE }}
          className="text-[clamp(5rem,18vw,12rem)] font-semibold leading-none tracking-[-0.06em] text-[#f5f5f7]"
        >
          Free.
        </motion.p>
        <p className="mt-6 text-lg text-[#86868b] sm:text-xl">
          The MCP Code app is free. ChatGPT access and API usage follow your own plan and provider billing.
        </p>

        <ul className="mx-auto mt-14 max-w-md border-t border-white/[0.1] text-left">
          {INCLUDED.map((item) => (
            <li key={item} className="flex items-center justify-between border-b border-white/[0.1] py-4 text-[17px]">
              <span className="text-[#f5f5f7]">{item}</span>
              <span className="text-[#86868b]">Included</span>
            </li>
          ))}
        </ul>

        <div className="mt-12 flex justify-center">
          <DownloadButton label="Download for free" />
        </div>
      </div>
    </section>
  );
}
