import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { Activity, ArrowUpRight, ChevronUp, Play, Square, X } from 'lucide-react'
import type { ServerStatus, TunnelStatus } from './api'
import { gentle } from './motion'

interface Props {
  server: ServerStatus | null
  tunnel: TunnelStatus | null
  busy: boolean
  onMcpToggle: () => void
  onTunnelToggle: () => void
  onConnections: () => void
}

export function ConnectionDock({ server, tunnel, busy, onMcpToggle, onTunnelToggle, onConnections }: Props) {
  const [open, setOpen] = useState(false)
  const pillRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const openedOnce = useRef(false)
  const mcpRunning = server?.state === 'running'
  const tunnelRunning = tunnel?.state === 'process_running'

  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])

  useEffect(() => {
    if (open) {
      openedOnce.current = true
      closeRef.current?.focus()
    } else if (openedOnce.current) {
      pillRef.current?.focus()
    }
  }, [open])

  return <LayoutGroup id="connection-dock"><div className="connection-dock">
    <AnimatePresence mode="popLayout">
      {!open ? <motion.button
        key="pill"
        ref={pillRef}
        layoutId="connection-dock-surface"
        className="dock-pill"
        onClick={() => setOpen(true)}
        aria-label="Open connection controls"
        aria-expanded={false}
        aria-haspopup="dialog"
        transition={gentle}
      >
        <span className={`dock-live-dot ${mcpRunning ? 'live' : ''}`} />
        <span className="dock-pill-copy"><strong>MCP {mcpRunning ? 'running' : 'stopped'}</strong><small>Tunnel {tunnelRunning ? 'running' : 'stopped'}</small></span>
        <ChevronUp size={15} />
      </motion.button> : <>
        <motion.button key="scrim" className="dock-scrim" aria-label="Close connection controls" onClick={() => setOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
        <motion.div key="expanded" layoutId="connection-dock-surface" className="dock-expanded" transition={gentle} role="dialog" aria-label="Connection controls">
          <div className="dock-heading"><span className="dock-heading-icon"><Activity size={17} /></span><div><strong>Connections</strong><small>Local process controls</small></div><button type="button" ref={closeRef} aria-label="Close connection controls" onClick={() => setOpen(false)}><X size={15} /></button></div>
          <div className="dock-control"><div><span className={`dock-live-dot ${mcpRunning ? 'live' : ''}`} /><strong>Local MCP</strong><small>{mcpRunning ? `127.0.0.1:${server?.port}` : 'Stopped'}</small></div><button type="button" disabled={busy} onClick={onMcpToggle} aria-label={mcpRunning ? 'Stop local MCP' : 'Start local MCP'}>{mcpRunning ? <Square size={14} /> : <Play size={14} />}</button></div>
          <div className="dock-control"><div><span className={`dock-live-dot ${tunnelRunning ? 'live' : ''}`} /><strong>Secure Tunnel</strong><small>{tunnelRunning ? 'Process running · unverified' : 'Stopped'}</small></div><button type="button" disabled={busy || (!tunnelRunning && !tunnel?.credential_present)} onClick={onTunnelToggle} aria-label={tunnelRunning ? 'Stop tunnel' : 'Start tunnel'}>{tunnelRunning ? <Square size={14} /> : <Play size={14} />}</button></div>
          <button type="button" className="dock-details" onClick={() => { setOpen(false); onConnections() }}>Open connection details <ArrowUpRight size={14} /></button>
        </motion.div>
      </>}
    </AnimatePresence>
  </div></LayoutGroup>
}
