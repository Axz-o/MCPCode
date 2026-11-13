import { useCallback, useEffect, useRef, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react'
import {
  Activity, ArrowRight, Bell, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, Code2, File, FileCode2, Folder, FolderPlus, GitBranch, HardDrive,
  House, type LayoutDashboard, Link2, ListChecks, LoaderCircle, LockKeyhole, Play, Plus,
  RefreshCw, Search, Settings2, ShieldCheck, Square, TerminalSquare, Trash2, X,
} from 'lucide-react'
import { addedProjectId, call, type BackendParams, type Project, type Snapshot, type TunnelConfig, type TunnelStatus } from './api'
import { CommandPalette, type PaletteAction } from './CommandPalette'
import { ConnectionDock } from './ConnectionDock'
import { ConnectionsView } from './ConnectionsView'
import { AppearanceSettingsView } from './AppearanceSettingsView'
import { ActivityTimeline } from './ActivityTimeline'
import { CodeWorkspace } from './CodeWorkspace'
import { HomeView } from './HomeView'
import { LiquidNavigation } from './LiquidNavigation'
import { loadAppearance, saveAppearance, type AppearanceSettings } from './appearance'
import { loadProjectAppearances, saveProjectAppearances, type ProjectAppearances, type ProjectAppearanceOverride } from './projectAppearance'
import { ProjectGlyph } from './ProjectGlyph'
import { ProjectAppearanceEditor, ProjectAppearanceMenu } from './ProjectAppearanceControls'
import { ProjectSelect } from './ProjectSelect'
import { SidebarProjectList } from './SidebarProjectList'
import { Titlebar } from './Titlebar'
import { DropdownMenu } from './vendor/arc/dropdown-menu'
import { gentle, pageMotion, spring } from './motion'
import './index.css'

type Page = 'dashboard' | 'code' | 'projects' | 'explorer' | 'changes' | 'tasks' | 'connections' | 'activity' | 'settings'
type Toast = { id: number; message: string; kind: 'success' | 'error' }
type FileItem = { name: string; type: 'directory' | 'file'; size: number | null }
type FileList = { path: string; total: number; offset: number; items: FileItem[] }
type FileRead = { path: string; content: string; total_lines: number; start_line: number }
type AvailableTask = { key: string; command: string[]; requires_local_approval: boolean }
const isMac = /Mac/.test(navigator.platform)
const shortcutModifier = isMac ? '⌘' : 'Ctrl'

const nav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'projects', label: 'Projects', icon: HardDrive },
  { id: 'activity', label: 'Activity', icon: ListChecks },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]
const detailPageLabels: Partial<Record<Page, string>> = { explorer: 'Files', changes: 'Change approvals', tasks: 'Tasks', connections: 'Connection' }

const labels: Record<string, string> = {
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected', conflict: 'Conflict',
  rolled_back: 'Rolled back', running: 'Running', passed: 'Passed', failed: 'Failed',
  cancelled: 'Cancelled', timeout: 'Timed out', error: 'Error', stopped: 'Stopped', starting: 'Starting',
  process_running: 'Process running',
}

