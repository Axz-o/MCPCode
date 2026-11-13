import { useEffect, useState } from 'react'
import { BotAvatar } from 'bot-avatars'
import { AnimatePresence, motion } from 'motion/react'
import { Activity, ArrowRight, Check, ChevronDown, ChevronRight, Folder, FolderPlus, GitBranch, Link2, Play, Square, TerminalSquare } from 'lucide-react'
import type { Event, Project, ServerStatus, Task, TunnelStatus } from './api'
import { gentle } from './motion'

interface Props {
  projects: Project[]
  events: Event[]
  tasks: Task[]
  server: ServerStatus
  tunnel: TunnelStatus | null
  pendingChanges: number
  pendingTasks: number
  busy: boolean
  motionOff: boolean
  onAddProject: () => void
  onProject: (id: number) => void
  onProjects: () => void
  onChanges: () => void
  onTasks: () => void
  onActivity: () => void
  onConnections: () => void
  onMcpToggle: () => void
}

export function SimpleHome({ projects, events, tasks, server, tunnel, pendingChanges, pendingTasks, busy, motionOff, onAddProject, onProject, onProjects, onChanges, onTasks, onActivity, onConnections, onMcpToggle }: Props) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [windowActive, setWindowActive] = useState(document.visibilityState === 'visible' && document.hasFocus())
  const [systemMotionOff, setSystemMotionOff] = useState(window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const update = () => setWindowActive(document.visibilityState === 'visible' && document.hasFocus())
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
    }
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = (event: MediaQueryListEvent) => setSystemMotionOff(event.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const running = server.state === 'running'
  const starting = server.state === 'starting'
  const failed = server.state === 'error'
  const runningTasks = tasks.filter(task => task.status === 'running').length
  const recentEvent = events[0]

  return <div className="simple-home">
    <div className="simple-home-intro">
      <div><span className="simple-overline">YOUR WORKSPACE</span><h1>Home</h1><p>{projects.length === 0 ? 'Add a local project to get started.' : `${projects.length} ${projects.length === 1 ? 'project' : 'projects'} on this computer`}</p></div>
      <button type="button" className="simple-add-button" onClick={onAddProject}><FolderPlus size={17} /> Add project</button>
    </div>

    <motion.section layout transition={gentle} className={`simple-connection ${running ? 'is-running' : failed ? 'has-error' : ''}`} aria-label="MCP server connection">
      <div className="simple-connection-main">
        <div className="simple-connection-icon"><motion.span animate={{ scale: running && !motionOff ? 1.08 : 1 }} transition={gentle}><Link2 size={22} strokeWidth={1.8} /></motion.span></div>
        <div className="simple-connection-copy"><span className="simple-overline">LOCAL CONNECTION</span><h2>{running ? 'MCP server is running' : starting ? 'Starting the MCP server…' : failed ? 'MCP server needs attention' : 'MCP server is off'}</h2><p>{running ? 'Your projects are available to authorized clients. Changes still need your approval.' : failed ? 'Open connection details to see what happened.' : 'Start it when you want to use MCP Code with an AI client.'}</p></div>
        <div className="simple-connection-actions"><button type="button" className="simple-primary-action" disabled={busy || starting} onClick={onMcpToggle}>{running ? <Square size={15} /> : <Play size={15} fill="currentColor" />}{running ? 'Stop server' : 'Start server'}</button><button type="button" className="simple-text-action" aria-expanded={detailsOpen} aria-controls="simple-connection-details" onClick={() => setDetailsOpen(value => !value)}>Details <ChevronDown size={14} className={detailsOpen ? 'rotated' : ''} /></button></div>
      </div>
      <AnimatePresence initial={false}>{detailsOpen && <motion.div id="simple-connection-details" className="simple-connection-details" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={gentle}><div><span>Local endpoint</span><strong>{server.endpoint ?? 'Not running'}</strong></div><div><span>Client activity</span><strong>{server.client_seen ? 'Observed' : 'None observed'}</strong></div><div><span>Secure Tunnel</span><strong>{tunnel?.state === 'process_running' ? 'Process running · connection unverified' : 'Off'}</strong></div><button type="button" onClick={onConnections}>Open connection guide <ArrowRight size={14} /></button></motion.div>}</AnimatePresence>
    </motion.section>

    <section className="simple-quick-actions" aria-label="Quick actions">
      <button type="button" onClick={onProjects}><span className="simple-quick-icon"><Folder size={19} strokeWidth={1.7} /></span><span><strong>My projects</strong><small>{projects.length ? `${projects.length} available` : 'Add your first'}</small></span><ArrowRight size={16} className="simple-quick-arrow" /></button>
      <button type="button" onClick={onChanges}><span className="simple-quick-icon"><GitBranch size={19} strokeWidth={1.7} /></span><span><strong>Review changes</strong><small>{pendingChanges ? `${pendingChanges} waiting for review` : 'Nothing waiting'}</small></span><ArrowRight size={16} className="simple-quick-arrow" /></button>
      <button type="button" onClick={onTasks}><span className="simple-task-avatar"><BotAvatar type="square" state={runningTasks ? 'working' : 'default'} size={32} shading="plastic" paused={motionOff || systemMotionOff || !windowActive} aria-hidden="true" /></span><span><strong>Recent tasks</strong><small>{runningTasks ? `${runningTasks} running` : pendingTasks ? `${pendingTasks} awaiting approval` : tasks.length ? `${tasks.length} in history` : 'No tasks yet'}</small></span><ArrowRight size={16} className="simple-quick-arrow" /></button>
    </section>

    <div className="simple-home-grid">
      <section className="simple-home-section simple-project-section" aria-labelledby="simple-projects-title">
        <div className="simple-section-heading"><div><span className="simple-overline">ON THIS COMPUTER</span><h2 id="simple-projects-title">Projects</h2></div><button type="button" onClick={onProjects}>View all <ArrowRight size={15} /></button></div>
        {projects.length ? <div className="simple-project-list">{projects.slice(0, 4).map(item => <button type="button" key={item.id} className="simple-project-item" onClick={() => onProject(item.id)}><span className="simple-project-icon"><Folder size={18} strokeWidth={1.8} /></span><span className="simple-project-copy"><strong>{item.name}</strong><small>{item.can_read ? 'Read access enabled' : 'Access paused'}</small></span>{!!item.active && <span className="simple-current">Current</span>}<ChevronRight size={17} className="simple-chevron" /></button>)}</div>
          : <div className="simple-project-empty"><Folder size={23} strokeWidth={1.5} /><strong>No projects yet</strong><p>Choose a folder you trust. You can review its permissions before making changes.</p><button type="button" onClick={onAddProject}>Choose a folder <ArrowRight size={15} /></button></div>}
      </section>

      <section className="simple-home-section simple-activity-section" aria-labelledby="simple-activity-title"><div className="simple-section-heading"><div><span className="simple-overline">LATEST</span><h2 id="simple-activity-title">Activity</h2></div><button type="button" onClick={onActivity}>View all <ArrowRight size={15} /></button></div>
        {events.length ? <div className="simple-activity-list">{events.slice(0, 3).map(event => <button type="button" key={event.id} onClick={onActivity}><span className="simple-activity-icon"><Activity size={16} /></span><span><strong>{event.kind.replaceAll('_', ' ')}</strong><small>{event.detail}</small></span><ChevronRight size={15} /></button>)}</div> : <div className="simple-all-clear"><span><Check size={16} strokeWidth={2.2} /></span><div><strong>No activity yet</strong><p>Project events will appear here.</p></div></div>}
        {recentEvent && <span className="simple-activity-footnote">Latest: {new Date(`${recentEvent.created_at.replace(' ', 'T')}Z`).toLocaleString()}</span>}
      </section>
    </div>
    {projects.length === 0 && <section className="simple-setup-note"><TerminalSquare size={18} /><span>After adding a project, start the local server when you are ready to connect an AI client.</span><button type="button" onClick={onConnections}>Learn how <ArrowRight size={14} /></button></section>}
  </div>
}
