"use client";

import React, { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { SITE_CONFIG } from "@/lib/site";

/**
 * The closing brand moment: the product name set very large and built from
 * three stacked layers (soft glow, gradient fill, hairline outline) that drift
 * at slightly different speeds as the footer scrolls into view.
 * Purely decorative, so the whole block is hidden from assistive technology.
 */
export function FooterWordmark() {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end end"],
  });

  const fillY = useTransform(scrollYProgress, [0, 1], [56, 0]);
  const strokeY = useTransform(scrollYProgress, [0, 1], [34, 0]);
  const glowY = useTransform(scrollYProgress, [0, 1], [90, 10]);
  const glowOpacity = useTransform(scrollYProgress, [0, 0.6, 1], [0, 0.4, 0.6]);
  const lightScale = useTransform(scrollYProgress, [0, 1], [0.7, 1]);

  const layer = "wordmark absolute inset-x-0 bottom-0";

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="grain pointer-events-none relative h-[clamp(6.5rem,21vw,19rem)] select-none overflow-hidden"
    >
      {/* Horizon light rising from the bottom edge */}
      <motion.div
        style={prefersReduced ? undefined : { scaleX: lightScale }}
        className="absolute inset-x-0 bottom-0 h-full origin-bottom"
      >
        <div
          className="absolute bottom-[-45%] left-1/2 h-[120%] w-[92%] -translate-x-1/2"
          style={{
            background:
              "radial-gradient(ellipse 50% 50% at 50% 100%, rgba(139,156,249,0.26) 0%, rgba(110,231,183,0.07) 42%, transparent 72%)",
          }}
        />
      </motion.div>

      <motion.span
        style={prefersReduced ? { opacity: 0.5 } : { y: glowY, opacity: glowOpacity }}
        className={`${layer} wordmark-glow`}
      >
        {SITE_CONFIG.name}
      </motion.span>
      <motion.span
        style={prefersReduced ? undefined : { y: fillY }}
        className={`${layer} wordmark-fill`}
      >
        {SITE_CONFIG.name}
      </motion.span>
      <motion.span
        style={prefersReduced ? undefined : { y: strokeY }}
        className={`${layer} wordmark-stroke`}
      >
        {SITE_CONFIG.name}
      </motion.span>

      {/* Fades that seat the letters into the page */}
      <div className="absolute inset-x-0 bottom-0 h-[26%] bg-gradient-to-t from-[#08090b] via-[#08090b]/55 to-transparent" />
      <div className="absolute inset-y-0 left-0 w-[5%] bg-gradient-to-r from-[#08090b] to-transparent" />
      <div className="absolute inset-y-0 right-0 w-[5%] bg-gradient-to-l from-[#08090b] to-transparent" />
      <div className="absolute inset-x-[12%] bottom-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
    </div>
  );
}
