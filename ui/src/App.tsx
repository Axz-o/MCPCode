import { useCallback, useEffect, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { invoke } from '@tauri-apps/api/core'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  Activity, ArrowRight, Bell, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, Code2, File, FileCode2, Folder, FolderPlus, GitBranch, HardDrive,
  LayoutDashboard, ListChecks, LoaderCircle, LockKeyhole, PanelLeftClose, Play, Plus,
  RefreshCw, Search, Settings2, ShieldCheck, Square, TerminalSquare, Trash2, X,
} from 'lucide-react'
import { call, type Project, type Snapshot, type TunnelConfig, type TunnelStatus } from './api'
import { CommandPalette, type PaletteAction } from './CommandPalette'
import { ConnectionDock } from './ConnectionDock'
import { LiquidNavigation } from './LiquidNavigation'
import { SimpleHome } from './SimpleHome'
import { Titlebar } from './Titlebar'
import { DropdownMenu } from './vendor/arc/dropdown-menu'
import { gentle, pageMotion, spring } from './motion'
import './index.css'

type Page = 'dashboard' | 'projects' | 'explorer' | 'changes' | 'tasks' | 'connections' | 'activity' | 'settings'
type InterfaceMode = 'simple' | 'advanced'
type ThemePreference = 'system' | 'light' | 'dark'
type Toast = { id: number; message: string; kind: 'success' | 'error' }
type FileItem = { name: string; type: 'directory' | 'file'; size: number | null }
type FileList = { path: string; total: number; offset: number; items: FileItem[] }
type FileRead = { path: string; content: string; total_lines: number; start_line: number }
type AvailableTask = { key: string; command: string[]; requires_local_approval: boolean }
const isMac = /Mac/.test(navigator.platform)
const shortcutModifier = isMac ? '⌘' : 'Ctrl'

const advancedNav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', icon: HardDrive },
  { id: 'explorer', label: 'Explorer', icon: Folder },
  { id: 'changes', label: 'Changes', icon: GitBranch },
  { id: 'tasks', label: 'Tasks', icon: TerminalSquare },
  { id: 'connections', label: 'Connections', icon: Activity },
  { id: 'activity', label: 'Activity', icon: ListChecks },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]
const simpleNav: typeof advancedNav = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', icon: HardDrive },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]

const labels: Record<string, string> = {
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected', conflict: 'Conflict',
  rolled_back: 'Rolled back', running: 'Running', passed: 'Passed', failed: 'Failed',
  cancelled: 'Cancelled', timeout: 'Timed out', error: 'Error', stopped: 'Stopped', starting: 'Starting',
  process_running: 'Process running',
}

function statusText(value: string) { return labels[value] ?? value.replaceAll('_', ' ') }
function dateText(value: string) { return value ? new Date(value.replace(' ', 'T') + 'Z').toLocaleString() : '—' }
function projectName(projects: Project[], id: number | null) { return projects.find(project => project.id === id)?.name ?? 'System' }
function shortPath(value: string) { return value.replaceAll('\\', '/') }

function StatusPill({ state, pulse = false }: { state: string; pulse?: boolean }) {
  const good = ['running', 'passed', 'approved'].includes(state)
  const bad = ['error', 'failed', 'conflict'].includes(state)
  return <span className={`status-pill ${good ? 'is-good' : bad ? 'is-bad' : ''}`}>
    <span className={`status-dot ${pulse && good ? 'pulse' : ''}`} />{statusText(state)}
  </span>
}

function Empty({ icon: Icon, title, text, action }: { icon: typeof Folder; title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={24} strokeWidth={1.6} /></div>
    <h3>{title}</h3><p>{text}</p>{action}</div>
}

function SectionHead({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }) {
  return <div className="section-head"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>{action}</div>
}

function Button({ children, icon: Icon, variant = 'secondary', onClick, disabled, title, type = 'button' }:
  { children: React.ReactNode; icon?: typeof Plus; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; onClick?: () => void; disabled?: boolean; title?: string; type?: 'button' | 'submit' }) {
  return <button className={`btn btn-${variant}`} onClick={onClick} disabled={disabled} title={title} type={type}>
    {Icon && <Icon size={15} strokeWidth={1.9} />}{children}</button>
}

function Panel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{children}</div>
}

