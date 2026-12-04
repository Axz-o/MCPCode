"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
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
  const reduced = useReducedMotion();

  return (
    <motion.a
      href={release.downloadUrl}
      target="_blank"
      rel="noopener noreferrer"
      whileTap={reduced ? undefined : { scale: 0.96 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      className={`inline-flex items-center justify-center rounded-full bg-[#0a84ff] font-medium text-white transition-colors hover:bg-[#0077ed] ${
        compact ? "px-4 py-1.5 text-[13px]" : "px-6 py-3 text-[17px]"
      } ${className}`}
    >
      {release.isDirectAsset ? label : release.accessRestricted ? "Private releases" : "View releases"}
    </motion.a>
  );
}
