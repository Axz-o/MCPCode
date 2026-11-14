import { useEffect, useMemo, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { FolderKanban, ListTodo, MessageCircle, Minus, PanelLeftClose, PanelLeftOpen, Settings2, Square, X } from 'lucide-react'
import { AuroraSettings, ProjectPopover, WorkspaceSidebar } from './AuroraPanels'
import { ConversationView } from './ConversationView'
import { initialConversations, initialProjects, type PreviewConversation } from './sampleData'
import './aurora.css'

type RailSection = 'chats' | 'projects' | 'tasks' | 'settings'
const windowHandle = '__TAURI_INTERNALS__' in window ? getCurrentWindow() : null
const railItems: { id: RailSection; label: string; Icon: typeof MessageCircle }[] = [
  { id: 'chats', label: 'Chats', Icon: MessageCircle },
  { id: 'projects', label: 'Projects', Icon: FolderKanban },
  { id: 'tasks', label: 'Tasks', Icon: ListTodo },
  { id: 'settings', label: 'Settings', Icon: Settings2 },
]

export default function AuroraApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [reducedMotion, setReducedMotion] = useState(false)
  const systemReduced = useReducedMotion() ?? false
  const reduced = reducedMotion || systemReduced
  const [projects, setProjects] = useState(initialProjects)
  const [projectId, setProjectId] = useState('mcp')
  const [conversations, setConversations] = useState(initialConversations)
  const [conversationId, setConversationId] = useState('picker')
  const [query, setQuery] = useState('')
  const [rail, setRail] = useState<RailSection>('chats')
  const [projectOpen, setProjectOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tasksOpen, setTasksOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<number | null>(null)
  const project = projects.find(item => item.id === projectId) ?? projects[0]
  const conversation = conversations.find(item => item.id === conversationId) ?? null
  const visibleConversations = useMemo(() => conversations.filter(item =>
    item.title.toLowerCase().includes(query.toLowerCase()) || item.excerpt.toLowerCase().includes(query.toLowerCase())
  ), [conversations, query])

  useEffect(() => () => { if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current) }, [])

  function showNotice(message: string) {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200)
  }

  function selectConversation(item: PreviewConversation) {
    setConversationId(item.id)
    setProjectId(item.projectId)
    setRail('chats')
  }

  function selectProject(id: string) {
    setProjectId(id)
    const matchingConversation = conversations.find(item => item.projectId === id)
    if (matchingConversation) setConversationId(matchingConversation.id)
    else {
      const nextId = `draft-${Date.now()}`
      setConversations(current => [{ id: nextId, title: 'New conversation', excerpt: 'No messages yet', time: 'Now', projectId: id, messages: [] }, ...current])
      setConversationId(nextId)
    }
    setProjectOpen(false)
    setRail('chats')
  }

  function newConversation() {
    const id = `draft-${Date.now()}`
    setConversations(current => [{ id, title: 'New conversation', excerpt: 'No messages yet', time: 'Now', projectId, messages: [] }, ...current])
    setConversationId(id)
    setQuery('')
    setRail('chats')
  }

  function sendPreview(text: string) {
    if (!conversation) return
    setDrafts(current => ({ ...current, [conversation.id]: [...(current[conversation.id] ?? []), text] }))
    setConversations(current => current.map(item => item.id === conversation.id && item.messages.length === 0
      ? { ...item, title: text.slice(0, 34), excerpt: text.slice(0, 50) }
      : item))
    showNotice('Added to this local preview. No message was sent.')
  }

  function selectRail(next: RailSection) {
    setRail(next)
    if (next === 'settings') { setSettingsOpen(true); setTasksOpen(false); setProjectOpen(false) }
    if (next === 'projects') { setProjectOpen(true); setSettingsOpen(false); setTasksOpen(false) }
    if (next === 'tasks') { setTasksOpen(true); setSettingsOpen(false); setProjectOpen(false) }
    if (next === 'chats') { setSettingsOpen(false); setTasksOpen(false); setProjectOpen(false) }
  }

  function updateProject(id: string, color: string) {
    setProjects(current => current.map(item => item.id === id ? { ...item, color } : item))
  }

  return <div className="aurora" data-theme={theme} data-reduced={reduced ? 'true' : 'false'}>
    <div className="aurora-chrome">
      <div className="aurora-chrome-brand"><img src="/interface-logo.png" alt="" /><strong>MCP Code</strong><span>Preview</span></div>
      <div className="aurora-chrome-drag" aria-hidden="true" />
      <div className="aurora-window-actions">
        <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => void windowHandle?.minimize()}><Minus size={15} /></button>
        <button type="button" aria-label="Maximize window" title="Maximize" onClick={() => void windowHandle?.toggleMaximize()}><Square size={11} /></button>
        <button type="button" aria-label="Close window" title="Close" onClick={() => void windowHandle?.close()}><X size={17} /></button>
      </div>
    </div>

    <div className={`aurora-frame ${sidebarOpen ? '' : 'aurora-frame-collapsed'}`}>
      <nav className="aurora-rail" aria-label="Preview navigation">
        <div className="aurora-rail-main">
          {railItems.map(({ id, label, Icon }) => <button key={id} type="button" className="aurora-rail-button" aria-label={`${label} (preview)`} title={label} aria-current={rail === id ? 'page' : undefined} onClick={() => selectRail(id)}>
            {rail === id && <motion.span layoutId="aurora-rail-selection" className="aurora-rail-selection" transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }} />}
            <Icon size={19} strokeWidth={1.8} />
          </button>)}
        </div>
        <div className="aurora-rail-foot" title="AX Labs">AX</div>
      </nav>

      <div className="aurora-workspace">
        <WorkspaceSidebar
          open={sidebarOpen} reduced={reduced} project={project} projects={projects} conversations={visibleConversations}
          activeId={conversationId} query={query} onQuery={setQuery} onSelect={selectConversation}
          onNew={newConversation} onProjectOpen={() => setProjectOpen(value => !value)}
          onProjectSelect={selectProject} onSearchShortcut={() => setSidebarOpen(true)}
        />

        <main className="aurora-main">
          <header className="aurora-conversation-header">
            <button type="button" className="aurora-header-sidebar" aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} onClick={() => setSidebarOpen(value => !value)}>
              {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
            <div className="aurora-conversation-heading">
              <h1>{conversation?.title ?? 'New conversation'}</h1>
            </div>
            <button type="button" className="aurora-header-icon" aria-label="Open preview settings" title="Settings" onClick={() => { setSettingsOpen(true); setRail('settings') }}><Settings2 size={18} /></button>
          </header>
          <ConversationView key={conversationId} conversation={conversation} project={project} previewMessages={drafts[conversationId] ?? []} notice={notice} reduced={reduced} theme={theme} onSend={sendPreview} onProjectOpen={() => setProjectOpen(true)} />
        </main>
      </div>
    </div>

    <AnimatePresence>
      {projectOpen && <ProjectPopover key="projects" projects={projects} currentId={projectId} reduced={reduced} onSelect={selectProject} onColor={updateProject} onClose={() => { setProjectOpen(false); setRail('chats') }} />}
      {tasksOpen && <motion.div key="tasks" className="aurora-floating-panel aurora-task-panel" initial={reduced ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: reduced ? 0 : 0.2 }} role="dialog" aria-label="Example task" >
        <div className="aurora-panel-head"><strong>Task preview</strong><button type="button" aria-label="Close task preview" onClick={() => { setTasksOpen(false); setRail('chats') }}><X size={16} /></button></div>
        <p>This is an example only. No local task is running.</p>
        <div className="aurora-task-preview-row"><ListTodo size={17} /><span>Reviewing project navigation</span><small>Sample</small></div>
      </motion.div>}
      {settingsOpen && <AuroraSettings key="settings" theme={theme} reduced={reduced} reducedMotion={reducedMotion} onTheme={setTheme} onReducedMotion={setReducedMotion} onClose={() => { setSettingsOpen(false); setRail('chats') }} />}
    </AnimatePresence>
  </div>
}