function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [projectId, setProjectId] = useState<number | null>(null)
  const [selectedChange, setSelectedChange] = useState<number | null>(null)
  const [diff, setDiff] = useState<string>('')
  const [selectedTask, setSelectedTask] = useState<number | null>(null)
  const [filePath, setFilePath] = useState('.')
  const [fileList, setFileList] = useState<FileList | null>(null)
  const [filePreview, setFilePreview] = useState<FileRead | null>(null)
  const [fileQuery, setFileQuery] = useState('')
  const [fileSearch, setFileSearch] = useState<string[] | null>(null)
  const [availableTasks, setAvailableTasks] = useState<AvailableTask[]>([])
  const [tunnel, setTunnel] = useState<TunnelStatus | null>(null)
  const [tunnelDraft, setTunnelDraft] = useState<TunnelConfig | null>(null)
  const [diagnostics, setDiagnostics] = useState('')
  const [motionOff, setMotionOff] = useState(localStorage.getItem('liquid.motionOff') === '1')
  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>(localStorage.getItem('mcp-code.interfaceMode') === 'advanced' ? 'advanced' : 'simple')
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('mcp-code.theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [port, setPort] = useState(Number(localStorage.getItem('liquid.port') ?? '8765'))
  const [onboardDismissed, setOnboardDismissed] = useState(localStorage.getItem('liquid.onboardDismissed') === '1')
  const [collapsed, setCollapsed] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{ title: string; body: string; action: () => void } | null>(null)

  const nav = interfaceMode === 'simple' ? simpleNav : advancedNav
  const theme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
  }, [theme])

  function changeMode(next: InterfaceMode) {
    setInterfaceMode(next)
    localStorage.setItem('mcp-code.interfaceMode', next)
    if (next === 'simple' && !simpleNav.some(item => item.id === page)) setPage('dashboard')
  }

  function changeTheme(next: ThemePreference) {
    setThemePreference(next)
    localStorage.setItem('mcp-code.theme', next)
  }

  const toast = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.random()
    setToasts(current => [...current, { id, message, kind }])
    window.setTimeout(() => setToasts(current => current.filter(item => item.id !== id)), 4200)
  }, [])
  const windowError = useCallback((message: string) => toast(message, 'error'), [toast])
  const refresh = useCallback(async (quiet = false) => {
    try {
      const data = await call<Snapshot>('snapshot')
      setSnapshot(data)
      setProjectId(current => current && data.projects.some(project => project.id === current)
        ? current : data.projects.find(project => project.active)?.id ?? data.projects[0]?.id ?? null)
      setError(null)
    } catch (cause) {
      const message = String(cause)
      setError(message)
      if (!quiet) toast(message, 'error')
    } finally { setLoading(false) }
  }, [toast])
  useEffect(() => { void refresh(); const timer = window.setInterval(() => void refresh(true), 3000); return () => window.clearInterval(timer) }, [refresh])
  useEffect(() => {
    const update = () => void invoke<TunnelStatus>('tunnel_status').then(value => {
      setTunnel(value)
      setTunnelDraft(current => current ?? value.config)
    }).catch(() => {})
    update(); const timer = window.setInterval(update, 3000); return () => window.clearInterval(timer)
  }, [])
  const act = useCallback(async (key: string, method: string, params: Record<string, unknown> = {}, success?: string) => {
    setBusy(key)
    try { const result = await call<unknown>(method, params); await refresh(true); if (success) toast(success); return result }
    catch (cause) { toast(String(cause), 'error'); return null }
    finally { setBusy(null) }
  }, [refresh, toast])

  const project = snapshot?.projects.find(item => item.id === projectId) ?? null
  const pendingChanges = snapshot?.changes.filter(item => item.status === 'pending') ?? []
  const pendingTasks = snapshot?.tasks.filter(item => item.status === 'pending') ?? []
  const runningTasks = snapshot?.tasks.filter(item => item.status === 'running') ?? []
  const currentTask = snapshot?.tasks.find(item => item.id === selectedTask)
  const currentChange = snapshot?.changes.find(item => item.id === selectedChange)

  useEffect(() => {
    if (!projectId || page !== 'explorer') return
    setFileList(null); setFilePreview(null)
    void call<FileList>('list_files', { project_id: projectId, path: filePath, limit: 100 })
      .then(setFileList).catch(cause => toast(String(cause), 'error'))
  }, [projectId, filePath, page, toast])
  useEffect(() => {
    if (!projectId || (page !== 'tasks' && page !== 'projects')) return
    void call<{ tasks: AvailableTask[] }>('list_available_tasks', { project_id: projectId })
      .then(result => setAvailableTasks(result.tasks)).catch(() => setAvailableTasks([]))
  }, [projectId, page])
  useEffect(() => {
    if (!selectedChange || page !== 'changes') return
    setDiff('')
    void call<{ diff: string }>('get_change_diff', { change_id: selectedChange })
      .then(result => setDiff(result.diff)).catch(cause => toast(String(cause), 'error'))
  }, [selectedChange, page, toast])
  useEffect(() => { if (page === 'changes' && !selectedChange && snapshot?.changes.length) setSelectedChange(snapshot.changes[0].id) }, [page, selectedChange, snapshot?.changes])
  useEffect(() => { if (page === 'tasks' && !selectedTask && snapshot?.tasks.length) setSelectedTask(snapshot.tasks[0].id) }, [page, selectedTask, snapshot?.tasks])
  useEffect(() => { localStorage.setItem('liquid.motionOff', motionOff ? '1' : '0') }, [motionOff])
  useEffect(() => { localStorage.setItem('liquid.port', String(port)) }, [port])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setPaletteOpen(open => !open); return
      }
      if (event.key === 'Escape') setConfirmAction(null)
      if ((event.ctrlKey || event.metaKey) && event.key === '1') setPage('dashboard')
      if ((event.ctrlKey || event.metaKey) && event.key === '2') setPage('projects')
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function addProject() {
    try {
      const root = await open({ directory: true, multiple: false, title: 'Choose a project folder' })
      if (typeof root !== 'string') return
      const result = await act('add-project', 'add_project', { root }, 'Project added with read access') as Project | null
      if (result) { setProjectId(result.id); setPage('projects') }
    } catch (cause) { toast(String(cause), 'error') }
  }
  async function chooseInterpreter() {
    if (!project) return
    try {
      const path = await open({ multiple: false, title: 'Choose Python interpreter', filters: [{ name: 'Executable', extensions: ['exe'] }] })
      if (typeof path === 'string') await act('interpreter', 'set_interpreter', { project_id: project.id, path }, 'Python interpreter saved')
    } catch (cause) { toast(String(cause), 'error') }
  }
  async function saveTunnel(config: TunnelConfig) {
    setBusy('tunnel-save')
    try {
      const value = await invoke<TunnelStatus>('tunnel_save', { config })
      setTunnel(value); setTunnelDraft(value.config); toast('Tunnel preferences saved')
    } catch (cause) { toast(String(cause), 'error') }
    finally { setBusy(null) }
  }
  async function tunnelAction(command: 'tunnel_start' | 'tunnel_stop' | 'tunnel_diagnose') {
    setBusy(command)
    try {
      if (command === 'tunnel_diagnose') {
        setDiagnostics(await invoke<string>(command)); toast('Diagnostics completed')
      } else {
        const value = await invoke<TunnelStatus>(command)
        setTunnel(value)
        toast(command === 'tunnel_start' ? 'Tunnel process started; verify connection in diagnostics' : 'Tunnel process stopped')
      }
    } catch (cause) { toast(String(cause), 'error') }
    finally { setBusy(null) }
  }
  async function chooseTunnelExecutable() {
    try {
      const path = await open({ multiple: false, title: 'Choose official tunnel-client executable', filters: [{ name: 'Executable', extensions: ['exe'] }] })
      if (typeof path === 'string' && tunnelDraft) await saveTunnel({ ...tunnelDraft, executable: path })
    } catch (cause) { toast(String(cause), 'error') }
  }
  function selectProject(id: number) { setProjectId(id); setFilePath('.'); setFileSearch(null) }
  async function searchFiles() {
    if (!project || !fileQuery.trim()) { setFileSearch(null); return }
    try { const result = await call<{ items: string[] }>('search_files', { project_id: project.id, query: fileQuery, limit: 100 }); setFileSearch(result.items) }
    catch (cause) { toast(String(cause), 'error') }
  }
  async function previewFile(path: string) {
    if (!project) return
    setBusy('file')
    try { setFilePreview(await call<FileRead>('read_file', { project_id: project.id, path, max_lines: 500 })) }
    catch (cause) { toast(String(cause), 'error') }
    finally { setBusy(null) }
  }
  function togglePermission(key: 'can_read' | 'can_edit' | 'can_delete' | 'can_build') {
    if (!project) return
    const next = !project[key]
    const apply = () => { void act('permission', 'set_permissions', { project_id: project.id, permissions: { [key]: next } }, 'Permission updated') }
    if (next && key !== 'can_read') setConfirmAction({ title: `Enable ${key.replace('can_', '')} access?`, body: 'This grants MCP clients this capability for the selected project. Changes and tasks still require local approval.', action: apply })
    else apply()
  }
  const server = snapshot?.server
  const pageTitle = (nav.find(item => item.id === page) ?? advancedNav.find(item => item.id === page))?.label ?? 'Home'
  const onboarding = snapshot && !snapshot.projects.length && !onboardDismissed
  const pendingCount = pendingChanges.length + pendingTasks.length
  const dashboardEvents = snapshot?.events.slice(0, 5) ?? []
  const paletteActions: PaletteAction[] = [
    ...nav.map(item => ({ id: `page-${item.id}`, label: item.label, group: 'Navigate' as const, icon: item.icon, keys: item.id === 'dashboard' ? [shortcutModifier.toUpperCase(), '1'] : item.id === 'projects' ? [shortcutModifier.toUpperCase(), '2'] : undefined, run: () => setPage(item.id) })),
    ...(snapshot?.projects ?? []).map(item => ({ id: `project-${item.id}`, label: item.name, detail: shortPath(item.root), group: 'Projects' as const, icon: Folder, keywords: [item.root], run: () => { selectProject(item.id); setPage('projects') } })),
    { id: 'add-project', label: 'Add project', detail: 'Choose a local folder', group: 'Actions', icon: FolderPlus, run: () => void addProject() },
    { id: 'refresh', label: 'Refresh workspace', detail: 'Reload local state', group: 'Actions', icon: RefreshCw, run: () => void refresh() },
    { id: 'toggle-mcp', label: server?.state === 'running' ? 'Stop MCP server' : 'Start MCP server', group: 'Actions', icon: server?.state === 'running' ? Square : Play, run: () => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port }) },
    { id: 'toggle-tunnel', label: tunnel?.state === 'process_running' ? 'Stop tunnel' : 'Start tunnel', detail: 'Official tunnel-client', group: 'Actions', icon: Activity, run: () => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start') },
    { id: 'diagnose-tunnel', label: 'Diagnose tunnel', detail: 'Run tunnel-client doctor', group: 'Actions', icon: ShieldCheck, run: () => { setPage('connections'); void tunnelAction('tunnel_diagnose') } },
    { id: 'switch-mode', label: interfaceMode === 'simple' ? 'Switch to Advanced mode' : 'Switch to Simple mode', group: 'Actions', icon: Settings2, run: () => changeMode(interfaceMode === 'simple' ? 'advanced' : 'simple') },
  ]

  const content = (() => {
    if (!snapshot) return <div className="loading-page"><LoaderCircle className="spin" size={26} /> Connecting to local backend…</div>
    if (interfaceMode === 'simple' && page === 'dashboard') return <SimpleHome projects={snapshot.projects} events={snapshot.events} tasks={snapshot.tasks} server={snapshot.server} tunnel={tunnel} pendingChanges={pendingChanges.length} pendingTasks={pendingTasks.length} busy={busy !== null} motionOff={motionOff} onAddProject={() => void addProject()} onProject={id => { selectProject(id); setPage('projects') }} onProjects={() => setPage('projects')} onChanges={() => setPage('changes')} onTasks={() => setPage('tasks')} onActivity={() => setPage('activity')} onConnections={() => setPage('connections')} onMcpToggle={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port })} />
    if (interfaceMode === 'simple' && page === 'settings') return <div className="simple-settings"><div className="simple-home-intro"><div><span className="simple-overline">PREFERENCES</span><h1>Settings</h1><p>Make MCP Code comfortable for you.</p></div></div><section className="simple-home-section"><div className="simple-section-heading"><div><span className="simple-overline">DISPLAY</span><h2>Appearance</h2></div></div><div className="simple-setting-row"><div><strong>Interface mode</strong><p>Simple keeps the essentials close. Advanced shows every tool.</p></div><div className="setting-choice" role="group" aria-label="Interface mode"><button type="button" aria-pressed={true} onClick={() => changeMode('simple')}>Simple</button><button type="button" aria-pressed={false} onClick={() => changeMode('advanced')}>Advanced</button></div></div><div className="simple-setting-row"><div><strong>Appearance</strong><p>Use your Windows preference or choose a theme.</p></div><div className="setting-choice" role="group" aria-label="Theme"><button type="button" aria-pressed={themePreference === 'system'} onClick={() => changeTheme('system')}>System</button><button type="button" aria-pressed={themePreference === 'light'} onClick={() => changeTheme('light')}>Light</button><button type="button" aria-pressed={themePreference === 'dark'} onClick={() => changeTheme('dark')}>Dark</button></div></div><div className="simple-setting-row"><div><strong>Reduce animation</strong><p>Use calmer transitions throughout the app.</p></div><button className={`switch ${motionOff ? 'on' : ''}`} role="switch" aria-checked={motionOff} aria-label="Reduce animation" onClick={() => setMotionOff(!motionOff)}><span /></button></div></section><section className="simple-home-section simple-about"><img src="/interface-logo.png" alt="" /><div><strong>MCP Code</strong><p>Version 0.2.0 preview</p></div></section></div>
    if (page === 'dashboard') return <>
      <div className="utility-heading"><div><span className="eyebrow">MCP CODE / LOCAL WORKSPACE</span><h1>Overview</h1><p>{snapshot.projects.length} projects <span>·</span> {pendingCount} awaiting approval <span>·</span> {runningTasks.length} running tasks</p></div><Button icon={FolderPlus} onClick={() => void addProject()}>Add project</Button></div>
      <div className="utility-grid"><Panel className="utility-projects"><div className="utility-panel-head"><span>PROJECTS <i>{snapshot.projects.length}</i></span><button onClick={() => setPage('projects')}>Manage <ArrowRight size={14} /></button></div>
        {snapshot.projects.length ? <>{snapshot.projects.slice(0, 6).map(item => <button className="utility-project-row" key={item.id} onClick={() => { selectProject(item.id); setPage('projects') }}><span className="utility-folder"><Folder size={17} /></span><span><strong>{item.name}</strong><small>{shortPath(item.root)}</small></span><span className="utility-row-state">{item.active ? 'ACTIVE' : 'ADDED'}</span><ChevronRight size={15} /></button>)}{project && <div className="utility-project-footer"><span><span className="status-dot is-on" /> Selected <strong>{project.name}</strong></span><button onClick={() => { setPage('explorer'); setFilePath('.') }}>Open files <ArrowRight size={14} /></button></div>}</>
          : <Empty icon={FolderPlus} title="No projects" text="Add a trusted local folder to begin." action={<Button onClick={() => void addProject()}>Add project</Button>} />}</Panel>
        <div className="utility-stack"><Panel className="utility-status"><div className="utility-panel-head"><span>CONNECTIONS</span><button onClick={() => setPage('connections')}>Details <ArrowRight size={14} /></button></div><div className="utility-status-row"><span><span className={`status-dot ${server?.state === 'running' ? 'is-on' : ''}`} />Local MCP</span><strong>{statusText(server?.state ?? 'stopped')}</strong></div><div className="utility-status-row"><span><span className={`status-dot ${tunnel?.state === 'process_running' ? 'is-on' : ''}`} />Secure Tunnel</span><strong>{statusText(tunnel?.state ?? 'stopped')}</strong></div><div className="utility-status-actions"><Button variant="ghost" icon={server?.state === 'running' ? Square : Play} disabled={busy !== null} onClick={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port })}>{server?.state === 'running' ? 'Stop MCP' : 'Start MCP'}</Button></div></Panel>
          <Panel className="utility-review"><div className="utility-panel-head"><span>REVIEW QUEUE</span><span className="queue-total">{pendingCount}</span></div><button onClick={() => setPage('changes')}><GitBranch size={17} /><span>Proposed changes</span><strong>{pendingChanges.length}</strong><ChevronRight size={15} /></button><button onClick={() => setPage('tasks')}><TerminalSquare size={17} /><span>Tasks awaiting approval</span><strong>{pendingTasks.length}</strong><ChevronRight size={15} /></button></Panel></div></div>
      <Panel className="utility-activity"><div className="utility-panel-head"><span>RECENT ACTIVITY</span><button onClick={() => setPage('activity')}>View all <ArrowRight size={14} /></button></div>{dashboardEvents.length ? dashboardEvents.map(event => <div className="utility-event" key={event.id}><span className="event-mark"><Activity size={14} /></span><span><strong>{statusText(event.kind)}</strong><small>{projectName(snapshot.projects, event.project_id)} · {event.detail}</small></span><time>{dateText(event.created_at)}</time></div>) : <Empty icon={Activity} title="No activity" text="Workspace events will appear here." />}</Panel>
    </>
    if (page === 'projects') return <><SectionHead eyebrow="YOUR WORKSPACES" title="Projects" action={<Button variant="primary" icon={FolderPlus} onClick={() => void addProject()} disabled={busy !== null}>Add project</Button>} />
      {snapshot.projects.length ? <div className="project-layout"><div className="project-list">{snapshot.projects.map(item => <motion.button layout key={item.id} className={`project-card ${projectId === item.id ? 'selected' : ''}`} onClick={() => selectProject(item.id)} transition={spring}>
        <span className="project-glyph"><Folder size={20} /></span><span className="project-card-copy"><strong>{item.name}</strong><small>{shortPath(item.root)}</small></span><span className="project-arrow"><ArrowRight size={16} /></span></motion.button>)}</div>
        {project && <motion.div layout className="project-detail" transition={gentle}><Panel><div className="detail-title"><div className="detail-symbol"><Folder size={24} /></div><div><span className="eyebrow">PROJECT / {project.id}</span><h2>{project.name}</h2><p>{shortPath(project.root)}</p></div></div>
          <div className="detail-actions"><Button icon={Folder} onClick={() => { setPage('explorer'); setFilePath('.') }}>Explore files</Button><Button icon={TerminalSquare} onClick={() => setPage('tasks')}>Open tasks</Button></div></Panel>
          <Panel><SectionHead eyebrow="ACCESS CONTROL" title="Permissions" />
            {(['can_read', 'can_edit', 'can_delete', 'can_build'] as const).map(key => <div className="permission-row" key={key}><div><strong>{key.replace('can_', '').replace(/^./, c => c.toUpperCase())}</strong><small>{key === 'can_read' ? 'Read project files' : key === 'can_build' ? 'Request fixed build and test tasks' : `${key.replace('can_', '')} files after local approval`}</small></div><button role="switch" aria-checked={!!project[key]} aria-label={`${key.replace('can_', '')} access`} className={`switch ${project[key] ? 'on' : ''}`} onClick={() => togglePermission(key)} disabled={busy !== null}><span /></button></div>)}
          </Panel><Panel><SectionHead eyebrow="AVAILABLE COMMANDS" title="Project tasks" />{availableTasks.length ? availableTasks.map(item => <div className="task-catalog-row" key={item.key}><Code2 size={16} /><span>{item.key}</span><code>{item.command.join(' ')}</code></div>) : <p className="subtle">No supported task manifests found.</p>}
            <div className="interpreter-row"><div><strong>Python interpreter</strong><small>{project.python_interpreter ?? 'Automatic: project .venv, then system Python'}</small></div><Button variant="ghost" onClick={() => void chooseInterpreter()}>Choose</Button>{project.python_interpreter && <Button variant="ghost" onClick={() => void act('interpreter', 'set_interpreter', { project_id: project.id, path: null }, 'Automatic interpreter restored')}>Reset</Button>}</div></Panel>
          <button className="text-danger" onClick={() => setConfirmAction({ title: `Remove ${project.name}?`, body: 'This removes the project and its local pending records from MCP Code. Project files are not deleted.', action: () => void act('remove-project', 'remove_project', { project_id: project.id }, 'Project removed') })}><Trash2 size={15} /> Remove project from MCP Code</button></motion.div>}</div>
        : <Empty icon={FolderPlus} title="No projects yet" text="Add a trusted local folder to make it available to the MCP workspace." action={<Button variant="primary" icon={Plus} onClick={() => void addProject()}>Add your first project</Button>} />}</>
    if (page === 'explorer') return <><SectionHead eyebrow="PROJECT FILES" title="Explorer" action={<ProjectSelect projects={snapshot.projects} projectId={projectId} onSelect={selectProject} />} />
      {project ? <div className="explorer-layout"><Panel className="file-pane"><div className="search-line"><Search size={16} /><input aria-label="Search files" placeholder="Find files by name…" value={fileQuery} onChange={event => setFileQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void searchFiles() }} /><button aria-label="Search" onClick={() => void searchFiles()}><ArrowRight size={16} /></button></div>
        <div className="path-line"><button onClick={() => { setFilePath('.'); setFileSearch(null) }}>/{project.name}</button>{filePath !== '.' && <><ChevronRight size={13} /><span>{filePath}</span></>}</div>
        {fileSearch ? <div className="file-list">{fileSearch.length ? fileSearch.map(path => <button className="file-row" key={path} onClick={() => void previewFile(path)}><FileCode2 size={17} /><span>{path}</span></button>) : <p className="subtle inset">No matching files.</p>}</div>
          : fileList ? <div className="file-list">{filePath !== '.' && <button className="file-row" onClick={() => setFilePath(filePath.split('/').slice(0, -1).join('/') || '.')}><ChevronDown size={16} /><span>..</span></button>}{fileList.items.map(item => <button className={`file-row ${filePreview?.path === (filePath === '.' ? item.name : `${filePath}/${item.name}`) ? 'active' : ''}`} key={item.name} onClick={() => { const path = filePath === '.' ? item.name : `${filePath}/${item.name}`; if (item.type === 'directory') setFilePath(path); else void previewFile(path) }}>{item.type === 'directory' ? <Folder size={17} /> : <File size={17} />}<span>{item.name}</span>{item.type === 'directory' && <ChevronRight size={14} />}</button>)}{fileList.total > fileList.items.length && <Button variant="ghost" onClick={() => void call<FileList>('list_files', { project_id: project.id, path: filePath, offset: fileList.items.length, limit: 100 }).then(next => setFileList({ ...next, items: [...fileList.items, ...next.items] })).catch(cause => toast(String(cause), 'error'))}>Load more ({fileList.total - fileList.items.length})</Button>}</div>
          : <div className="loading-inline"><LoaderCircle size={17} className="spin" /> Loading files…</div>}</Panel>
        <Panel className="preview-pane">{filePreview ? <><div className="preview-header"><div><span className="eyebrow">READ ONLY PREVIEW</span><h3>{filePreview.path}</h3></div><span className="subtle">{filePreview.total_lines} lines</span></div><pre className="code-preview">{filePreview.content.split('\n').map((line, index) => <span className="code-line" key={index}><span className="line-number">{filePreview.start_line + index}</span><span>{line}</span></span>)}</pre>{filePreview.total_lines > 500 && <p className="subtle inset">Preview is limited to the first 500 lines.</p>}</> : <Empty icon={FileCode2} title="Select a file" text="Choose a file to preview its contents within the project's permissions." />}</Panel></div>
        : <Empty icon={Folder} title="Choose a project" text="Add a project to browse its files." action={<Button onClick={() => void addProject()}>Add project</Button>} />}</>
    if (page === 'changes') return <><SectionHead eyebrow="LOCAL APPROVAL" title="Changes" action={<span className="count-label">{pendingChanges.length} awaiting review</span>} />
      {snapshot.changes.length ? <div className="review-layout"><Panel className="review-list"><div className="list-caption">PROPOSED CHANGES</div>{snapshot.changes.map(change => <button className={`review-item ${selectedChange === change.id ? 'active' : ''}`} key={change.id} onClick={() => setSelectedChange(change.id)}><span className="change-icon"><FileCode2 size={17} /></span><span><strong>{change.path}</strong><small>{change.kind} · {projectName(snapshot.projects, change.project_id)}</small></span><StatusPill state={change.status} /></button>)}</Panel>
        <Panel className="diff-pane">{currentChange ? <><div className="diff-header"><div><span className="eyebrow">CHANGE #{currentChange.id} / {currentChange.kind.toUpperCase()}</span><h3>{currentChange.path}</h3><small>{dateText(currentChange.created_at)} · {projectName(snapshot.projects, currentChange.project_id)}</small></div><StatusPill state={currentChange.status} /></div><div className="diff-body">{diff ? diff.split('\n').map((line, index) => <div className={`diff-line ${line.startsWith('+') && !line.startsWith('+++') ? 'added' : line.startsWith('-') && !line.startsWith('---') ? 'removed' : line.startsWith('@@') ? 'hunk' : ''}`} key={index}><span className="line-number">{index + 1}</span><code>{line || ' '}</code></div>) : <p className="subtle inset">Loading diff…</p>}</div><div className="review-footer"><span><ShieldCheck size={16} /> Approval is checked again by the backend</span>{currentChange.status === 'pending' && <div><Button variant="ghost" onClick={() => void act('change', 'reject_change', { change_id: currentChange.id }, 'Change rejected')} disabled={busy !== null}>Reject</Button><Button variant="primary" icon={Check} onClick={() => setConfirmAction({ title: 'Approve this change?', body: `Apply ${currentChange.kind} to ${currentChange.path}? Review the diff before continuing.`, action: () => void act('change', 'approve_change', { change_id: currentChange.id }, 'Change approved') })} disabled={busy !== null}>Approve change</Button></div>}{currentChange.status === 'approved' && <Button onClick={() => setConfirmAction({ title: 'Roll back this change?', body: 'The backend will verify the file has not changed since approval.', action: () => void act('change', 'rollback_change', { change_id: currentChange.id }, 'Change rolled back') })}>Roll back</Button>}</div></> : <Empty icon={GitBranch} title="Select a change" text="Review the full diff before approving." />}</Panel></div>
        : <Empty icon={CheckCircle2} title="All clear" text="Proposed file changes from MCP clients will appear here for local review." />}</>
    if (page === 'tasks') return <><SectionHead eyebrow="FIXED TASK CATALOG" title="Tasks" action={<ProjectSelect projects={snapshot.projects} projectId={projectId} onSelect={selectProject} />} />
      {project && <Panel className="catalog-panel"><div><span className="eyebrow">AVAILABLE FOR {project.name.toUpperCase()}</span><h3>Request a task</h3></div><div className="catalog-actions">{availableTasks.map(task => <Button key={task.key} icon={Play} disabled={busy !== null || !project.can_build} title={task.command.join(' ')} onClick={() => void act('task', 'request_task', { project_id: project.id, key: task.key }, 'Task queued for local approval')}>{task.key.replaceAll('_', ' ')}</Button>)}{!availableTasks.length && <span className="subtle">No supported tasks in this project.</span>}</div>{!project.can_build && <small className="subtle">Enable build permission in Projects to request tasks.</small>}</Panel>}
      {snapshot.tasks.length ? <div className="review-layout"><Panel className="review-list"><div className="list-caption">TASK HISTORY</div>{snapshot.tasks.map(task => <button key={task.id} className={`review-item ${selectedTask === task.id ? 'active' : ''}`} onClick={() => { setSelectedTask(task.id); selectProject(task.project_id) }}><span className="change-icon"><TerminalSquare size={17} /></span><span><strong>{task.task_key}</strong><small>{projectName(snapshot.projects, task.project_id)} · {dateText(task.created_at)}</small></span><StatusPill state={task.status} /></button>)}</Panel>
        <Panel className="task-detail">{currentTask ? <><div className="diff-header"><div><span className="eyebrow">TASK #{currentTask.id}</span><h3>{currentTask.task_key}</h3><small>{projectName(snapshot.projects, currentTask.project_id)} · {dateText(currentTask.created_at)}</small></div><StatusPill state={currentTask.status} /></div><div className="task-meta"><span>Exit code <strong>{currentTask.exit_code ?? '—'}</strong></span><span>Finished <strong>{dateText(currentTask.decided_at ?? '')}</strong></span></div><div className="log-head"><span>OUTPUT</span><Button variant="ghost" onClick={() => void navigator.clipboard.writeText(currentTask.output)} disabled={!currentTask.output}>Copy logs</Button></div><pre className="task-output">{currentTask.output || (currentTask.status === 'pending' ? 'Awaiting local approval.' : 'No output yet.')}</pre><div className="review-footer"><span><LockKeyhole size={16} /> Fixed command, local approval</span><div>{currentTask.status === 'pending' && <><Button variant="ghost" disabled={busy !== null} onClick={() => void act('task', 'reject_task', { task_id: currentTask.id }, 'Task rejected')}>Reject</Button><Button variant="primary" disabled={busy !== null} onClick={() => setConfirmAction({ title: 'Run this task?', body: `Command: ${availableTasks.find(item => item.key === currentTask.task_key && projectId === currentTask.project_id)?.command.map(part => /\\s/.test(part) ? `\\"${part}\\"` : part).join(' ') ?? 'See project task catalog'}\\n\\nApproved tasks execute project code as your Windows user. Run tasks only in projects you trust.`, action: () => void act('task', 'approve_task', { task_id: currentTask.id }, 'Task started') })}>Approve & run</Button></>}{currentTask.status === 'running' && <Button variant="danger" onClick={() => void act('task', 'cancel_task', { task_id: currentTask.id }, 'Task cancelled')}>Cancel task</Button>}</div></div></> : <Empty icon={TerminalSquare} title="Select a task" text="Task details and logs appear here." />}</Panel></div>
        : <Empty icon={TerminalSquare} title="No tasks yet" text="Request one of the fixed project tasks; every run requires local approval." />}</>
    if (page === 'connections') return <><SectionHead eyebrow="LOCAL INFRASTRUCTURE" title="Connections" action={<Button icon={RefreshCw} onClick={() => void refresh()} disabled={busy !== null}>Refresh</Button>} />
      <div className="connections-grid"><Panel className="connection-card"><div className="connection-icon"><Code2 size={25} /></div><div className="connection-title"><div><span className="eyebrow">STREAMABLE HTTP</span><h2>Local MCP server</h2></div><StatusPill state={server?.state ?? 'stopped'} pulse /></div><p>The local server is restricted to loopback and requires the existing bearer token for <code>/mcp</code>.</p><div className="connection-facts"><div><span>Endpoint</span><code>{server?.endpoint ?? `http://127.0.0.1:${port}/mcp`}</code></div><div><span>Client activity</span><strong>{server?.client_seen ? 'Seen' : 'None observed'}</strong></div><div><span>Authentication</span><strong>Bearer required</strong></div></div>{server?.error && <div className="inline-error">{server.error}</div>}<Button variant="primary" icon={server?.state === 'running' ? Square : Play} disabled={busy !== null} onClick={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port }, server?.state === 'running' ? 'MCP server stopped' : 'MCP server started')}>{server?.state === 'running' ? 'Stop local server' : 'Start local server'}</Button></Panel>
        <Panel className="connection-card"><div className="connection-icon secondary"><Activity size={25} /></div><div className="connection-title"><div><span className="eyebrow">EXTERNAL TRANSPORT</span><h2>Secure MCP Tunnel</h2></div><StatusPill state={tunnel?.state ?? 'stopped'} /></div><p>The official tunnel-client runs as an app-owned process. Running does not confirm a remote connection; use diagnostics to verify readiness.</p><div className="connection-facts"><div><span>Profile</span><code>{tunnel?.config.profile ?? 'mcp-code'}</code></div><div><span>Backend</span><code>127.0.0.1:{server?.port ?? port}</code></div><div><span>Credential</span><strong>{tunnel?.credential_present ? 'Available in environment' : 'Missing: CONTROL_PLANE_API_KEY'}</strong></div></div>{tunnel?.error && <div className="inline-error">{tunnel.error}</div>}<div className="connection-actions"><Button variant="primary" icon={tunnel?.state === 'process_running' ? Square : Play} disabled={busy !== null || !tunnel?.credential_present} onClick={() => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start')}>{tunnel?.state === 'process_running' ? 'Stop tunnel' : 'Start tunnel'}</Button><Button icon={RefreshCw} disabled={busy !== null || !tunnel?.credential_present} onClick={() => void tunnelAction('tunnel_diagnose')}>Diagnose</Button></div></Panel></div>
      <Panel className="log-panel"><SectionHead eyebrow="TUNNEL OUTPUT" title="Sanitized logs" />{diagnostics && <><span className="eyebrow">LATEST DIAGNOSTICS</span><pre>{diagnostics}</pre></>}{tunnel?.logs.length ? <pre>{tunnel.logs.join('\n')}</pre> : <Empty icon={TerminalSquare} title="No tunnel logs" text="Start the official tunnel client to see process output here." />}</Panel>
      <Panel className="diagnostic-panel"><SectionHead eyebrow="SECURITY BOUNDARY" title="Connection checks" /><div className="diagnostic-row"><CheckCircle2 size={18} /><span>Desktop controls use a private process channel</span></div><div className="diagnostic-row"><CheckCircle2 size={18} /><span>OAuth discovery routes return 404</span></div><div className="diagnostic-row"><CheckCircle2 size={18} /><span>The MCP endpoint requires Bearer authentication</span></div></Panel></>
    if (page === 'activity') return <><SectionHead eyebrow="AUDIT TRAIL" title="Activity" action={<span className="count-label">Latest {snapshot.events.length} events</span>} />
      <Panel>{snapshot.events.length ? snapshot.events.map(event => <div className="activity-row" key={event.id}><div className="event-mark"><Activity size={15} /></div><div><strong>{statusText(event.kind)}</strong><p>{event.detail}</p><small>{projectName(snapshot.projects, event.project_id)}</small></div><time>{dateText(event.created_at)}</time></div>) : <Empty icon={Activity} title="No activity yet" text="Local project and review events will show up here." />}</Panel></>
    return <><SectionHead eyebrow="PREFERENCES" title="Settings" /><div className="settings-grid"><Panel><SectionHead eyebrow="APPEARANCE" title="Appearance" /><div className="setting-row"><div><strong>Interface mode</strong><small>Choose a simpler view or the full workspace.</small></div><div className="setting-choice" role="group" aria-label="Interface mode"><button type="button" aria-pressed={interfaceMode === 'simple'} onClick={() => changeMode('simple')}>Simple</button><button type="button" aria-pressed={interfaceMode === 'advanced'} onClick={() => changeMode('advanced')}>Advanced</button></div></div><div className="setting-row"><div><strong>Theme</strong><small>Match Windows or choose an appearance.</small></div><div className="setting-choice" role="group" aria-label="Theme"><button type="button" aria-pressed={themePreference === 'system'} onClick={() => changeTheme('system')}>System</button><button type="button" aria-pressed={themePreference === 'light'} onClick={() => changeTheme('light')}>Light</button><button type="button" aria-pressed={themePreference === 'dark'} onClick={() => changeTheme('dark')}>Dark</button></div></div><div className="setting-row"><div><strong>Reduce animation</strong><small>Keep transitions calm or disable them entirely.</small></div><button className={`switch ${motionOff ? 'on' : ''}`} role="switch" aria-checked={motionOff} aria-label="Reduce animation" onClick={() => setMotionOff(!motionOff)}><span /></button></div></Panel>
      <Panel><SectionHead eyebrow="LOCAL SERVER" title="MCP configuration" /><div className="setting-row"><div><strong>Listening port</strong><small>Loopback only. Takes effect when starting the server.</small></div><input className="port-input" type="number" min="1024" max="65535" aria-label="MCP server port" value={port} onChange={event => setPort(Number(event.target.value))} /></div><div className="setting-row"><div><strong>Authentication</strong><small>Existing local Bearer token remains required.</small></div><LockKeyhole size={18} className="muted-icon" /></div></Panel>
      <Panel><SectionHead eyebrow="TUNNEL" title="Official client" /><div className="setting-row"><div><strong>Executable</strong><small>{tunnelDraft?.executable || 'Find tunnel-client.exe on PATH'}</small></div><Button variant="ghost" onClick={() => void chooseTunnelExecutable()}>Choose</Button></div><div className="setting-row"><div><strong>Profile</strong><small>Used with tunnel-client run --profile</small></div><input className="settings-input" aria-label="Tunnel profile" value={tunnelDraft?.profile ?? ''} onChange={event => setTunnelDraft(current => current ? { ...current, profile: event.target.value } : current)} /></div><div className="setting-row"><div><strong>Start local MCP with app</strong><small>Off by default</small></div><button className={`switch ${tunnelDraft?.auto_start_mcp ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.auto_start_mcp} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, auto_start_mcp: !tunnelDraft.auto_start_mcp, mcp_port: port })}><span /></button></div><div className="setting-row"><div><strong>Start tunnel with app</strong><small>Requires credential in the app environment</small></div><button className={`switch ${tunnelDraft?.auto_start_tunnel ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.auto_start_tunnel} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, auto_start_tunnel: !tunnelDraft.auto_start_tunnel })}><span /></button></div><div className="setting-row"><div><strong>Reconnect on unexpected exit</strong><small>Retries only processes started by this app</small></div><button className={`switch ${tunnelDraft?.reconnect ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.reconnect} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, reconnect: !tunnelDraft.reconnect })}><span /></button></div><Button variant="primary" onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, mcp_port: port })} disabled={busy !== null || !tunnelDraft}>Save tunnel settings</Button></Panel>
      <Panel><SectionHead eyebrow="ABOUT" title="MCP Code Liquid" /><div className="setting-row"><div><strong>Backend version</strong><small>Existing Python MCP service</small></div><code>{snapshot.version}</code></div><div className="setting-row"><div><strong>Desktop preview</strong><small>React + Tauri 2</small></div><code>0.2.0-dev</code></div></Panel></div></>
  })()

  return <MotionConfig reducedMotion={motionOff ? 'always' : 'user'}><div className="window-frame" data-theme={theme} data-mode={interfaceMode} data-motion={motionOff ? 'off' : 'on'}>
    <Titlebar onError={windowError} />
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <aside className="sidebar"><div className="sidebar-top"><div className="brand-mark"><img src="/interface-logo.png" alt="" /></div><div className="brand-copy"><strong>MCP Code</strong><span>{interfaceMode === 'simple' ? 'YOUR WORKSPACE' : 'ADVANCED WORKSPACE'}</span></div><button className="collapse-button" aria-label="Collapse sidebar" onClick={() => setCollapsed(!collapsed)}><PanelLeftClose size={17} /></button></div>
      <button className="sidebar-search" onClick={() => setPaletteOpen(true)} aria-label="Open command palette"><Search size={15} /><span>Search commands</span><kbd>{shortcutModifier} K</kbd></button>
      <div className="sidebar-nav-scroll"><div className="sidebar-divider" /><div className="nav-caption">{interfaceMode === 'simple' ? 'MAIN' : 'WORKSPACE'}</div><LiquidNavigation items={nav} active={interfaceMode === 'simple' && (page === 'changes' || page === 'tasks') ? 'activity' : page} onSelect={setPage} badges={{ activity: pendingCount, changes: pendingChanges.length, tasks: pendingTasks.length }} /></div>
      <div className="sidebar-bottom"><div className="mode-switch" role="group" aria-label="Interface mode"><button type="button" aria-pressed={interfaceMode === 'simple'} onClick={() => changeMode('simple')}>Simple</button><button type="button" aria-pressed={interfaceMode === 'advanced'} onClick={() => changeMode('advanced')}>Advanced</button></div><ConnectionDock server={server ?? null} tunnel={tunnel} busy={busy !== null} onMcpToggle={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port })} onTunnelToggle={() => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start')} onConnections={() => setPage('connections')} /><div className="sidebar-version"><span>v0.2.0-dev</span></div></div></aside>
    <main className="main"><header className="topbar"><div className="topbar-title"><DropdownMenu label={project?.name ?? 'Workspace'} icon={<Folder size={14} />} items={[...(snapshot?.projects ?? []).map(item => ({ label: item.name, icon: <Folder size={15} />, onSelect: () => { selectProject(item.id); setPage('projects'); void act('active-project', 'set_active', { project_id: item.id }) } })), { label: 'Add project', icon: <FolderPlus size={15} />, separatorBefore: true, onSelect: () => void addProject() }, { label: 'All projects', icon: <HardDrive size={15} />, onSelect: () => setPage('projects') }]} /><ChevronRight size={15} /><strong>{pageTitle}</strong></div><div className="topbar-tools"><button className="topbar-command" onClick={() => setPaletteOpen(true)}><Search size={14} /> Quick search <kbd>{shortcutModifier}</kbd><kbd>K</kbd></button><button aria-label="Pending approvals" title="Pending approvals" onClick={() => setPage('changes')} className="icon-button"><Bell size={17} />{pendingCount > 0 && <i />}</button><span className="topbar-avatar">MC</span></div></header>
      <div className="content-scroll"><div className="content-width">{error && <div className="backend-error"><span>{error}</span><Button variant="ghost" onClick={() => void refresh()}>Retry</Button></div>}{loading && !snapshot ? <div className="loading-page"><LoaderCircle className="spin" size={26} /> Starting local backend…</div> : <AnimatePresence mode="wait"><motion.div key={page} className="page" {...pageMotion}>{content}</motion.div></AnimatePresence>}</div></div>
    </main>
    <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={paletteActions} />
    <AnimatePresence>{onboarding && <motion.div className="onboard-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><motion.div className="onboard-card" initial={{ opacity: 0, scale: 0.96, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={gentle}><div className="onboard-symbol"><img src="/interface-logo.png" alt="" /></div><span className="eyebrow">SETUP / LOCAL WORKSPACE</span><h2>Add a local project</h2><p>Choose a trusted folder. Read access is enabled by default; edits and tasks require additional permission and local approval.</p><div className="onboard-steps"><span className="done">01 <Check size={14} /> Local backend ready</span><span>02 Add a project</span><span>03 Start MCP when you need it</span></div><div className="onboard-actions"><Button variant="ghost" onClick={() => { setOnboardDismissed(true); localStorage.setItem('liquid.onboardDismissed', '1') }}>Explore first</Button><Button variant="primary" icon={FolderPlus} onClick={() => { setOnboardDismissed(true); localStorage.setItem('liquid.onboardDismissed', '1'); void addProject() }}>Choose project</Button></div></motion.div></motion.div>}</AnimatePresence>
    <AnimatePresence>{confirmAction && <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) setConfirmAction(null) }}><motion.div role="dialog" aria-modal="true" aria-label={confirmAction.title} className="confirm-dialog" initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 8 }} transition={gentle}><button className="dialog-close" aria-label="Close" onClick={() => setConfirmAction(null)}><X size={17} /></button><div className="dialog-icon"><ShieldCheck size={22} /></div><h2>{confirmAction.title}</h2><p>{confirmAction.body}</p><div className="dialog-actions"><Button onClick={() => setConfirmAction(null)}>Cancel</Button><Button variant="primary" onClick={() => { const action = confirmAction.action; setConfirmAction(null); action() }}>Continue</Button></div></motion.div></motion.div>}</AnimatePresence>
    <div className="toast-stack" aria-live="polite">{toasts.map(item => <motion.div key={item.id} className={`toast ${item.kind}`} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>{item.kind === 'success' ? <CheckCircle2 size={17} /> : <CircleHelp size={17} />}<span>{item.message}</span><button aria-label="Dismiss notification" onClick={() => setToasts(current => current.filter(entry => entry.id !== item.id))}><X size={14} /></button></motion.div>)}</div>
  </div></div></MotionConfig>
}

function ProjectSelect({ projects, projectId, onSelect }: { projects: Project[]; projectId: number | null; onSelect: (id: number) => void }) {
  return <div className="project-select-wrap"><select aria-label="Selected project" value={projectId ?? ''} onChange={event => onSelect(Number(event.target.value))} disabled={!projects.length}><option value="" disabled>Choose project</option>{projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select><ChevronDown size={15} /></div>
}

export default App
