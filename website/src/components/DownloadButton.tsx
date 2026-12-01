"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Download } from "lucide-react";
import { useGitHubRelease } from "@/lib/useGitHubRelease";

interface DownloadButtonProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

export function DownloadButton({
  label = "Download for Windows",
  compact = false,
  className = "",
}: DownloadButtonProps) {
  const release = useGitHubRelease();
  const prefersReduced = useReducedMotion();

  return (
    <motion.a
      href={release.downloadUrl}
      target="_blank"
      rel="noopener noreferrer"
      whileHover={prefersReduced ? undefined : { y: -1 }}
      whileTap={prefersReduced ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-[#f2f3f7] text-[#0b0c0f] font-semibold hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0c0f] ${
        compact
          ? "px-3.5 py-1.5 text-xs"
          : "px-5 py-2.5 text-sm shadow-[0_1px_0_rgba(255,255,255,0.4)_inset,0_8px_24px_rgba(0,0,0,0.4)]"
      } ${className}`}
    >
      <Download className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} aria-hidden="true" />
      <span>
        {release.isDirectAsset
          ? label
          : release.accessRestricted
          ? "Private releases"
          : "View releases"}
      </span>
    </motion.a>
  );
}
