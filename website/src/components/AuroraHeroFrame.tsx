"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const APPEARANCE_KEY = "mcp-code.appearance.v1";
const LEGACY_THEME_KEY = "mcp-code.theme";

/**
 * The embedded workspace follows the OS theme by default. On this dark page a
 * light window reads as a mismatch, so first-time visitors start in dark.
 * A theme the visitor picks inside the demo is saved and always wins.
 */
function seedDarkThemeForFirstVisit() {
  try {
    if (
      window.localStorage.getItem(APPEARANCE_KEY) === null &&
      window.localStorage.getItem(LEGACY_THEME_KEY) === null
    ) {
      window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ theme: "dark" }));
    }
  } catch {
    /* Storage is optional; the demo falls back to the OS theme. */
  }
}

const AuroraApp = dynamic(
  () => {
    seedDarkThemeForFirstVisit();
    return import("@/aurora-demo/aurora/AuroraApp");
  },
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex h-full w-full items-center justify-center gap-2.5 bg-[#0d0e12] text-xs text-[#7d808c]"
      >
        <span className="live-dot" aria-hidden="true" />
        Loading MCP Code workspace…
      </div>
    ),
  }
);

/** The demo is a desktop layout; below this width it is scaled down, not reflowed. */
const DESIGN_WIDTH = 1040;
const DESIGN_HEIGHT = 640;

export function AuroraHeroFrame() {
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (typeof next === "number" && next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scale = width !== null && width < DESIGN_WIDTH ? width / DESIGN_WIDTH : 1;
  const scaled = scale < 1;

  return (
    <div
      ref={frameRef}
      className="relative w-full overflow-hidden"
      style={{ height: Math.round(DESIGN_HEIGHT * scale) }}
    >
      <div
        className="aurora-hero-embed relative overflow-hidden"
        style={{
          width: scaled ? DESIGN_WIDTH : "100%",
          height: DESIGN_HEIGHT,
          transform: scaled ? `scale(${scale})` : undefined,
          transformOrigin: "top left",
        }}
      >
        <AuroraApp />
      </div>
    </div>
  );
}
