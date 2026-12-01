"use client";

import React, { useState, useSyncExternalStore } from "react";
import { BotAvatar, type BotAvatarState } from "bot-avatars";

const emptySubscribe = () => () => {};
const useIsClient = () => useSyncExternalStore(emptySubscribe, () => true, () => false);

interface Props {
  state?: BotAvatarState;
  size?: number;
  className?: string;
  label?: string;
  interactiveCycle?: boolean;
}

const CYCLE_STATES: BotAvatarState[] = ["default", "working", "sleeping"];

export function MicoMascot({
  state = "default",
  size = 64,
  className = "",
  label = "Mico, your AI companion",
  interactiveCycle = false,
}: Props) {
  const mounted = useIsClient();
  const [cycleIndex, setCycleIndex] = useState(0);
  const [hovered, setHovered] = useState(false);

  if (!mounted) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-full bg-white/[0.04] border border-white/[0.09] flex items-center justify-center ${className}`}
      >
        <div className="w-2 h-2 rounded-full bg-white/40 animate-pulse" />
      </div>
    );
  }

  const activeState: BotAvatarState = interactiveCycle
    ? hovered && cycleIndex === 0
      ? "working"
      : CYCLE_STATES[cycleIndex]
    : state;

  const avatar = (
    <BotAvatar
      type="clover"
      state={activeState}
      size={size}
      color="#F3F4F8"
      ink="#121318"
      shading="plastic"
      interactive
      aria-label={label}
      title={interactiveCycle ? `${label} — click to interact` : label}
    />
  );

  if (!interactiveCycle) {
    return (
      <div className={`inline-flex items-center justify-center ${className}`}>
        {avatar}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setCycleIndex((prev) => (prev + 1) % CYCLE_STATES.length)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={`${label} (state: ${activeState})`}
      className={`group relative inline-flex items-center justify-center rounded-full p-1 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:scale-[1.06] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 cursor-pointer ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full border border-white/[0.08] bg-white/[0.02] transition-colors duration-200 group-hover:border-white/[0.18] group-hover:bg-white/[0.04]"
      />
      <span className="mico-float relative inline-flex items-center justify-center">
        {avatar}
      </span>
    </button>
  );
}
