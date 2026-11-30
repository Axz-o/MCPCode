"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { motionEase } from "@/lib/motion";

/** Fades content up once when it scrolls into view. Static under reduced motion. */
export function Reveal({
  children,
  delay = 0,
  y = 18,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.6, delay, ease: motionEase }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Raised card whose highlight follows the pointer (see .surface-card in globals.css). */
export function SpotlightCard({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "article" | "section" | "li";
}) {
  const handleMove = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  return (
    <Tag onPointerMove={handleMove} className={`surface-card ${className}`}>
      {children}
    </Tag>
  );
}

/** Eyebrow + title + supporting line. One heading pattern for every section. */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
  id,
  className = "",
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  align?: "left" | "center";
  id?: string;
  className?: string;
}) {
  const centered = align === "center";
  return (
    <Reveal className={`${centered ? "mx-auto text-center" : ""} max-w-2xl ${className}`}>
      <p className={`eyebrow mb-4 ${centered ? "justify-center" : ""}`}>{eyebrow}</p>
      <h2
        id={id}
        className="text-balance text-[1.9rem] font-semibold leading-[1.08] tracking-[-0.035em] text-[#f0f0f4] sm:text-4xl md:text-[2.75rem]"
      >
        {title}
      </h2>
      {description && (
        <p className="mt-4 text-[0.95rem] leading-relaxed text-[#9a9ca6] sm:text-base md:text-[1.05rem]">
          {description}
        </p>
      )}
    </Reveal>
  );
}
