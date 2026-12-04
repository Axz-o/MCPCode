"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { SITE_CONFIG, withBasePath } from "@/lib/site";
import { useGitHubRelease } from "@/lib/useGitHubRelease";
import { DownloadButton } from "./DownloadButton";

type PlatformId = "windows" | "chromeos" | "macos";

const PLATFORMS: { id: PlatformId; name: string; requirement: string; available: boolean; highlights: string[] }[] = [
  {
    id: "windows",
    name: "Windows",
    requirement: "Windows 11, 64-bit",
    available: true,
    highlights: [
      "Desktop app with the local MCP server built in",
      "Quick Setup connects ChatGPT through the MCP Code Gateway",
      "Read-only by default; staged edits require local approval",
    ],
  },
  {
    id: "chromeos",
    name: "Chromebook",
    requirement: "ChromeOS Linux, x86_64, Debian 12+",
    available: true,
    highlights: [
      "Debian package and AppImage",
      "Requires WebKitGTK 4.1 in the Linux container",
      "Public x86_64 beta; ARM is not supported",
    ],
  },
  {
    id: "macos",
    name: "Mac",
    requirement: "Apple silicon and Intel",
    available: false,
    highlights: ["Not available yet."],
  },
];

export function DownloadSection() {
  const [selected, setSelected] = useState<PlatformId>("windows");
  const reduced = useReducedMotion();
  const release = useGitHubRelease();
  const p = PLATFORMS.find((x) => x.id === selected) ?? PLATFORMS[0];

  const windowsNote = release.isDirectAsset
    ? `${release.tag}${release.sizeBytes ? `, ${(release.sizeBytes / 1048576).toFixed(1)} MB` : ""}`
    : !release.checked
      ? "Checking the latest release…"
      : release.accessRestricted
        ? "Installers are in a private repository. GitHub access is required."
        : "Check GitHub Releases for the current installer.";

  return (
    <section id="download" className="bg-black py-28 md:py-40">
      <div className="mx-auto flex max-w-3xl flex-col items-center px-6 text-center">
        <img
          src={withBasePath("/app-icon.png")}
          alt=""
          width={88}
          height={88}
          className="mb-8 h-[88px] w-[88px] rounded-[22px]"
        />
        <h2 className="text-4xl font-semibold tracking-[-0.035em] text-[#f5f5f7] sm:text-5xl md:text-6xl">
          Get MCP Code.
        </h2>
        <p className="mt-5 text-lg text-[#86868b] sm:text-xl">Free. Runs on your computer.</p>

        <div className="mt-12 inline-flex rounded-full bg-[#1c1c1e] p-1">
          {PLATFORMS.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setSelected(x.id)}
              className={`relative z-10 rounded-full px-5 py-2 text-[15px] font-medium transition-colors ${
                selected === x.id ? "text-black" : "text-[#a1a1a6] hover:text-[#f5f5f7]"
              }`}
            >
              {selected === x.id && (
                <motion.span
                  layoutId="download-os-pill"
                  transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 35 }}
                  className="absolute inset-0 -z-10 rounded-full bg-[#f5f5f7]"
                />
              )}
              {x.name}
            </button>
          ))}
        </div>

        <div className="mt-10 w-full overflow-hidden rounded-[28px] bg-[#1c1c1e] text-left">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={p.id}
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="p-8 sm:p-10"
            >
              <h3 className="text-2xl font-semibold tracking-tight text-[#f5f5f7]">{p.name}</h3>
              <p className="mt-1 text-[15px] text-[#86868b]">{p.requirement}</p>

              <ul className="mt-6 space-y-2 text-[17px] text-[#a1a1a6]">
                {p.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>

              {p.available && (
                <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                  {p.id === "chromeos" ? (
                    <>
                      <a
                        href={SITE_CONFIG.chromeOsDebUrl}
                        className="inline-flex items-center justify-center rounded-full bg-[#0a84ff] px-6 py-3 text-[17px] font-medium text-white hover:bg-[#0077ed]"
                      >
                        Download .deb
                      </a>
                      <a href={SITE_CONFIG.chromeOsAppImageUrl} className="text-[17px] text-[#2997ff] underline-offset-4 hover:underline">
                        AppImage
                      </a>
                    </>
                  ) : (
                    <DownloadButton label="Download for Windows" />
                  )}
                  <Link
                    href={p.id === "chromeos" ? "/guides/install-on-chromebook/" : "/guides/connect-chatgpt/"}
                    className="text-[17px] text-[#2997ff] underline-offset-4 hover:underline"
                  >
                    Setup guide
                  </Link>
                </div>
              )}

              {p.id === "windows" && <p className="mt-4 text-[13px] text-[#6e6e73]">{windowsNote}</p>}
              {p.id === "chromeos" && <p className="mt-4 text-[13px] text-[#6e6e73]">{SITE_CONFIG.chromeOsBetaTag}</p>}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-6 text-[15px]">
          <Link href="/news/mcp-code-v0-3-0/" className="text-[#2997ff] underline-offset-4 hover:underline">
            Release notes
          </Link>
          <a href={SITE_CONFIG.releasesUrl} target="_blank" rel="noopener noreferrer" className="text-[#2997ff] underline-offset-4 hover:underline">
            All releases on GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
