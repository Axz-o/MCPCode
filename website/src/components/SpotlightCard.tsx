"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  /** Kept for compatibility with existing callers; no longer used. */
  glow?: string;
}

/**
 * Calm, flat surface in the style of iOS grouped cards.
 * One soft rise-in when it scrolls into view, nothing on hover.
 */
export function SpotlightCard({ children, className = "", delay = 0 }: SpotlightCardProps) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`relative overflow-hidden rounded-[28px] bg-[#1c1c1e] ${className}`}
    >
      {children}
    </motion.div>
  );
}