function statusText(value: string) { return labels[value] ?? value.replaceAll('_', ' ') }
function dateText(value: string) { return value ? new Date(`${value.replace(' ', 'T')}Z`).toLocaleString() : '—' }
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
  const [appearance, setAppearance] = useState<AppearanceSettings>(loadAppearance)
  const [projectAppearances, setProjectAppearances] = useState<ProjectAppearances>(loadProjectAppearances)
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [port, setPort] = useState(Number(localStorage.getItem('liquid.port') ?? '8765'))
  const [onboardDismissed, setOnboardDismissed] = useState(localStorage.getItem('liquid.onboardDismissed') === '1')
  const [collapsed, setCollapsed] = useState(localStorage.getItem('mcp-code.sidebarCollapsed') === '1')
  const [sidebarWidth, setSidebarWidth] = useState(() => Math.min(380, Math.max(240, Number(localStorage.getItem('mcp-code.sidebarWidth')) || 284)))
  const [sidebarResizing, setSidebarResizing] = useState(false)
  const resizingSidebar = useRef(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{ title: string; body: string; action: () => void } | null>(null)

  const theme = appearance.theme === 'system' ? (systemDark ? 'dark' : 'light') : appearance.theme
  const systemReduced = useReducedMotion()
  const motionOff = appearance.reducedMotion || !!systemReduced

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.style = appearance.style
    document.documentElement.dataset.accent = appearance.accent
    document.documentElement.dataset.density = appearance.density
    document.documentElement.dataset.typeSize = appearance.typeSize
    document.documentElement.dataset.platform = isMac ? 'mac' : 'windows'
    document.documentElement.style.colorScheme = theme
  }, [theme, appearance.style, appearance.accent, appearance.density, appearance.typeSize])

  useEffect(() => { saveAppearance(appearance) }, [appearance])
  useEffect(() => { saveProjectAppearances(projectAppearances) }, [projectAppearances])

  function updateAppearance(patch: Partial<AppearanceSettings>) { setAppearance(current => ({ ...current, ...patch })) }

  function updateProjectAppearance(item: Project, patch: Partial<ProjectAppearanceOverride>) {
    setProjectAppearances(current => ({ ...current, [item.id]: { ...(current[item.id]?.root === item.root ? current[item.id] : {}), ...patch, root: item.root } }))
  }

  function resetProjectAppearance(item: Project) {
    setProjectAppearances(current => { const next = { ...current }; delete next[item.id]; return next })
  }

  function toggleSidebar() {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem('mcp-code.sidebarCollapsed', next ? '1' : '0')
  }

  function resizeSidebar(width: number) {
    const next = Math.min(380, Math.max(240, width))
    setSidebarWidth(next)
    localStorage.setItem('mcp-code.sidebarWidth', String(next))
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
  const act = useCallback(async (key: string, method: string, params: BackendParams = {}, success?: string) => {
    setBusy(key)
    try { const result = await call<unknown>(method, params); await refresh(true); if (success) toast(success); return result }
    catch (cause) { toast(String(cause), 'error'); return null }
    finally { setBusy(null) }
  }, [refresh, toast])

  const project = snapshot?.projects.find(item => item.id === projectId) ?? null
  const pendingChanges = snapshot?.changes.filter(item => item.status === 'pending') ?? []
  const pendingTasks = snapshot?.tasks.filter(item => item.status === 'pending') ?? []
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
      const result = await act('add-project', 'add_project', { root })
      if (result === null) return
      const id = addedProjectId(result)
      if (id === null) { toast('Invalid project response', 'error'); return }
      setProjectId(id); setPage('projects'); toast('Project added with read access')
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
  async function openChatGPT() {
    try { await openUrl('https://chatgpt.com/') }
    catch (cause) { toast(`Could not open ChatGPT: ${String(cause)}`, 'error') }
  }
  async function copyEndpoint() {
    if (!server?.endpoint) return
    try { await navigator.clipboard.writeText(server.endpoint); toast('Local endpoint copied') }
    catch (cause) { toast(`Could not copy endpoint: ${String(cause)}`, 'error') }
  }
  function selectProject(id: number) { setProjectId(id); setFilePath('.'); setFileSearch(null); setFilePreview(null) }
  function activateProject(id: number) { selectProject(id); void act('active-project', 'set_active', { project_id: id }) }
  function navigateFileList(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLButtonElement) || !event.target.classList.contains('file-row')) return
    if (event.key === 'ArrowLeft' && filePath !== '.' && !fileSearch) {
      event.preventDefault()
      setFilePath(filePath.split('/').slice(0, -1).join('/') || '.')
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.file-row'))
    const index = rows.indexOf(event.target)
    if (index < 0) return
    event.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }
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
  const pageTitle = nav.find(item => item.id === page)?.label ?? detailPageLabels[page] ?? 'Home'
  const onboarding = snapshot && !snapshot.projects.length && !onboardDismissed
  const pendingCount = snapshot?.summary ? snapshot.summary.pending_changes + snapshot.summary.pending_tasks : pendingChanges.length + pendingTasks.length
  const paletteActions: PaletteAction[] = [
    ...nav.map(item => ({ id: `page-${item.id}`, label: item.label, group: 'Navigate' as const, icon: item.icon, keys: item.id === 'dashboard' ? [shortcutModifier.toUpperCase(), '1'] : item.id === 'projects' ? [shortcutModifier.toUpperCase(), '2'] : undefined, run: () => setPage(item.id) })),
    ...(snapshot?.projects ?? []).map(item => ({ id: `project-${item.id}`, label: item.name, detail: shortPath(item.root), group: 'Projects' as const, icon: Folder, keywords: [item.root], run: () => { activateProject(item.id); setPage('code') } })),
    { id: 'add-project', label: 'Add project', detail: 'Choose a local folder', group: 'Actions', icon: FolderPlus, run: () => void addProject() },
    { id: 'refresh', label: 'Refresh workspace', detail: 'Reload local state', group: 'Actions', icon: RefreshCw, run: () => void refresh() },
    { id: 'toggle-mcp', label: server?.state === 'running' ? 'Stop MCP server' : 'Start MCP server', group: 'Actions', icon: server?.state === 'running' ? Square : Play, run: () => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port }) },
    { id: 'toggle-tunnel', label: tunnel?.state === 'process_running' ? 'Stop tunnel' : 'Start tunnel', detail: 'Official tunnel-client', group: 'Actions', icon: Activity, run: () => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start') },
    { id: 'diagnose-tunnel', label: 'Diagnose tunnel', detail: 'Run tunnel-client doctor', group: 'Actions', icon: ShieldCheck, run: () => { setPage('connections'); void tunnelAction('tunnel_diagnose') } },
    { id: 'open-changes', label: 'Review changes', group: 'Actions', icon: GitBranch, run: () => setPage('changes') },
    { id: 'open-tasks', label: 'Open tasks', group: 'Actions', icon: TerminalSquare, run: () => setPage('tasks') },
    { id: 'open-connections', label: 'Connection settings', group: 'Actions', icon: Link2, run: () => setPage('connections') },
  ]

  const content = (() => {
    if (!snapshot) return <div className="loading-page"><LoaderCircle className="spin" size={26} /> Connecting to local backend…</div>
    if (page === 'dashboard') return <HomeView projects={snapshot.projects} events={snapshot.events} tasks={snapshot.tasks} summary={snapshot.summary} server={snapshot.server} tunnel={tunnel} pendingChanges={snapshot.summary?.pending_changes ?? pendingChanges.length} pendingTasks={snapshot.summary?.pending_tasks ?? pendingTasks.length} busy={busy !== null} appearance={appearance} projectAppearances={projectAppearances} theme={theme} onProjectAppearance={updateProjectAppearance} onResetProjectAppearance={resetProjectAppearance} onAddProject={() => void addProject()} onProject={id => { activateProject(id); setPage('code') }} onChanges={() => setPage('changes')} onTasks={() => setPage('tasks')} onActivity={() => setPage('activity')} onCode={() => setPage('code')} onConnections={() => setPage('connections')} onMcpToggle={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port })} />
    if (page === 'code') return <CodeWorkspace snapshot={snapshot} tunnel={tunnel} project={project} busy={busy !== null} reducedMotion={motionOff} onProject={activateProject} onAddProject={() => void addProject()} onStartMcp={() => void act('server', 'start_mcp', { port }, 'Local MCP server started')} onConnections={() => setPage('connections')} onChanges={() => setPage('changes')} onTasks={() => setPage('tasks')} onActivity={() => setPage('activity')} onOpenChatGPT={() => void openChatGPT()} onCopyEndpoint={() => void copyEndpoint()} />
    if (page === 'projects') return <><SectionHead eyebrow="YOUR WORKSPACES" title="Projects" action={<Button variant="primary" icon={FolderPlus} onClick={() => void addProject()} disabled={busy !== null}>Add project</Button>} />
      {snapshot.projects.length ? <div className="project-layout"><div className="project-list">{snapshot.projects.map(item => <motion.div layout key={item.id} className={`project-card project-card-with-menu ${projectId === item.id ? 'selected' : ''}`} transition={spring}>
        <button type="button" className="project-card-main" onClick={() => activateProject(item.id)}><ProjectGlyph project={item} overrides={projectAppearances} defaults={appearance} theme={theme} /><span className="project-card-copy"><strong>{item.name}</strong><small>{shortPath(item.root)}</small></span><span className="project-arrow"><ArrowRight size={16} /></span></button><ProjectAppearanceMenu project={item} overrides={projectAppearances} defaults={appearance} onChange={updateProjectAppearance} onReset={resetProjectAppearance} /></motion.div>)}</div>
        {project && <motion.div layout className="project-detail" transition={gentle}><Panel><div className="detail-title"><ProjectGlyph project={project} overrides={projectAppearances} defaults={appearance} theme={theme} size={24} /><div><span className="eyebrow">Project {project.id}</span><h2>{project.name}</h2><p>{shortPath(project.root)}</p></div></div>
          <div className="detail-actions"><Button variant="primary" icon={Code2} onClick={() => setPage('code')}>Open in Code</Button><Button icon={Folder} onClick={() => { setPage('explorer'); setFilePath('.') }}>Explore files</Button><Button icon={TerminalSquare} onClick={() => setPage('tasks')}>Open tasks</Button></div></Panel>
          <Panel><ProjectAppearanceEditor project={project} overrides={projectAppearances} defaults={appearance} onChange={updateProjectAppearance} onReset={resetProjectAppearance} /></Panel>
          <Panel><SectionHead eyebrow="ACCESS CONTROL" title="Permissions" />
            {(['can_read', 'can_edit', 'can_delete', 'can_build'] as const).map(key => <div className="permission-row" key={key}><div><strong>{key.replace('can_', '').replace(/^./, c => c.toUpperCase())}</strong><small>{key === 'can_read' ? 'Read project files' : key === 'can_build' ? 'Request fixed build and test tasks' : `${key.replace('can_', '')} files after local approval`}</small></div><button type="button" role="switch" aria-checked={!!project[key]} aria-label={`${key.replace('can_', '')} access`} className={`switch ${project[key] ? 'on' : ''}`} onClick={() => togglePermission(key)} disabled={busy !== null}><span /></button></div>)}
          </Panel><Panel><SectionHead eyebrow="AVAILABLE COMMANDS" title="Project tasks" />{availableTasks.length ? availableTasks.map(item => <div className="task-catalog-row" key={item.key}><Code2 size={16} /><span>{item.key}</span><code>{item.command.join(' ')}</code></div>) : <p className="subtle">No supported task manifests found.</p>}
            <div className="interpreter-row"><div><strong>Python interpreter</strong><small>{project.python_interpreter ?? 'Automatic: project .venv, then system Python'}</small></div><Button variant="ghost" onClick={() => void chooseInterpreter()}>Choose</Button>{project.python_interpreter && <Button variant="ghost" onClick={() => void act('interpreter', 'set_interpreter', { project_id: project.id, path: null }, 'Automatic interpreter restored')}>Reset</Button>}</div></Panel>
          <button type="button" className="text-danger" onClick={() => setConfirmAction({ title: `Remove ${project.name}?`, body: 'This removes the project and its local pending records from MCP Code. Project files are not deleted.', action: () => void act('remove-project', 'remove_project', { project_id: project.id }, 'Project removed') })}><Trash2 size={15} /> Remove project from MCP Code</button></motion.div>}</div>
        : <Empty icon={FolderPlus} title="No projects yet" text="Add a trusted local folder to make it available to the MCP workspace." action={<Button variant="primary" icon={Plus} onClick={() => void addProject()}>Add your first project</Button>} />}</>
    if (page === 'explorer') return <><SectionHead eyebrow="PROJECT FILES" title="Explorer" action={<ProjectSelect projects={snapshot.projects} projectId={projectId} onSelect={selectProject} reducedMotion={motionOff} />} />
      {project ? <div className="explorer-layout"><Panel className="file-pane"><div className="search-line"><Search size={16} /><input aria-label="Search files" placeholder="Find files by name…" value={fileQuery} onChange={event => setFileQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void searchFiles() }} /><button type="button" aria-label="Search" onClick={() => void searchFiles()}><ArrowRight size={16} /></button></div>
        <div className="path-line"><button type="button" onClick={() => { setFilePath('.'); setFileSearch(null) }}>/{project.name}</button>{filePath !== '.' && <><ChevronRight size={13} /><span>{filePath}</span></>}</div>
        {fileSearch ? <div className="file-list" onKeyDown={navigateFileList}>{fileSearch.length ? fileSearch.map(path => <button type="button" className="file-row" key={path} onClick={() => void previewFile(path)}><FileCode2 size={17} /><span>{path}</span></button>) : <p className="subtle inset">No matching files.</p>}</div>
          : fileList ? <div className="file-list" onKeyDown={navigateFileList}>{filePath !== '.' && <button type="button" className="file-row" onClick={() => setFilePath(filePath.split('/').slice(0, -1).join('/') || '.')}><ChevronDown size={16} /><span>..</span></button>}{fileList.items.map(item => <button type="button" className={`file-row ${filePreview?.path === (filePath === '.' ? item.name : `${filePath}/${item.name}`) ? 'active' : ''}`} key={item.name} onClick={() => { const path = filePath === '.' ? item.name : `${filePath}/${item.name}`; if (item.type === 'directory') setFilePath(path); else void previewFile(path) }}>{item.type === 'directory' ? <Folder size={17} /> : <File size={17} />}<span>{item.name}</span>{item.type === 'directory' && <ChevronRight size={14} />}</button>)}{fileList.total > fileList.items.length && <Button variant="ghost" onClick={() => void call<FileList>('list_files', { project_id: project.id, path: filePath, offset: fileList.items.length, limit: 100 }).then(next => setFileList({ ...next, items: [...fileList.items, ...next.items] })).catch(cause => toast(String(cause), 'error'))}>Load more ({fileList.total - fileList.items.length})</Button>}</div>
          : <div className="loading-inline"><LoaderCircle size={17} className="spin" /> Loading files…</div>}</Panel>
        <Panel className="preview-pane">{filePreview ? <><div className="preview-header"><div><span className="eyebrow">READ ONLY PREVIEW</span><h3>{filePreview.path}</h3></div><span className="subtle">{filePreview.total_lines} lines</span></div><pre className="code-preview">{filePreview.content.split('\n').map((line, index) => <span className="code-line" key={index}><span className="line-number">{filePreview.start_line + index}</span><span>{line}</span></span>)}</pre>{filePreview.total_lines > 500 && <p className="subtle inset">Preview is limited to the first 500 lines.</p>}</> : <Empty icon={FileCode2} title="Select a file" text="Choose a file to preview its contents within the project's permissions." />}</Panel></div>
        : <Empty icon={Folder} title="Choose a project" text="Add a project to browse its files." action={<Button onClick={() => void addProject()}>Add project</Button>} />}</>
    if (page === 'changes') return <><SectionHead eyebrow="LOCAL APPROVAL" title="Changes" action={<span className="count-label">{pendingChanges.length} awaiting review</span>} />
      {snapshot.changes.length ? <div className="review-layout"><Panel className="review-list"><div className="list-caption">PROPOSED CHANGES</div>{snapshot.changes.map(change => <button type="button" className={`review-item ${selectedChange === change.id ? 'active' : ''}`} key={change.id} onClick={() => setSelectedChange(change.id)}><span className="change-icon"><FileCode2 size={17} /></span><span><strong>{change.path}</strong><small>{change.kind} · {projectName(snapshot.projects, change.project_id)}</small></span><StatusPill state={change.status} /></button>)}</Panel>
        <Panel className="diff-pane">{currentChange ? <><div className="diff-header"><div><span className="eyebrow">CHANGE #{currentChange.id} / {currentChange.kind.toUpperCase()}</span><h3>{currentChange.path}</h3><small>{dateText(currentChange.created_at)} · {projectName(snapshot.projects, currentChange.project_id)}</small></div><StatusPill state={currentChange.status} /></div><div className="diff-body">{diff ? diff.split('\n').map((line, index) => <div className={`diff-line ${line.startsWith('+') && !line.startsWith('+++') ? 'added' : line.startsWith('-') && !line.startsWith('---') ? 'removed' : line.startsWith('@@') ? 'hunk' : ''}`} key={index}><span className="line-number">{index + 1}</span><code>{line || ' '}</code></div>) : <p className="subtle inset">Loading diff…</p>}</div><div className="review-footer"><span><ShieldCheck size={16} /> Approval is checked again by the backend</span>{currentChange.status === 'pending' && <div><Button variant="ghost" onClick={() => setConfirmAction({ title: 'Reject this change?', body: `Reject ${currentChange.kind} for ${currentChange.path}?`, action: () => void act('change', 'reject_change', { change_id: currentChange.id }, 'Change rejected') })} disabled={busy !== null}>Reject</Button><Button variant="primary" icon={Check} onClick={() => setConfirmAction({ title: 'Approve this change?', body: `Apply ${currentChange.kind} to ${currentChange.path}? Review the diff before continuing.`, action: () => void act('change', 'approve_change', { change_id: currentChange.id }, 'Change approved') })} disabled={busy !== null}>Approve change</Button></div>}{currentChange.status === 'approved' && <Button onClick={() => setConfirmAction({ title: 'Roll back this change?', body: 'The backend will verify the file has not changed since approval.', action: () => void act('change', 'rollback_change', { change_id: currentChange.id }, 'Change rolled back') })}>Roll back</Button>}</div></> : <Empty icon={GitBranch} title="Select a change" text="Review the full diff before approving." />}</Panel></div>
        : <Empty icon={CheckCircle2} title="All clear" text="Proposed file changes from MCP clients will appear here for local review." />}</>
    if (page === 'tasks') return <><SectionHead eyebrow="FIXED TASK CATALOG" title="Tasks" action={<ProjectSelect projects={snapshot.projects} projectId={projectId} onSelect={selectProject} reducedMotion={motionOff} />} />
      {project && <Panel className="catalog-panel"><div><span className="eyebrow">AVAILABLE FOR {project.name.toUpperCase()}</span><h3>Request a task</h3></div><div className="catalog-actions">{availableTasks.map(task => <Button key={task.key} icon={Play} disabled={busy !== null || !project.can_build} title={task.command.join(' ')} onClick={() => void act('task', 'request_task', { project_id: project.id, key: task.key }, 'Task queued for local approval')}>{task.key.replaceAll('_', ' ')}</Button>)}{!availableTasks.length && <span className="subtle">No supported tasks in this project.</span>}</div>{!project.can_build && <small className="subtle">Enable build permission in Projects to request tasks.</small>}</Panel>}
      {snapshot.tasks.length ? <div className="review-layout"><Panel className="review-list"><div className="list-caption">TASK HISTORY</div>{snapshot.tasks.map(task => <button type="button" key={task.id} className={`review-item ${selectedTask === task.id ? 'active' : ''}`} onClick={() => { setSelectedTask(task.id); selectProject(task.project_id) }}><span className="change-icon"><TerminalSquare size={17} /></span><span><strong>{task.task_key}</strong><small>{projectName(snapshot.projects, task.project_id)} · {dateText(task.created_at)}</small></span><StatusPill state={task.status} /></button>)}</Panel>
        <Panel className="task-detail">{currentTask ? <><div className="diff-header"><div><span className="eyebrow">TASK #{currentTask.id}</span><h3>{currentTask.task_key}</h3><small>{projectName(snapshot.projects, currentTask.project_id)} · {dateText(currentTask.created_at)}</small></div><StatusPill state={currentTask.status} /></div><div className="task-meta"><span>Exit code <strong>{currentTask.exit_code ?? '—'}</strong></span><span>Finished <strong>{dateText(currentTask.decided_at ?? '')}</strong></span></div><div className="log-head"><span>OUTPUT</span><Button variant="ghost" onClick={() => void navigator.clipboard.writeText(currentTask.output)} disabled={!currentTask.output}>Copy logs</Button></div><pre className="task-output">{currentTask.output || (currentTask.status === 'pending' ? 'Awaiting local approval.' : 'No output yet.')}</pre><div className="review-footer"><span><LockKeyhole size={16} /> Fixed command, local approval</span><div>{currentTask.status === 'pending' && <><Button variant="ghost" disabled={busy !== null} onClick={() => setConfirmAction({ title: 'Reject this task?', body: `Reject ${currentTask.task_key}?`, action: () => void act('task', 'reject_task', { task_id: currentTask.id }, 'Task rejected') })}>Reject</Button><Button variant="primary" disabled={busy !== null} onClick={() => setConfirmAction({ title: 'Run this task?', body: `Command: ${availableTasks.find(item => item.key === currentTask.task_key && projectId === currentTask.project_id)?.command.map(part => /\s/.test(part) ? `"${part}"` : part).join(' ') ?? 'See project task catalog'}\n\nApproved tasks execute project code as your Windows user. Run tasks only in projects you trust.`, action: () => void act('task', 'approve_task', { task_id: currentTask.id }, 'Task started') })}>Approve & run</Button></>}{currentTask.status === 'running' && <Button variant="danger" onClick={() => void act('task', 'cancel_task', { task_id: currentTask.id }, 'Task cancelled')}>Cancel task</Button>}</div></div></> : <Empty icon={TerminalSquare} title="Select a task" text="Task details and logs appear here." />}</Panel></div>
        : <Empty icon={TerminalSquare} title="No tasks yet" text="Request one of the fixed project tasks; every run requires local approval." />}</>
    if (page === 'connections') return <ConnectionsView server={server ?? null} tunnel={tunnel} port={port} busy={busy !== null} diagnostics={diagnostics} reducedMotion={motionOff} fluid={appearance.motionIntensity === 'fluid'} onRefresh={() => void refresh()} onMcpToggle={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port }, server?.state === 'running' ? 'MCP server stopped' : 'MCP server started')} onTunnelToggle={() => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start')} onDiagnose={() => void tunnelAction('tunnel_diagnose')} />
    if (page === 'activity') return <div className="advanced-page"><SectionHead eyebrow="Recent workspace events" title="Activity" action={<span className="count-label">Latest {snapshot.events.length} events</span>} />
      <ActivityTimeline events={snapshot.events} projects={snapshot.projects} reducedMotion={motionOff} /></div>
    return <><AppearanceSettingsView value={appearance} onChange={updateAppearance} /><div className="settings-grid">
      <Panel><SectionHead title="Workspace tools" /><div className="setting-row"><div><strong>Connection and diagnostics</strong><small>Local MCP, secure tunnel and their separate status checks.</small></div><Button onClick={() => setPage('connections')}>Open</Button></div><div className="setting-row"><div><strong>Change approvals</strong><small>Review proposed diffs before they reach project files.</small></div><Button onClick={() => setPage('changes')}>Open</Button></div><div className="setting-row"><div><strong>Approved tasks</strong><small>Only fixed project commands can run after local approval.</small></div><Button onClick={() => setPage('tasks')}>Open</Button></div><div className="setting-row"><div><strong>File explorer</strong><small>Browse registered project files within their permissions.</small></div><Button onClick={() => setPage('explorer')}>Open</Button></div></Panel>
      <Panel><SectionHead eyebrow="LOCAL SERVER" title="MCP configuration" /><div className="setting-row"><div><strong>Listening port</strong><small>Loopback only. Takes effect when starting the server.</small></div><input className="port-input" type="number" min="1024" max="65535" aria-label="MCP server port" value={port} onChange={event => setPort(Number(event.target.value))} /></div><div className="setting-row"><div><strong>Authentication</strong><small>Existing local Bearer token remains required.</small></div><LockKeyhole size={18} className="muted-icon" /></div></Panel>
      <Panel><SectionHead eyebrow="TUNNEL" title="Official client" /><div className="setting-row"><div><strong>Executable</strong><small>{tunnelDraft?.executable || 'Find tunnel-client.exe on PATH'}</small></div><Button variant="ghost" onClick={() => void chooseTunnelExecutable()}>Choose</Button></div><div className="setting-row"><div><strong>Profile</strong><small>Used with tunnel-client run --profile</small></div><input className="settings-input" aria-label="Tunnel profile" value={tunnelDraft?.profile ?? ''} onChange={event => setTunnelDraft(current => current ? { ...current, profile: event.target.value } : current)} /></div><div className="setting-row"><div><strong>Start local MCP with app</strong><small>Off by default</small></div><button type="button" className={`switch ${tunnelDraft?.auto_start_mcp ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.auto_start_mcp} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, auto_start_mcp: !tunnelDraft.auto_start_mcp, mcp_port: port })}><span /></button></div><div className="setting-row"><div><strong>Start tunnel with app</strong><small>Requires credential in the app environment</small></div><button type="button" className={`switch ${tunnelDraft?.auto_start_tunnel ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.auto_start_tunnel} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, auto_start_tunnel: !tunnelDraft.auto_start_tunnel })}><span /></button></div><div className="setting-row"><div><strong>Reconnect on unexpected exit</strong><small>Retries only processes started by this app</small></div><button type="button" className={`switch ${tunnelDraft?.reconnect ? 'on' : ''}`} role="switch" aria-checked={!!tunnelDraft?.reconnect} onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, reconnect: !tunnelDraft.reconnect })}><span /></button></div><Button variant="primary" onClick={() => tunnelDraft && void saveTunnel({ ...tunnelDraft, mcp_port: port })} disabled={busy !== null || !tunnelDraft}>Save tunnel settings</Button></Panel>
      <Panel><SectionHead eyebrow="ACCOUNT · UPDATES & ABOUT" title="App information" /><div className="setting-row"><div><strong>Account</strong><small>Unavailable in this local build. No sign-in or cloud sync is configured.</small></div></div><div className="setting-row"><div><strong>Updates</strong><small>Automatic update checking is not configured for this alpha.</small></div></div><div className="setting-row"><div><strong>Backend version</strong><small>Existing Python MCP service</small></div><code>{snapshot.version}</code></div><div className="setting-row"><div><strong>Desktop version</strong><small>Windows public alpha candidate</small></div><code>0.1.0</code></div></Panel></div></>
  })()

  return <MotionConfig reducedMotion={motionOff ? 'always' : 'user'}><div className="window-frame" data-theme={theme} data-style={appearance.style} data-motion={motionOff ? 'off' : 'on'} data-motion-intensity={appearance.motionIntensity}>
    <Titlebar projectName={project?.name ?? 'Workspace'} collapsed={collapsed} onToggleSidebar={toggleSidebar} onError={windowError} />
    <div className={`app-shell alpha-shell ${collapsed ? 'sidebar-collapsed' : ''} ${sidebarResizing ? 'sidebar-resizing' : ''}`} style={!collapsed ? { gridTemplateColumns: `${sidebarWidth}px minmax(0, 1fr)` } : undefined}>
    <aside className="sidebar" aria-label="Workspace navigation">
      <div className="sidebar-rail">
        <button type="button" className="rail-brand" aria-label="MCP Code Home" title="Home" onClick={() => setPage('dashboard')}><img src="/interface-logo.png" alt="" /></button>
        <button type="button" className="rail-search" aria-label="Open command palette" title={`Search commands (${shortcutModifier} K)`} onClick={() => setPaletteOpen(true)}><Search size={17} /></button>
        <div className="rail-nav-scroll"><LiquidNavigation items={nav} active={['changes', 'tasks', 'explorer', 'connections'].includes(page) ? 'code' : page} onSelect={setPage} badges={{ activity: pendingCount }} fluid={appearance.style === 'liquid' && appearance.motionIntensity === 'fluid'} reducedMotion={motionOff} /></div>
        {collapsed && <div className="rail-bottom"><button type="button" className="rail-connection" aria-label={`Connections: MCP ${server?.state === 'running' ? 'running' : 'stopped'}, tunnel ${tunnel?.state === 'process_running' ? 'running' : 'stopped'}`} title="Connections" onClick={() => setPage('connections')}><span className={`dock-live-dot ${server?.state === 'running' ? 'live' : ''}`} /><Activity size={18} /></button></div>}
      </div>
      <div className="sidebar-panel" aria-hidden={collapsed} inert={collapsed}>
        <div className="workspace-heading"><strong>Workspace</strong><span>{snapshot?.projects.length ?? 0} projects</span></div>
        <button type="button" className="workspace-search" onClick={() => setPaletteOpen(true)}><Search size={15} /><span>Search commands</span><kbd>{shortcutModifier} K</kbd></button>
        <div className="workspace-panel-scroll"><SidebarProjectList projects={snapshot?.projects ?? []} activeProjectId={projectId} appearances={projectAppearances} defaults={appearance} theme={theme} onSelect={item => { activateProject(item.id); setPage('code') }} onAdd={() => void addProject()} /></div>
        <div className="workspace-panel-bottom">{!collapsed && <ConnectionDock server={server ?? null} tunnel={tunnel} busy={busy !== null} onMcpToggle={() => void act('server', server?.state === 'running' ? 'stop_mcp' : 'start_mcp', server?.state === 'running' ? {} : { port })} onTunnelToggle={() => void tunnelAction(tunnel?.state === 'process_running' ? 'tunnel_stop' : 'tunnel_start')} onConnections={() => setPage('connections')} />}<div className="sidebar-version"><span>v0.1.0 alpha</span></div></div>
      </div>
      {!collapsed && <div className="sidebar-resize-handle" role="separator" aria-label="Resize workspace sidebar" aria-orientation="vertical" aria-valuemin={240} aria-valuemax={380} aria-valuenow={sidebarWidth} tabIndex={0}
        onPointerDown={event => { if (event.button !== 0) return; resizingSidebar.current = true; setSidebarResizing(true); event.currentTarget.setPointerCapture(event.pointerId) }}
        onPointerMove={event => { if (resizingSidebar.current) resizeSidebar(event.clientX) }}
        onPointerUp={event => { resizingSidebar.current = false; setSidebarResizing(false); event.currentTarget.releasePointerCapture(event.pointerId) }}
        onLostPointerCapture={() => { resizingSidebar.current = false; setSidebarResizing(false) }}
        onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); resizeSidebar(sidebarWidth + (event.key === 'ArrowRight' ? 16 : -16)) } else if (event.key === 'Home') { event.preventDefault(); resizeSidebar(240) } else if (event.key === 'End') { event.preventDefault(); resizeSidebar(380) } }} />}
    </aside>
    <main className="main"><header className="topbar"><div className="topbar-title"><DropdownMenu label={project?.name ?? 'Workspace'} icon={<Folder size={14} />} items={[...(snapshot?.projects ?? []).map(item => ({ label: item.name, icon: <Folder size={15} />, onSelect: () => { activateProject(item.id); setPage('code') } })), { label: 'Add project', icon: <FolderPlus size={15} />, separatorBefore: true, onSelect: () => void addProject() }, { label: 'All projects', icon: <HardDrive size={15} />, onSelect: () => setPage('projects') }]} /><ChevronRight size={15} /><strong>{pageTitle}</strong></div><div className="topbar-tools"><button type="button" className="topbar-command" onClick={() => setPaletteOpen(true)}><Search size={14} /> Quick search <kbd>{shortcutModifier}</kbd><kbd>K</kbd></button><button type="button" aria-label="Pending approvals" title="Pending approvals" onClick={() => setPage('changes')} className="icon-button"><Bell size={17} />{pendingCount > 0 && <i />}</button><span className="topbar-avatar">MC</span></div></header>
      <div className="content-scroll"><div className="content-width">{error && <div className="backend-error"><span>{error}</span><Button variant="ghost" onClick={() => void refresh()}>Retry</Button></div>}{loading && !snapshot ? <div className="loading-page"><LoaderCircle className="spin" size={26} /> Starting local backend…</div> : <AnimatePresence initial={false} mode="popLayout"><motion.div key={page} className="page" {...pageMotion}>{content}</motion.div></AnimatePresence>}</div></div>
    </main>
    <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} actions={paletteActions} />
    <AnimatePresence>{onboarding && <motion.div className="onboard-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><motion.div className="onboard-card" initial={{ opacity: 0, scale: 0.96, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={gentle}><div className="onboard-symbol"><img src="/interface-logo.png" alt="" /></div><span className="eyebrow">SETUP / LOCAL WORKSPACE</span><h2>Add a local project</h2><p>Choose a trusted folder. Read access is enabled by default; edits and tasks require additional permission and local approval.</p><div className="onboard-steps"><span className="done">01 <Check size={14} /> Local backend ready</span><span>02 Add a project</span><span>03 Start MCP when you need it</span></div><div className="onboard-actions"><Button variant="ghost" onClick={() => { setOnboardDismissed(true); localStorage.setItem('liquid.onboardDismissed', '1') }}>Explore first</Button><Button variant="primary" icon={FolderPlus} onClick={() => { setOnboardDismissed(true); localStorage.setItem('liquid.onboardDismissed', '1'); void addProject() }}>Choose project</Button></div></motion.div></motion.div>}</AnimatePresence>
    <AnimatePresence>{confirmAction && <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={event => { if (event.target === event.currentTarget) setConfirmAction(null) }}><motion.div role="dialog" aria-modal="true" aria-label={confirmAction.title} className="confirm-dialog" initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 8 }} transition={gentle}><button type="button" className="dialog-close" aria-label="Close" onClick={() => setConfirmAction(null)}><X size={17} /></button><div className="dialog-icon"><ShieldCheck size={22} /></div><h2>{confirmAction.title}</h2><p>{confirmAction.body}</p><div className="dialog-actions"><Button onClick={() => setConfirmAction(null)}>Cancel</Button><Button variant="primary" onClick={() => { const action = confirmAction.action; setConfirmAction(null); action() }}>Continue</Button></div></motion.div></motion.div>}</AnimatePresence>
    <div className="toast-stack" aria-live="polite">{toasts.map(item => <motion.div key={item.id} className={`toast ${item.kind}`} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>{item.kind === 'success' ? <CheckCircle2 size={17} /> : <CircleHelp size={17} />}<span>{item.message}</span><button type="button" aria-label="Dismiss notification" onClick={() => setToasts(current => current.filter(entry => entry.id !== item.id))}><X size={14} /></button></motion.div>)}</div>
  </div></div></MotionConfig>
}

export default App
