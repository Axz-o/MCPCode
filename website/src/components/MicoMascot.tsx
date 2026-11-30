"use client"

import React, { useSyncExternalStore } from "react"
import { BotAvatar, type BotAvatarState } from "bot-avatars"

interface Props {
  state?: BotAvatarState
  size?: number
  className?: string
  label?: string
}

const subscribe = () => () => {}

/** False during server render and hydration, true afterwards in the browser. */
function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}

export function MicoMascot({
  state = "default",
  size = 64,
  className = "",
  label = "Mico, your AI companion",
}: Props) {
  const mounted = useIsClient()

  if (!mounted) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-full bg-white/5 border border-white/10 flex items-center justify-center ${className}`}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-white/40 animate-pulse" />
      </div>
    )
  }

  return (
    <div className={`inline-flex items-center justify-center ${className}`}>
      <BotAvatar
        type="clover"
        state={state}
        size={size}
        color="#F3F3F6"
        ink="#16161A"
        shading="plastic"
        interactive
        aria-label={label}
        title={label}
      />
    </div>
  )
}
