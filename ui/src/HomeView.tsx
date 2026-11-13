import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { BotAvatar } from 'bot-avatars'
import { Activity, ArrowRight, ChevronDown, ChevronRight, FolderPlus, Link2, Play, ShieldCheck, Square } from 'lucide-react'
import type { Event, Project, ServerStatus, Task, TunnelStatus } from './api'
import type { AppearanceSettings } from './appearance'
import { type ProjectAppearances, type ProjectAppearanceOverride } from './projectAppearance'
import { ProjectGlyph } from './ProjectGlyph'
import { ProjectAppearanceMenu } from './ProjectAppearanceControls'
import { gentle, spring } from './motion'

interface Props {
  projects: Project[]
  events: Event[]
  tasks: Task[]
  server: ServerStatus
  tunnel: TunnelStatus | null
  pendingChanges: number
  pendingTasks: number
  busy: boolean
  appearance: AppearanceSettings
  projectAppearances: ProjectAppearances
  theme: 'light' | 'dark'
  onProjectAppearance: (project: Project, patch: Partial<ProjectAppearanceOverride>) => void
  onResetProjectAppearance: (project: Project) => void
  onAddProject: () => void
  onProject: (id: number) => void
  onChanges: () => void
  onTasks: () => void
  onActivity: () => void
  onConnections: () => void
  onMcpToggle: () => void
}

function eventSummary(event: Event | undefined) {
  if (!event) return 'No activity yet'
  return event.kind.replaceAll('_', ' ')
}

