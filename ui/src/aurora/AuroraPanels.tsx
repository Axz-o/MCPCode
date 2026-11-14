import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Code2, Folder, Plus, Search, ScanSearch, Terminal, X } from 'lucide-react'
import { MicoAvatar } from '../MicoAvatar'
import type { PreviewConversation, PreviewProject } from './sampleData'

function ProjectIcon({ project, size = 16 }: { project: PreviewProject; size?: number }) {
  const Icon = project.icon === 'code' ? Code2 : project.icon === 'terminal' ? Terminal : Folder
  return <span className="aurora-project-glyph" style={{ color: project.color, backgroundColor: `color-mix(in srgb, ${project.color} 15%, transparent)` }}><Icon size={size} strokeWidth={1.8} /></span>
}

export function WorkspaceSidebar({ open, reduced, project, projects, conversations, activeId, query, onQuery, onSelect, onNew, onProjectOpen, onProjectSelect, onSearchShortcut }: {
  open: boolean; reduced: boolean; project: PreviewProject; projects: PreviewProject[]; conversations: PreviewConversation[]; activeId: string;
  query: string; onQuery: (value: string) => void; onSelect: (item: PreviewConversation) => void; onNew: () => void;
  onProjectOpen: () => void; onProjectSelect: (id: string) => void; onSearchShortcut: () => void
}) {
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onSearchShortcut()
        window.setTimeout(() => search.current?.focus(), 0)
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [onSearchShortcut])
  return <aside className="aurora-sidebar" aria-label="Preview workspace" aria-hidden={!open} inert={!open}>
    <button type="button" className="aurora-project-switcher" aria-label="Choose project" aria-haspopup="dialog" onClick={onProjectOpen}>
      <ProjectIcon project={project} size={18} />
      <span className="aurora-project-switcher-copy"><strong>{project.name}</strong><small>{project.path}</small></span>
      <ChevronDown size={16} />
    </button>

    <div className="aurora-sidebar-search">
      <Search size={17} />
      <input ref={search} aria-label="Search sample conversations" placeholder="Search conversations" value={query} onChange={event => onQuery(event.target.value)} />
      <kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
    </div>

    <div className="aurora-sidebar-section-heading"><h2>Conversations</h2><button type="button" aria-label="New conversation" title="New conversation" onClick={onNew}><Plus size={18} /></button></div>
    <div className="aurora-sidebar-scroll">
      <div className="aurora-conversation-list">
        {conversations.length === 0 && <p className="aurora-list-empty">No matching conversations.</p>}
        {conversations.map(item => <button type="button" key={item.id} className="aurora-conversation-row" aria-current={item.id === activeId ? 'page' : undefined} onClick={() => onSelect(item)}>
          {item.id === activeId && <motion.span layoutId="aurora-conversation-selection" className="aurora-conversation-selection" transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 440, damping: 38 }} />}
          <span className="aurora-conversation-row-main"><strong>{item.title}</strong><span>{item.excerpt}</span></span>
          <span className="aurora-conversation-row-end"><time>{item.time}</time>{item.unread && <><i aria-hidden="true" /><span className="aurora-sr-only">Unread sample</span></>}</span>
        </button>)}
      </div>

      <div className="aurora-sidebar-section-heading aurora-projects-heading"><h2>Folders</h2><span>{projects.length}</span></div>
      <div className="aurora-folder-list">
        {projects.map(item => <button type="button" key={item.id} className="aurora-folder-row" aria-current={item.id === project.id ? 'true' : undefined} onClick={() => onProjectSelect(item.id)}>
          <ProjectIcon project={item} /><span>{item.name}</span>{item.id === project.id && <Check size={14} />}
        </button>)}
      </div>
    </div>

    <div className="aurora-agents">
      <div className="aurora-sidebar-section-heading"><h2>Agents</h2><span>Preview</span></div>
      <div className="aurora-agent-row"><MicoAvatar state="default" size={32} reducedMotion label="Mico preview avatar" /><span><strong>Mico</strong><small>Assistant</small></span><i /></div>
      <div className="aurora-agent-row"><span className="aurora-agent-secondary"><ScanSearch size={17} /></span><span><strong>Review</strong><small>Example agent</small></span></div>
    </div>
  </aside>
}

const accentOptions = ['#8eacd5', '#b1a18f', '#97b7a3', '#b9a5c6', '#d0a19d']

