import { useCallback, useEffect, useRef, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { BorderBeam } from 'border-beam'
import { ThinkingOrb } from 'thinking-orbs'
import { Liquid } from 'liquid-gooey'
import {
  ArrowUp, Check, ChevronDown, CircleAlert, FilePenLine,
  FolderPlus, KeyRound, Minus, MoreHorizontal, PanelLeftClose,
  PanelLeftOpen, Settings2, ShieldCheck, Square, X
} from 'lucide-react'
import { addedProjectId, call, type Change, type Snapshot, type Task, type TunnelStatus } from './api'
import { loadAppearance, saveAppearance, type AppearanceSettings, type ProjectColor, type ProjectIconName } from './appearance'
import {
  loadProjectAppearances, saveProjectAppearances, getProjectAppearance,
  projectColors, projectIcons, type ProjectAppearances
} from './projectAppearance'
import { ProjectGlyph } from './ProjectGlyph'
import { MicoAvatar } from './MicoAvatar'
import { gentle } from './motion'
import './chat.css'

type ChatMessage = { id: number; project_id: number; role: 'user' | 'assistant'; content: string; model: string | null; created_at: string }
type ChatStatus = { provider: string; model: string; configured: boolean }
type AvailableTask = { key: string; command: string[]; requires_local_approval: boolean }
type SettingsTab = 'connections' | 'permissions' | 'appearance'

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const windowHandle = isTauri ? getCurrentWindow() : null
const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)

// ── Utility ───────────────────────────────────────────────────────────────

function formatTime(value: string) {
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// ── Sub-components ────────────────────────────────────────────────────────

function ChatTitlebar({ name, sidebar, onSidebar }: { name: string; sidebar: boolean; onSidebar: () => void }) {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    if (!mac && windowHandle) void windowHandle.isMaximized().then(setMaximized).catch(() => {})
  }, [])
  if (mac) return null
  return (
    <div className="chat-titlebar">
      <button
        type="button"
        className="chat-window-control"
        aria-label={sidebar ? 'Hide projects' : 'Show projects'}
        onClick={onSidebar}
      >
        {sidebar ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
      </button>
      <button
        type="button"
        className="chat-drag"
        aria-label="Drag window"
        onMouseDown={event => {
          if (!windowHandle || event.buttons !== 1) return
          if (event.detail === 2) void windowHandle.toggleMaximize().then(() => windowHandle.isMaximized().then(setMaximized)).catch(() => {})
          else void windowHandle.startDragging().catch(() => {})
        }}
      >
        <span>MCP Code</span>
        <span className="chat-titlebar-divider">/</span>
        <span>{name}</span>
      </button>
      <div className="chat-window-controls">
        <button type="button" aria-label="Minimize" onClick={() => void windowHandle?.minimize().catch(() => {})}>
          <Minus size={14} />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void windowHandle?.toggleMaximize().then(() => windowHandle.isMaximized().then(setMaximized)).catch(() => {})}
        >
          <Square size={11} />
        </button>
        <button type="button" aria-label="Close" onClick={() => void windowHandle?.close().catch(() => {})}>
          <X size={15} />
        </button>
      </div>
    </div>
  )
}

function ProjectActions({ theme, reduced, onEdit, onPermissions }: {
  theme: 'light' | 'dark'; reduced: boolean; onEdit: () => void; onPermissions: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) setOpen(false)
    }
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onEscape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', onEscape) }
  }, [open])
  return <div className="chat-project-actions" ref={root}>
    <Liquid blur={reduced ? 0 : 5} contrast={18} fill={theme === 'dark' ? '#242428' : '#e6e7e7'} className="chat-liquid-group">
      <Liquid.Item className="chat-liquid-item" x={open ? 39 : 0} transition={reduced ? { duration: 0 } : 'smooth'}>
        <button type="button" className="chat-liquid-button" aria-label="Edit project" title="Edit project" aria-hidden={!open} tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); onEdit() }}><FilePenLine size={15} /></button>
      </Liquid.Item>
      <Liquid.Item className="chat-liquid-item" x={open ? 78 : 0} transition={reduced ? { duration: 0 } : 'smooth'}>
        <button type="button" className="chat-liquid-button" aria-label="Project permissions" title="Project permissions" aria-hidden={!open} tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); onPermissions() }}><ShieldCheck size={15} /></button>
      </Liquid.Item>
      <Liquid.Item className="chat-liquid-item">
        <button type="button" className="chat-liquid-button" aria-label="Project actions" aria-expanded={open} title="Project actions" onClick={() => setOpen(value => !value)}><MoreHorizontal size={18} /></button>
      </Liquid.Item>
    </Liquid>
  </div>
}

// ── Main App ──────────────────────────────────────────────────────────────