export function HomeView({ projects, events, tasks, server, tunnel, pendingChanges, pendingTasks, busy, appearance, projectAppearances, theme, onProjectAppearance, onResetProjectAppearance, onAddProject, onProject, onChanges, onTasks, onActivity, onConnections, onMcpToggle }: Props) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [windowActive, setWindowActive] = useState(document.visibilityState === 'visible' && document.hasFocus())
  const systemReduced = useReducedMotion()
  useEffect(() => {
    const update = () => setWindowActive(document.visibilityState === 'visible' && document.hasFocus())
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    return () => { document.removeEventListener('visibilitychange', update); window.removeEventListener('focus', update); window.removeEventListener('blur', update) }
  }, [])
  const running = server.state === 'running'
  const pendingCount = pendingChanges + pendingTasks
  const runningTasks = tasks.filter(task => task.status === 'running').length
  const motionDisabled = appearance.reducedMotion || !!systemReduced
  const transition = motionDisabled ? { duration: 0 } : appearance.motionIntensity === 'fluid' ? spring : gentle
  const latest = events[0]
  const tunnelLabel = tunnel?.state === 'process_running' ? 'Process running · connection unverified' : tunnel?.state === 'error' ? 'Needs attention' : 'Off'
  return <div className={`home-v2 ${appearance.style === 'liquid' ? 'home-liquid' : 'home-native'}`}>
    <header className="home-v2-header"><div><h1>Home</h1><p>{projects.length ? `${projects.length} local ${projects.length === 1 ? 'project' : 'projects'}${pendingCount ? ` · ${pendingCount} awaiting approval` : ''}` : 'Add a local project to begin.'}</p></div>
      {appearance.style === 'liquid' && <button type="button" className="home-connection-pill" aria-expanded={detailsOpen} aria-controls="home-liquid-connection" onClick={() => setDetailsOpen(value => !value)}><span className={`home-status-dot ${running ? 'is-on' : ''}`} />{running ? 'MCP running' : server.state === 'starting' ? 'Starting MCP' : server.state === 'error' ? 'MCP needs attention' : 'MCP stopped'}<ChevronDown size={15} /></button>}
    </header>

    {appearance.style === 'native' ? <div className="home-native-connections" aria-label="Connections">
      <div className="home-native-connection-row"><span className="home-connection-symbol"><Link2 size={19} /></span><span className="home-connection-copy"><strong>MCP server</strong><small>{running ? `Running locally${server.port ? ` · port ${server.port}` : ''}` : server.state === 'error' ? server.error ?? 'Needs attention' : server.state === 'starting' ? 'Starting…' : 'Stopped'}</small></span><span className={`home-state-label ${running ? 'online' : ''}`}>{running ? 'Running' : server.state === 'starting' ? 'Starting' : server.state === 'error' ? 'Error' : 'Off'}</span><button type="button" className="home-connection-action" disabled={busy || server.state === 'starting'} onClick={onMcpToggle}>{running ? <Square size={13} /> : <Play size={13} />}{running ? 'Stop' : 'Start'}</button></div>
      <div className="home-native-connection-row"><span className="home-connection-symbol tunnel"><ShieldCheck size={19} /></span><span className="home-connection-copy"><strong>Secure Tunnel</strong><small>{tunnelLabel}</small></span><button type="button" className="home-connection-link" onClick={onConnections}>Details <ArrowRight size={14} /></button></div>
    </div> : <AnimatePresence initial={false}>{detailsOpen && <motion.section id="home-liquid-connection" className="home-liquid-connection" layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={transition} aria-label="Connection controls"><div><strong>Local MCP server</strong><small>{server.endpoint ?? 'Stopped'} · Bearer authentication required</small></div><button type="button" disabled={busy || server.state === 'starting'} onClick={onMcpToggle}>{running ? <Square size={13} /> : <Play size={13} />}{running ? 'Stop server' : 'Start server'}</button><button type="button" onClick={onConnections}>Tunnel and diagnostics <ArrowRight size={14} /></button></motion.section>}</AnimatePresence>}

    <div className="home-v2-columns"><div className="home-v2-primary"><div className="home-list-heading"><h2>Projects</h2><button type="button" onClick={onAddProject}><FolderPlus size={17} /> Add project</button></div>
      <div className="home-project-list">{projects.length ? projects.slice(0, 5).map(item => <div className="home-project-row" key={item.id}><button type="button" className="home-project-main" onClick={() => onProject(item.id)}><ProjectGlyph project={item} overrides={projectAppearances} defaults={appearance} theme={theme} /><span className="home-project-copy"><strong>{item.name}</strong><small>{item.root}</small></span>{!!item.active && <span className="home-project-current">Current</span>}<ChevronRight size={16} /></button><ProjectAppearanceMenu project={item} overrides={projectAppearances} defaults={appearance} onChange={onProjectAppearance} onReset={onResetProjectAppearance} /></div>) : <div className="home-project-empty"><strong>No projects yet</strong><p>Choose a trusted folder. Its permissions remain under your control.</p><button type="button" onClick={onAddProject}>Add project <ArrowRight size={14} /></button></div>}</div>
      <button type="button" className="home-activity-line" onClick={onActivity}><span className="home-status-dot" /><span><strong>{eventSummary(latest)}</strong>{latest && <small>{latest.detail}</small>}</span>{latest && <time>{new Date(latest.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}<ChevronRight size={15} /></button>
    </div>{appearance.style === 'liquid' && <aside className="home-v2-rail">{appearance.botAvatar && <span className="home-bot-avatar"><BotAvatar type="square" state={runningTasks ? 'working' : 'default'} size={75} color="#9aafc6" brightness={1.2} saturation={0.7} shading="plastic" paused={motionDisabled || !windowActive} aria-hidden="true" /></span>}<h2>{running ? 'Workspace ready' : 'Local server off'}</h2><p>{running ? 'MCP is available to authorized clients. Changes still need local approval.' : 'Start MCP when you want to connect an AI client.'}</p><div className="home-rail-divider" /><button type="button" onClick={onChanges}><ShieldCheck size={17} /><span><strong>Change approvals</strong><small>{pendingChanges ? `${pendingChanges} awaiting review` : 'No changes waiting'}</small></span><ArrowRight size={15} /></button><button type="button" onClick={onTasks}><Activity size={17} /><span><strong>Tasks</strong><small>{runningTasks ? `${runningTasks} running` : pendingTasks ? `${pendingTasks} awaiting approval` : 'No tasks waiting'}</small></span><ArrowRight size={15} /></button></aside>}</div>
  </div>
}