export function ProjectPopover({ projects, currentId, reduced, onSelect, onColor, onClose }: {
  projects: PreviewProject[]; currentId: string; reduced: boolean;
  onSelect: (id: string) => void; onColor: (id: string, color: string) => void; onClose: () => void
}) {
  const [filter, setFilter] = useState('')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const matches = useMemo(() => projects.filter(item => `${item.name} ${item.path}`.toLowerCase().includes(filter.toLowerCase())), [projects, filter])
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [onClose])
  function keyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setIndex(value => matches.length ? (value + 1) % matches.length : 0) }
    if (event.key === 'ArrowUp') { event.preventDefault(); setIndex(value => matches.length ? (value - 1 + matches.length) % matches.length : 0) }
    if (event.key === 'Enter' && matches[index]) { event.preventDefault(); onSelect(matches[index].id) }
  }
  return <>
    <button type="button" className="aurora-popover-scrim" aria-label="Close project picker" onClick={onClose} />
    <motion.section className="aurora-project-popover" role="dialog" aria-label="Choose a sample project" initial={reduced ? false : { opacity: 0, y: -7, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -7, scale: 0.98 }} transition={{ duration: reduced ? 0 : 0.17 }}>
      <div className="aurora-popover-search"><Search size={17} /><input ref={input} value={filter} onChange={event => { setFilter(event.target.value); setIndex(0) }} onKeyDown={keyDown} placeholder="Find a folder" aria-label="Find a folder" /><kbd>Esc</kbd></div>
      <div className="aurora-popover-list">
        {matches.length === 0 && <p className="aurora-list-empty">No matching folders.</p>}
        {matches.map((item, row) => <button type="button" key={item.id} className="aurora-popover-row" data-keyboard-active={row === index} onMouseEnter={() => setIndex(row)} onClick={() => onSelect(item.id)}>
          <ProjectIcon project={item} size={18} /><span><strong>{item.name}</strong><small>{item.path}</small></span>{item.id === currentId && <Check size={16} />}
        </button>)}
      </div>
      <div className="aurora-popover-footer"><span>Folder accent</span><fieldset><legend className="aurora-sr-only">Preview folder accent</legend>{accentOptions.map(color => <button type="button" key={color} className="aurora-accent-swatch" style={{ background: color }} aria-label={`Set accent ${color}`} aria-pressed={projects.find(item => item.id === currentId)?.color === color} onClick={() => onColor(currentId, color)} />)}</fieldset></div>
    </motion.section>
  </>
}

export function AuroraSettings({ theme, reduced, reducedMotion, onTheme, onReducedMotion, onClose }: {
  theme: 'dark' | 'light'; reduced: boolean; reducedMotion: boolean; onTheme: (value: 'dark' | 'light') => void;
  onReducedMotion: (value: boolean) => void; onClose: () => void
}) {
  const [tab, setTab] = useState<'appearance' | 'connections' | 'permissions'>('appearance')
  const [micoState, setMicoState] = useState<'default' | 'working' | 'sleeping'>('default')
  const tabs = ['appearance', 'connections', 'permissions'] as const
  function tabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const current = tabs.indexOf(tab)
    const next = event.key === 'ArrowRight' ? (current + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (current - 1 + tabs.length) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
    if (next < 0) return
    event.preventDefault()
    setTab(tabs[next])
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [onClose])
  return <>
    <motion.button type="button" className="aurora-settings-scrim" aria-label="Close settings" onClick={onClose} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.16 }} />
    <motion.aside className="aurora-settings" role="dialog" aria-modal="true" aria-label="Aurora preview settings" initial={reduced ? false : { x: 420 }} animate={{ x: 0 }} exit={{ x: 420 }} transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 430, damping: 42 }}>
      <div className="aurora-settings-header"><h2>Settings</h2><button type="button" aria-label="Close settings" onClick={onClose}><X size={18} /></button></div>
      <div className="aurora-settings-nav" role="tablist" aria-label="Preview settings sections" onKeyDown={tabKeyDown}>
        {tabs.map(item => <button type="button" role="tab" key={item} aria-selected={tab === item} tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)}>{item}</button>)}
      </div>
      <div className="aurora-settings-body">
        <AnimatePresence mode="wait">
          {tab === 'appearance' && <motion.div key="appearance" initial={reduced ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.14 }}>
            <h3>Appearance</h3><p>Changes apply to this preview only.</p>
            <div className="aurora-setting-row"><span>Theme</span><div className="aurora-setting-segment"><button type="button" aria-pressed={theme === 'dark'} onClick={() => onTheme('dark')}>Dark</button><button type="button" aria-pressed={theme === 'light'} onClick={() => onTheme('light')}>Light</button></div></div>
            <div className="aurora-setting-row"><span>Reduce motion</span><button type="button" className="aurora-switch" role="switch" aria-checked={reducedMotion} aria-label="Reduce motion" onClick={() => onReducedMotion(!reducedMotion)}><span /></button></div>
            <div className="aurora-mico-preview"><MicoAvatar state={micoState} size={52} reducedMotion={reduced} label={`Mico ${micoState} preview`} /><div><strong>Mico animation</strong><small>Preview only · no task state is changed</small><div className="aurora-mico-preview-actions">{(['default', 'working', 'sleeping'] as const).map(state => <button key={state} type="button" aria-pressed={micoState === state} onClick={() => setMicoState(state)}>{state === 'default' ? 'Idle' : state === 'working' ? 'Working' : 'Sleeping'}</button>)}</div></div></div>
          </motion.div>}
          {tab === 'connections' && <motion.div key="connections" initial={reduced ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.14 }}><h3>Connections</h3><p>This visual preview does not connect to OpenAI, MCP or the tunnel. Production connection settings remain in the current app.</p><div className="aurora-settings-note">No service is connected by this preview.</div></motion.div>}
          {tab === 'permissions' && <motion.div key="permissions" initial={reduced ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.14 }}><h3>Permissions</h3><p>Project permissions and approvals are unchanged. This preview cannot edit files or run tasks.</p><div className="aurora-settings-note">Open the current app to review real requests.</div></motion.div>}
        </AnimatePresence>
      </div>
      <div className="aurora-settings-footer">Aurora visual prototype · AX Labs</div>
    </motion.aside>
  </>
}