function App() {
  // State
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [projectId, setProjectId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [chatStatus, setChatStatus] = useState<ChatStatus | null>(null)
  const [tunnel, setTunnel] = useState<TunnelStatus | null>(null)
  const [draft, setDraft] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [orbActive, setOrbActive] = useState(false)
  const [beamActive, setBeamActive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<SettingsTab | null>(null)
  const [editingProject, setEditingProject] = useState(false)
  const [projectNameDraft, setProjectNameDraft] = useState('')
  const [projectIconDraft, setProjectIconDraft] = useState<ProjectIconName>('folder')
  const [projectColorDraft, setProjectColorDraft] = useState<ProjectColor>('slate')
  const [projectColorChanged, setProjectColorChanged] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [appearance, setAppearance] = useState<AppearanceSettings>(loadAppearance)
  const [projectAppearances, setProjectAppearances] = useState<ProjectAppearances>(loadProjectAppearances)
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [confirm, setConfirm] = useState<{ title: string; detail: string; action: () => Promise<unknown> } | null>(null)
  const [changeDiff, setChangeDiff] = useState<{ id: number; text: string } | null>(null)
  const [availableTasks, setAvailableTasks] = useState<AvailableTask[]>([])

  // Refs
  const endRef = useRef<HTMLDivElement>(null)
  const activeProjectRef = useRef<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Derived
  const reduced = useReducedMotion() || appearance.reducedMotion
  const theme = appearance.theme === 'system' ? (systemDark ? 'dark' : 'light') : appearance.theme
  const project = snapshot?.projects.find(item => item.id === projectId) ?? null
  const projectChanges = snapshot?.changes.filter(item => item.project_id === projectId) ?? []
  const projectTasks = snapshot?.tasks.filter(item => item.project_id === projectId) ?? []
  const pendingChanges = projectChanges.filter(item => item.status === 'pending')
  const pendingTasks = projectTasks.filter(item => item.status === 'pending')
  const runningTasks = projectTasks.filter(item => item.status === 'running')
  const pendingCount = pendingChanges.length + pendingTasks.length
  const micoState: 'working' | 'error' | 'idle' | 'sleeping' =
    runningTasks.length > 0 || busy ? 'working'
    : error ? 'error'
    : messages.length > 0 ? 'idle'
    : 'sleeping'

  // Effects
  const refresh = useCallback(async () => {
    try {
      const result = await call<Snapshot>('snapshot')
      setSnapshot(result)
      setProjectId(current =>
        current && result.projects.some(item => item.id === current)
          ? current
          : result.projects.find(item => item.active)?.id ?? result.projects[0]?.id ?? null
      )
    } catch (cause) { setError(`Local backend unavailable: ${String(cause)}`) }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3500)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    void call<ChatStatus>('chat_status').then(setChatStatus).catch(cause => setError(String(cause)))
  }, [])

  useEffect(() => {
    void invoke<TunnelStatus>('tunnel_status').then(setTunnel).catch(() => {})
  }, [settings])

  useEffect(() => {
    if (!projectId) return
    let active = true
    void call<ChatMessage[]>('chat_history', { project_id: projectId })
      .then(result => { if (active) setMessages(result) })
      .catch(cause => { if (active) setError(String(cause)) })
    return () => { active = false }
  }, [projectId])

  useEffect(() => { activeProjectRef.current = projectId }, [projectId])
  useEffect(() => {
    if (!busy) return
    const orb = window.setTimeout(() => setOrbActive(true), 2000)
    const beam = window.setTimeout(() => setBeamActive(true), 3000)
    return () => { window.clearTimeout(orb); window.clearTimeout(beam) }
  }, [busy])

  useEffect(() => {
    if (!projectId) return
    let active = true
    void call<{ tasks: AvailableTask[] }>('list_available_tasks', { project_id: projectId })
      .then(result => { if (active) setAvailableTasks(result.tasks) })
      .catch(() => { if (active) setAvailableTasks([]) })
    return () => { active = false }
  }, [projectId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'end' })
  }, [messages, busy, reduced])

  useEffect(() => { saveAppearance(appearance) }, [appearance])
  useEffect(() => { saveProjectAppearances(projectAppearances) }, [projectAppearances])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.style = appearance.style
    document.documentElement.dataset.accent = appearance.accent
    document.documentElement.dataset.density = appearance.density
    document.documentElement.dataset.typeSize = appearance.typeSize
    document.documentElement.dataset.reducedMotion = reduced ? 'true' : 'false'
    document.documentElement.style.colorScheme = theme
  }, [theme, appearance, reduced])

  // Auto-grow textarea
  function handleTextareaInput(e: React.FormEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }

  // Handlers
  async function addProject() {
    try {
      const root = await open({ directory: true, multiple: false, title: 'Choose a project folder' })
      if (typeof root !== 'string') return
      const result = await call<unknown>('add_project', { root })
      const id = addedProjectId(result)
      if (id === null) throw new Error('Invalid project response')
      await call('set_active', { project_id: id })
      activeProjectRef.current = id
      setProjectId(id)
      await refresh()
    } catch (cause) { setError(String(cause)) }
  }

  async function selectProject(id: number) {
    activeProjectRef.current = id
    setProjectId(id)
    setDraft('')
    setError(null)
    try {
      await call('set_active', { project_id: id })
      await refresh()
    } catch (cause) { setError(String(cause)) }
  }

  async function send() {
    const text = draft.trim()
    if (!project || !text || busy || !chatStatus?.configured) return
    setBusy(true)
    setError(null)
    try {
      const exchange = await call<ChatMessage[]>('chat_send', { project_id: project.id, text })
      if (activeProjectRef.current === project.id) {
        setMessages(current => [...current, ...exchange])
        setDraft('')
        if (textareaRef.current) textareaRef.current.style.height = 'auto'
      }
    } catch (cause) { setError(String(cause)) }
    finally { setBusy(false); setOrbActive(false); setBeamActive(false) }
  }

  async function connectKey() {
    try {
      setChatStatus(await call<ChatStatus>('chat_set_key', { key: keyDraft.trim() }))
      setKeyDraft('')
      setError(null)
    } catch (cause) { setError(String(cause)) }
  }

  async function runAction(method: string, params: Record<string, string | number | boolean | { [key: string]: boolean }> = {}) {
    try {
      await call(method, params)
      await refresh()
      setError(null)
    } catch (cause) { setError(String(cause)) }
  }

  function confirmAction(title: string, detail: string, action: () => Promise<unknown>) {
    setConfirm({ title, detail, action })
  }

  async function approveChange(change: Change) {
    if (!changeDiff || changeDiff.id !== change.id) {
      setError('Review the diff before approving this change.')
      return
    }
    confirmAction(
      'Approve file change?',
      `${change.kind} · ${change.path}\nThe backend will check project permissions and file state again.`,
      () => runAction('approve_change', { change_id: change.id })
    )
  }

  function approveTask(task: Task) {
    const command = availableTasks.find(item => item.key === task.task_key)?.command
    if (!command) {
      setError('The fixed command is no longer available. This task cannot be approved here.')
      return
    }
    confirmAction(
      'Run approved task?',
      `${task.task_key}\n${command.join(' ')}\n\nThis fixed command runs as your local user. Continue only for a trusted project.`,
      () => runAction('approve_task', { task_id: task.id })
    )
  }

  // ── Render ────────────────────────────────────────────────────────────

  return (
    <div className={`chat-app ${sidebar ? '' : 'chat-sidebar-hidden'}`}>

      {/* Titlebar */}
      <ChatTitlebar
        name={project?.name ?? 'Chat'}
        sidebar={sidebar}
        onSidebar={() => setSidebar(value => !value)}
      />

      <div className="chat-frame">

        {/* ── Sidebar ── */}
        <aside className="chat-sidebar" aria-label="Projects">

          {/* Brand */}
          <div className="chat-sidebar-brand">
            <div className="chat-brand-logo">
              <img src="/interface-logo.png" alt="MCP Code" onError={e => { e.currentTarget.style.display = 'none' }} />
            </div>
            <div className="chat-sidebar-brand-text">
              <strong>MCP Code</strong>
            </div>
          </div>

          {/* Projects heading */}
          <div className="chat-sidebar-heading">
            <span>Projects</span>
            <button
              type="button"
              className="chat-icon-button"
              aria-label="Add project"
              title="Add project"
              onClick={() => void addProject()}
            >
              <FolderPlus size={16} />
            </button>
          </div>

          {/* Project list */}
          <div className="chat-project-list">
            {snapshot?.projects.map(item => (
              <button
                type="button"
                key={item.id}
                className={`chat-project-row ${item.id === projectId ? 'selected' : ''}`}
                onClick={() => void selectProject(item.id)}
                aria-current={item.id === projectId ? 'page' : undefined}
              >
                <ProjectGlyph project={item} overrides={projectAppearances} defaults={appearance} theme={theme} size={18} />
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.root}</small>
                </span>
                {item.id === projectId && <span className="chat-project-selected-dot" />}
              </button>
            ))}
            {snapshot && !snapshot.projects.length && (
              <p className="chat-sidebar-empty">Add a local folder to begin.</p>
            )}
          </div>

          {/* Footer */}
          <div className="chat-sidebar-foot">
            <button type="button" onClick={() => setSettings('connections')}>
              <span className={`chat-health-dot ${chatStatus?.configured ? 'online' : ''}`} />
              {chatStatus?.configured ? 'API connected' : 'Connect AI'}
              <ChevronDown size={13} />
            </button>
            <button
              type="button"
              className="chat-icon-button"
              aria-label="Settings"
              title="Settings"
              onClick={() => setSettings('connections')}
            >
              <Settings2 size={17} />
            </button>
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="chat-main">

          {/* Header */}
          <header className="chat-header">
            <div className="chat-header-project">
              <button
                type="button"
                className="chat-project-toggle"
                onClick={() => setSidebar(value => !value)}
                aria-label={sidebar ? 'Hide projects' : 'Show projects'}
              >
                {sidebar ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
              </button>
              <div>
                <strong>{project?.name ?? 'Choose a project'}</strong>
              </div>
              {project && (
                <ProjectActions key={project.id} theme={theme} reduced={reduced} onPermissions={() => setSettings('permissions')}
                  onEdit={() => {
                    const current = getProjectAppearance(project, projectAppearances, appearance)
                    setProjectNameDraft(project.name)
                    setProjectIconDraft(current.icon)
                    setProjectColorDraft(current.palette.id)
                    setProjectColorChanged(false)
                    setEditingProject(true)
                  }}
                />
              )}
            </div>
            <div className="chat-header-actions">
              <button
                type="button"
                className="chat-model-button"
                onClick={() => { window.location.search = '' }}
                aria-label="Return to Aurora UI"
              >
                <span>Aurora UI</span>
              </button>
              <button
                type="button"
                className="chat-model-button"
                onClick={() => setSettings('connections')}
                aria-label="AI model and connection"
              >
                <span className={`chat-health-dot ${chatStatus?.configured ? 'online' : ''}`} />
                <span>{chatStatus?.configured ? chatStatus.model : 'No AI connected'}</span>
                <ChevronDown size={13} />
              </button>
              <button
                type="button"
                className="chat-icon-button chat-settings-button"
                aria-label="Settings"
                onClick={() => setSettings('connections')}
              >
                <Settings2 size={17} />
              </button>
            </div>
          </header>

          {/* Error banner */}
          {error && (
            <div className="chat-error" role="alert">
              <CircleAlert size={16} />
              <span>{error}</span>
              <button type="button" aria-label="Dismiss error" onClick={() => setError(null)}>
                <X size={14} />
              </button>
            </div>
          )}

          {/* Approval notice */}
          {project && pendingCount > 0 && (
            <div className="chat-approval-notice">
              <ShieldCheck size={15} />
              <span>{pendingCount} {pendingCount === 1 ? 'item needs' : 'items need'} your approval</span>
              <button type="button" onClick={() => setSettings('permissions')}>
                Review <ChevronDown size={13} />
              </button>
            </div>
          )}

          {/* Transcript */}
          <div className="chat-transcript" role="region" aria-label="Conversation history">
            <div className="chat-transcript-inner">

              {/* Empty states */}
              {!project ? (
                <div className="chat-welcome">
                  <div className="mico-wrap" data-state={micoState}>
                    <MicoAvatar state="sleeping" size={88} reducedMotion={reduced} />
                  </div>
                  <h1>Start with a project.</h1>
                  <p>Choose a local folder. MCP Code keeps file changes and tasks behind your approval.</p>
                  <button type="button" className="chat-primary" onClick={() => void addProject()}>
                    <FolderPlus size={16} /> Add project
                  </button>
                </div>
              ) : messages.length === 0 ? (
                <div className="chat-welcome">
                  <div className="mico-wrap" data-state={micoState}>
                    <MicoAvatar
                      state={micoState === 'working' ? 'working' : 'default'}
                      size={88}
                      reducedMotion={reduced}
                      label={busy ? 'Mico is thinking' : 'Mico is ready'}
                    />
                  </div>
                  <h1>What shall we work on?</h1>
                  <p>Ask about {project.name}. This chat can discuss your code; it does not read or edit files automatically.</p>
                  <div className="chat-welcome-island">
                    <BorderBeam className="chat-composer-beam" size="line" colorVariant="mono" strength={0.35} active={beamActive && busy && !reduced} theme={theme}>
                    <div className="chat-composer">
                      <textarea
                        ref={textareaRef}
                        aria-label="Message to Mico"
                        placeholder={
                          !chatStatus?.configured
                            ? 'Connect OpenAI API in Settings to message Mico…'
                            : `Ask Mico about ${project.name}…`
                        }
                        value={draft}
                        onChange={event => setDraft(event.target.value)}
                        onInput={handleTextareaInput}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            if (chatStatus?.configured) void send()
                            else setSettings('connections')
                          }
                        }}
                        disabled={busy}
                        rows={1}
                        maxLength={6000}
                      />
                      <div className="chat-composer-bottom">
                        {!chatStatus?.configured ? (
                          <button
                            type="button"
                            className="chat-composer-connect-link"
                            onClick={() => setSettings('connections')}
                          >
                            <KeyRound size={13} />
                            <span>Connect OpenAI API key</span>
                          </button>
                        ) : (
                          <span>Enter to send · Shift+Enter for new line</span>
                        )}
                        <button
                          type="button"
                          className="chat-composer-send"
                          aria-label={!chatStatus?.configured ? 'Connect API key' : busy ? 'Generating response' : 'Send message'}
                          disabled={busy || (chatStatus?.configured ? !draft.trim() : false)}
                          onClick={() => {
                            if (!chatStatus?.configured) setSettings('connections')
                            else void send()
                          }}
                        >
                          {!chatStatus?.configured ? <KeyRound size={14} /> : <ArrowUp size={16} />}
                        </button>
                      </div>
                    </div>
                    </BorderBeam>
                    <div className="chat-welcome-activity" role="status" aria-live="polite">
                      {busy && <>
                        {orbActive && !reduced && <span className="chat-thinking-orb" aria-hidden="true"><ThinkingOrb state="working" size={20} theme={theme} paused={!busy} /></span>}
                        <span>Mico is responding</span>
                      </>}
                    </div>
                  </div>
                </div>
              ) : (
                /* Messages */
                <div className="chat-messages">
                  {messages.map(message => (
                    <article key={message.id} className={`chat-message chat-message-${message.role}`}>
                      <div className="chat-message-avatar">
                        {message.role === 'assistant'
                          ? <MicoAvatar state="default" size={34} reducedMotion={reduced} label="Mico" />
                          : <span>You</span>
                        }
                      </div>
                      <div className="chat-message-body">
                        <div className="chat-message-meta">
                          <strong>{message.role === 'assistant' ? 'Mico' : 'You'}</strong>
                          <time dateTime={`${message.created_at.replace(' ', 'T')}Z`}>
                            {formatTime(message.created_at)}
                          </time>
                        </div>
                        <p>{message.content}</p>
                      </div>
                    </article>
                  ))}
                  {busy && (
                    <div className="chat-thinking">
                      <div className="chat-message-avatar">
                        <MicoAvatar state="working" size={28} reducedMotion={reduced} label="Mico is thinking" />
                      </div>
                      {orbActive && !reduced
                        ? <span className="chat-thinking-orb" aria-hidden="true"><ThinkingOrb state="working" size={20} theme={theme} paused={!busy} /></span>
                        : <span className="chat-thinking-dots" aria-hidden="true"><span /><span /><span /></span>}
                      <span className="chat-thinking-label">Mico is responding</span>
                    </div>                  )}
                </div>
              )}

              {/* Work feed — only shown in transcript when messages exist; in empty state, accessed via header or settings */}
              {project && messages.length > 0 && (pendingCount > 0 || runningTasks.length > 0 || projectChanges.some(item => item.status === 'approved')) && (
                <section className="chat-work-feed" aria-label="Project work">
                  <div className="chat-work-feed-heading">
                    <strong>Project work</strong>
                    <span>Local records</span>
                  </div>
                  {runningTasks.map(task => (
                    <div className="chat-work-row" key={`running-${task.id}`}>
                      <span className="chat-work-icon"><ShieldCheck size={15} /></span>
                      <div>
                        <strong>{task.task_key}</strong>
                        <small>Running locally{task.output ? ` · ${task.output.slice(-100)}` : ''}</small>
                      </div>
                      <button type="button" onClick={() => void runAction('cancel_task', { task_id: task.id })}>
                        Cancel
                      </button>
                    </div>
                  ))}
                  {pendingChanges.map(change => (
                    <div className="chat-work-row-wrap" key={`change-${change.id}`}>
                      <div className="chat-work-row">
                        <span className="chat-work-icon"><FilePenLine size={15} /></span>
                        <div>
                          <strong>{change.path}</strong>
                          <small>{change.kind} · change awaits your approval</small>
                        </div>
                        <button
                          type="button"
                          onClick={() => void call<{ diff: string }>('get_change_diff', { change_id: change.id })
                            .then(result => setChangeDiff({ id: change.id, text: result.diff }))
                            .catch(cause => setError(String(cause)))}
                        >
                          Review
                        </button>
                      </div>
                      {changeDiff?.id === change.id && (
                        <div className="chat-work-detail">
                          <pre>{changeDiff.text}</pre>
                          <div>
                            <button
                              type="button"
                              onClick={() => confirmAction(
                                'Reject file change?',
                                `${change.path} will not be applied.`,
                                () => runAction('reject_change', { change_id: change.id })
                              )}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="chat-primary"
                              onClick={() => void approveChange(change)}
                            >
                              Approve change
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {pendingTasks.map(task => (
                    <div className="chat-work-row" key={`task-${task.id}`}>
                      <span className="chat-work-icon"><ShieldCheck size={15} /></span>
                      <div>
                        <strong>{task.task_key}</strong>
                        <small>Fixed task · awaiting local approval</small>
                      </div>
                      <button
                        type="button"
                        onClick={() => confirmAction(
                          'Reject task?',
                          task.task_key,
                          () => runAction('reject_task', { task_id: task.id })
                        )}
                      >
                        Reject
                      </button>
                      <button type="button" onClick={() => approveTask(task)}>Review & run</button>
                    </div>
                  ))}
                  {projectChanges.filter(item => item.status === 'approved').slice(0, 3).map(change => (
                    <div className="chat-work-row" key={`approved-${change.id}`}>
                      <span className="chat-work-icon"><Check size={15} /></span>
                      <div>
                        <strong>{change.path}</strong>
                        <small>Approved {change.kind}</small>
                      </div>
                    </div>                  ))}
                </section>
              )}

              <div ref={endRef} />
            </div>
          </div>

          {/* Bottom Composer — only visible when there are messages */}
          {messages.length > 0 && (
            <div className="chat-composer-area">
              <BorderBeam className="chat-composer-beam" size="line" colorVariant="mono" strength={0.35} active={beamActive && busy && !reduced} theme={theme}>
              <div className="chat-composer">
                <textarea
                  ref={textareaRef}
                  aria-label="Message to Mico"
                  placeholder={
                    !project ? 'Choose a project first'
                    : !chatStatus?.configured ? 'Connect OpenAI API in Settings to message Mico…'
                    : `Ask Mico about ${project.name}…`
                  }
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                  onInput={handleTextareaInput}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      if (!chatStatus?.configured) setSettings('connections')
                      else void send()
                    }
                  }}
                  disabled={!project || busy}
                  rows={1}
                  maxLength={6000}
                />
                <div className="chat-composer-bottom">
                  {!chatStatus?.configured ? (
                    <button
                      type="button"
                      className="chat-composer-connect-link"
                      onClick={() => setSettings('connections')}
                    >
                      <KeyRound size={13} />
                      <span>Connect OpenAI API key</span>
                    </button>
                  ) : (
                    <span>{project ? 'Enter to send · Shift+Enter for new line' : 'Local projects stay on your device'}</span>
                  )}
                  <button
                    type="button"
                    className="chat-composer-send"
                    aria-label={!chatStatus?.configured ? 'Connect API key' : busy ? 'Generating response' : 'Send message'}
                    disabled={!project || busy || (chatStatus?.configured ? !draft.trim() : false)}
                    onClick={() => {
                      if (!chatStatus?.configured) setSettings('connections')
                      else void send()
                    }}
                  >
                    {!chatStatus?.configured ? <KeyRound size={14} /> : <ArrowUp size={16} />}
                  </button>
                </div>
              </div>
              </BorderBeam>
              <p className="chat-composer-note">
                Only your messages and the project name are sent to OpenAI. File access and task execution stay under local controls.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* ── Settings Panel ── */}
      <AnimatePresence>
        {settings && (
          <>
            <motion.div
              className="chat-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSettings(null)}
            />
            <motion.aside
              className="chat-settings"
              role="dialog"
              aria-modal="true"
              aria-label="Settings"
              initial={reduced ? false : { x: 420 }}
              animate={{ x: 0 }}
              exit={reduced ? { opacity: 0 } : { x: 420 }}
              transition={gentle}
            >
              <div className="chat-settings-head">
                <div>
                  <h2>Settings</h2>
                </div>
                <button type="button" aria-label="Close settings" onClick={() => setSettings(null)}>
                  <X size={18} />
                </button>
              </div>

              <div className="chat-settings-tabs" role="tablist" aria-label="Settings sections">
                {(['connections', 'permissions', 'appearance'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={settings === tab}
                    onClick={() => setSettings(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <div className="chat-settings-scroll">
                {settings === 'connections' && (
                  <>
                    <section className="chat-settings-section">
                      <h3>OpenAI API</h3>
                      <p>Chat uses {chatStatus?.model ?? 'the configured model'} through the OpenAI Responses API. An API key is required; ChatGPT sign-in and the MCP tunnel do not supply one.</p>
                      <div className={`chat-connection-state ${chatStatus?.configured ? 'connected' : ''}`}>
                        <span className="chat-health-dot" />
                        {chatStatus?.configured ? 'API key configured for this session' : 'No API key configured'}
                      </div>
                      <label className="chat-field">
                        API key
                        <input
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          value={keyDraft}
                          onChange={event => setKeyDraft(event.target.value)}
                          placeholder="sk-…"
                        />
                      </label>
                      <div className="chat-settings-actions">
                        <button
                          type="button"
                          className="chat-primary"
                          disabled={!keyDraft.trim()}
                          onClick={() => void connectKey()}
                        >
                          Connect
                        </button>
                        <button
                          type="button"
                          disabled={!chatStatus?.configured}
                          onClick={() => void call<ChatStatus>('chat_clear_key').then(setChatStatus).catch(cause => setError(String(cause)))}
                        >
                          Clear session key
                        </button>
                      </div>
                      <small>The key stays in backend memory for this app session; it is not saved in project data. OPENAI_API_KEY from the app environment is also supported.</small>
                    </section>
                    <section className="chat-settings-section">
                      <h3>Local MCP</h3>
                      <p>Optional for external MCP clients. Chat works through the API independently.</p>
                      <div className="chat-settings-line">
                        <span>
                          {snapshot?.server.state === 'running'
                            ? `Running on 127.0.0.1:${snapshot.server.port}`
                            : snapshot?.server.state === 'error'
                            ? snapshot.server.error
                            : 'Stopped'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void runAction(
                            snapshot?.server.state === 'running' ? 'stop_mcp' : 'start_mcp',
                            snapshot?.server.state === 'running' ? {} : { port: 8765 }
                          )}
                        >
                          {snapshot?.server.state === 'running' ? 'Stop' : 'Start'}
                        </button>
                      </div>
                      <p className="chat-settings-footnote">Bearer authorization and local approval remain required.</p>
                    </section>
                    <section className="chat-settings-section">
                      <h3>Secure Tunnel</h3>
                      <p>
                        {tunnel?.state === 'process_running'
                          ? 'Tunnel process running; remote connection is not verified.'
                          : tunnel?.error ?? 'Tunnel process stopped.'}
                      </p>
                    </section>
                  </>
                )}

                {settings === 'permissions' && (
                  <>
                    <section className="chat-settings-section">
                      <h3>Project permissions</h3>
                      {project ? (
                        <>
                          <p>{project.name} · {project.root}</p>
                          {(['can_read', 'can_edit', 'can_delete', 'can_build'] as const).map(permission => (
                            <div className="chat-settings-line" key={permission}>
                              <span>{permission.replace('can_', '')}</span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={!!project[permission]}
                                onClick={() => {
                                  const value = !project[permission]
                                  const action = () => runAction('set_permissions', { project_id: project.id, permissions: { [permission]: value } })
                                  if (value && permission !== 'can_read') {
                                    confirmAction(
                                      `Enable ${permission.replace('can_', '')} access?`,
                                      'MCP clients may request this capability. File changes and tasks still require local approval.',
                                      action
                                    )
                                  } else void action()
                                }}
                                className={`chat-switch ${project[permission] ? 'on' : ''}`}
                              >
                                <span />
                              </button>
                            </div>
                          ))}
                        </>
                      ) : <p>Choose a project first.</p>}
                    </section>
                    <section className="chat-settings-section">
                      <h3>Awaiting approval</h3>
                      {pendingChanges.length === 0 && pendingTasks.length === 0 && (
                        <p>No pending changes or tasks for this project.</p>
                      )}
                      {pendingChanges.map(change => (
                        <div className="chat-approval-item" key={`change-${change.id}`}>
                          <div>
                            <FilePenLine size={16} />
                            <strong>{change.path}</strong>
                            <small>{change.kind} · proposed file change</small>
                          </div>
                          {changeDiff?.id === change.id && <pre className="chat-diff">{changeDiff.text}</pre>}
                          <div className="chat-settings-actions">
                            <button
                              type="button"
                              onClick={() => void call<{ diff: string }>('get_change_diff', { change_id: change.id })
                                .then(result => setChangeDiff({ id: change.id, text: result.diff }))
                                .catch(cause => setError(String(cause)))}
                            >
                              Review diff
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmAction(
                                'Reject file change?',
                                `${change.path} will not be applied.`,
                                () => runAction('reject_change', { change_id: change.id })
                              )}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="chat-primary"
                              disabled={changeDiff?.id !== change.id}
                              onClick={() => void approveChange(change)}
                            >
                              Approve
                            </button>
                          </div>
                        </div>
                      ))}
                      {pendingTasks.map(task => (
                        <div className="chat-approval-item" key={`task-${task.id}`}>
                          <div>
                            <ShieldCheck size={16} />
                            <strong>{task.task_key}</strong>
                            <small>Fixed local task · awaiting approval</small>
                          </div>
                          <div className="chat-settings-actions">
                            <button
                              type="button"
                              onClick={() => confirmAction(
                                'Reject task?',
                                task.task_key,
                                () => runAction('reject_task', { task_id: task.id })
                              )}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="chat-primary"
                              onClick={() => approveTask(task)}
                            >
                              Approve & run
                            </button>
                          </div>
                        </div>
                      ))}
                    </section>
                    {runningTasks.length > 0 && (
                      <section className="chat-settings-section">
                        <h3>Running tasks</h3>
                        {runningTasks.map(task => (
                          <div className="chat-approval-item" key={task.id}>
                            <div>
                              <strong>{task.task_key}</strong>
                            </div>
                            <pre className="chat-diff">{task.output || 'Running…'}</pre>
                            <div className="chat-settings-actions">
                              <button type="button" onClick={() => void runAction('cancel_task', { task_id: task.id })}>
                                Cancel
                              </button>
                            </div>
                          </div>
                        ))}
                      </section>
                    )}
                    {projectChanges.length > 0 && (
                      <section className="chat-settings-section">
                        <h3>Modified files</h3>
                        {projectChanges.filter(item => item.status === 'approved').slice(0, 8).map(change => (
                          <div className="chat-file-line" key={change.id}>
                            <Check size={14} />
                            {change.path}
                          </div>
                        ))}
                      </section>
                    )}
                  </>
                )}

                {settings === 'appearance' && (
                  <>
                    <section className="chat-settings-section">
                      <h3>Theme</h3>
                      <p>Choose how the Chat workspace looks.</p>
                      <div className="chat-appearance-options">
                        {(['system', 'light', 'dark'] as const).map(option => (
                          <button
                            type="button"
                            key={option}
                            aria-pressed={appearance.theme === option}
                            onClick={() => setAppearance(current => ({ ...current, theme: option }))}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </section>
                    <section className="chat-settings-section">
                      <h3>Motion</h3>
                      <p>Mico and panels follow your reduced-motion preference.</p>
                      <div className="chat-settings-line">
                        <span>Reduce motion</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={appearance.reducedMotion}
                          className={`chat-switch ${appearance.reducedMotion ? 'on' : ''}`}
                          onClick={() => setAppearance(current => ({ ...current, reducedMotion: !current.reducedMotion }))}
                        >
                          <span />
                        </button>
                      </div>
                    </section>
                  </>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── Project Editor Modal ── */}
      <AnimatePresence>
        {editingProject && project && (
          <>
            <motion.div
              className="chat-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setEditingProject(false)}
            />
            <motion.section
              className="chat-project-editor"
              role="dialog"
              aria-modal="true"
              aria-label="Edit project"
              initial={reduced ? false : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={gentle}
            >
              <div className="chat-editor-head">
                <ProjectGlyph project={project} overrides={projectAppearances} defaults={appearance} theme={theme} size={24} />
                <div>
                  <h2>Edit project</h2>
                  <p>Changes here do not rename the folder.</p>
                </div>
                <button type="button" aria-label="Close" onClick={() => setEditingProject(false)}>
                  <X size={17} />
                </button>
              </div>
              <label className="chat-field">
                Name
                <input
                  value={projectNameDraft}
                  maxLength={80}
                  onChange={event => setProjectNameDraft(event.target.value)}
                />
              </label>
              <span className="chat-field-label">Icon</span>
              <div className="chat-editor-options">
                {projectIcons.map(item => {
                  const Icon = item.component
                  return (
                    <button
                      type="button"
                      key={item.id}
                      title={item.label}
                      aria-label={projectIconDraft === item.id ? `${item.label}, selected` : item.label}
                      aria-pressed={projectIconDraft === item.id}
                      onClick={() => setProjectIconDraft(item.id)}
                    >
                      <Icon size={17} />
                    </button>
                  )
                })}
              </div>
              <span className="chat-field-label">Accent</span>
              <div className="chat-editor-options">
                {projectColors.map(color => (
                  <button
                    type="button"
                    key={color.id}
                    title={color.label}
                    aria-label={projectColorDraft === color.id ? `${color.label}, selected` : color.label}
                    aria-pressed={projectColorDraft === color.id}
                    onClick={() => { setProjectColorDraft(color.id); setProjectColorChanged(true) }}
                  >
                    <span
                      className="chat-color-dot"
                      style={{ background: theme === 'dark' ? color.dark : color.light }}
                    />
                  </button>
                ))}
              </div>
              <div className="chat-editor-actions">
                <button type="button" onClick={() => setEditingProject(false)}>Cancel</button>
                <button
                  type="button"
                  className="chat-primary"
                  disabled={!projectNameDraft.trim()}
                  onClick={() => void call('rename_project', { project_id: project.id, name: projectNameDraft })
                    .then(async () => {
                      setProjectAppearances(current => ({
                        ...current,
                        [project.id]: {
                          ...current[project.id],
                          root: project.root,
                          icon: projectIconDraft,
                          color: projectColorDraft,
                          ...(projectColorChanged ? { customAccent: undefined } : {})
                        }
                      }))
                      await refresh()
                      setEditingProject(false)
                    })
                    .catch(cause => setError(String(cause)))}
                >
                  Save
                </button>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* ── Confirm Dialog ── */}
      <AnimatePresence>
        {confirm && (
          <>
            <motion.div
              className="chat-overlay chat-confirm-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.section
              className="chat-confirm"
              role="alertdialog"
              aria-modal="true"
              aria-label={confirm.title}
              initial={reduced ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={gentle}
            >
              <ShieldCheck size={22} />
              <h2>{confirm.title}</h2>
              <p>{confirm.detail}</p>
              <div>
                <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
                <button
                  type="button"
                  className="chat-primary"
                  onClick={() => { const action = confirm.action; setConfirm(null); void action() }}
                >
                  Continue
                </button>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export default App
