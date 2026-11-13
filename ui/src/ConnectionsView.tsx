import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Activity, ArrowRight, ChevronDown, Code2, LockKeyhole, Play, RefreshCw, ShieldCheck, Square, TerminalSquare } from 'lucide-react'
import type { ServerStatus, TunnelStatus } from './api'
import { revealTransition } from './motion'

interface Props {
  server: ServerStatus | null
  tunnel: TunnelStatus | null
  port: number
  busy: boolean
  diagnostics: string
  reducedMotion: boolean
  fluid: boolean
  onRefresh: () => void
  onMcpToggle: () => void
  onTunnelToggle: () => void
  onDiagnose: () => void
}

function Disclosure({ id, title, hint, children, reducedMotion, fluid }: { id: string; title: string; hint: string; children: React.ReactNode; reducedMotion: boolean; fluid: boolean }) {
  const [open, setOpen] = useState(false)
  return <section className="connection-disclosure"><button type="button" className="connection-disclosure-trigger" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
    <span><strong>{title}</strong><small>{hint}</small></span><ChevronDown size={17} className={open ? 'rotated' : ''} />
  </button><AnimatePresence initial={false}>{open && <motion.div id={id} className="connection-disclosure-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={revealTransition(reducedMotion, fluid)}><div className="connection-disclosure-inner">{children}</div></motion.div>}</AnimatePresence></section>
}

export function ConnectionsView({ server, tunnel, port, busy, diagnostics, reducedMotion, fluid, onRefresh, onMcpToggle, onTunnelToggle, onDiagnose }: Props) {
  const mcpRunning = server?.state === 'running'
  const tunnelRunning = tunnel?.state === 'process_running'
  const credential = !!tunnel?.credential_present
  const mcpLabel = mcpRunning ? 'Running locally' : server?.state === 'starting' ? 'Starting' : server?.state === 'error' ? 'Needs attention' : 'Stopped'
  const tunnelLabel = tunnelRunning ? 'Process running' : tunnel?.state === 'error' ? 'Needs attention' : 'Stopped'
  const chatgptLabel = tunnelRunning ? 'Not verified' : 'No connection confirmed'
  const nextStep = !mcpRunning ? 'Start the local MCP server to make this workspace available to authorized clients.'
    : !credential ? 'Set CONTROL_PLANE_API_KEY in the app environment, then restart MCP Code to enable Secure Tunnel.'
      : tunnel?.state === 'error' ? 'Open Secure Tunnel details and run diagnostics.'
        : !tunnelRunning ? 'Start Secure Tunnel, then run diagnostics.'
          : 'Run diagnostics and send a request from ChatGPT. Local client activity alone does not verify a remote connection.'

  return <div className="connections-v2">
    <header className="connections-v2-header"><div><h1>Connections</h1><p>Local access and Secure Tunnel</p></div><button type="button" className="connection-refresh" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Refresh</button></header>
    <section className="connection-overview" aria-label="Connection status and actions">
      <div className="connection-status-row"><span className="connection-status-icon"><Code2 size={19} /></span><div><strong>Local MCP</strong><small>{mcpLabel}</small></div><span className={`connection-state-mark ${mcpRunning ? 'running' : ''}`}>{mcpRunning ? 'On' : 'Off'}</span></div>
      <div className="connection-status-row"><span className="connection-status-icon"><Activity size={19} /></span><div><strong>ChatGPT connection</strong><small>{chatgptLabel}{tunnelRunning ? ' · tunnel process running' : ''}</small></div><span className="connection-state-mark">Unverified</span></div>
      <div className="connection-next-step"><span>Next step</span><p>{nextStep}</p></div>
      <div className="connection-main-actions"><button type="button" className="connection-action-primary" disabled={busy || server?.state === 'starting'} onClick={onMcpToggle}>{mcpRunning ? <Square size={15} /> : <Play size={15} />}{mcpRunning ? 'Stop local MCP' : 'Start local MCP'}</button><button type="button" className="connection-action-secondary" disabled={busy || (!credential && !tunnelRunning)} onClick={onTunnelToggle}>{tunnelRunning ? <Square size={15} /> : <Play size={15} />}{tunnelRunning ? 'Stop tunnel' : 'Start tunnel'}</button><button type="button" className="connection-action-secondary" disabled={busy || !credential} onClick={onDiagnose}><ShieldCheck size={15} /> Diagnose</button></div>
    </section>
    <div className="connection-detail-list">
      <Disclosure id="local-mcp-details" title="Local MCP details" hint="Endpoint, authentication and client activity" reducedMotion={reducedMotion} fluid={fluid}><dl className="connection-detail-facts"><div><dt>Endpoint</dt><dd><code>{server?.endpoint ?? `http://127.0.0.1:${port}/mcp`}</code></dd></div><div><dt>Client activity</dt><dd>{server?.client_seen ? 'Local request observed' : 'No local requests observed'}</dd></div><div><dt>Authentication</dt><dd><LockKeyhole size={14} /> Bearer token required</dd></div></dl>{server?.error && <p className="connection-detail-error">{server.error}</p>}<p className="connection-detail-note">The endpoint listens on this device's loopback interface. File changes and task runs still require their existing local approvals.</p></Disclosure>
      <Disclosure id="secure-tunnel-details" title="Secure Tunnel details" hint={`${tunnelLabel} · setup, diagnostics and output`} reducedMotion={reducedMotion} fluid={fluid}><dl className="connection-detail-facts"><div><dt>Profile</dt><dd><code>{tunnel?.config.profile ?? 'mcp-code'}</code></dd></div><div><dt>Local target</dt><dd><code>127.0.0.1:{server?.port ?? port}</code></dd></div><div><dt>Credential</dt><dd>{credential ? 'Available in app environment' : 'Not available in app environment'}</dd></div></dl>{!credential && <p className="connection-setup-note">Set <code>CONTROL_PLANE_API_KEY</code> in the application environment and restart MCP Code. The value is never shown here.</p>}{tunnel?.error && <p className="connection-detail-error">{tunnel.error}</p>}<div className="connection-steps"><strong>To check the connection</strong><ol><li>Start Local MCP.</li><li>Start Secure Tunnel when the credential is available.</li><li>Run diagnostics and send a request from ChatGPT.</li></ol></div>{diagnostics && <div className="connection-output"><strong>Latest diagnostics</strong><pre>{diagnostics}</pre></div>}{tunnel?.logs.length ? <div className="connection-output"><strong>Sanitized tunnel output</strong><pre>{tunnel.logs.join('\n')}</pre></div> : <p className="connection-no-output"><TerminalSquare size={15} /> No tunnel output yet.</p>}<button type="button" className="connection-settings-link" onClick={onDiagnose} disabled={busy || !credential}>Run diagnostics <ArrowRight size={14} /></button></Disclosure>
    </div>
  </div>
}
