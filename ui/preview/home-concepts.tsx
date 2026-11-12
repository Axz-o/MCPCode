import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { BotAvatar } from 'bot-avatars'
import {
  Activity, ArrowRight, Check, ChevronDown, ChevronRight, CircleHelp,
  Command, Folder, FolderPlus, House, Link2, MoreHorizontal, Search,
  Settings2, ShieldCheck, SlidersHorizontal, Square, X,
} from 'lucide-react'
import './home-concepts.css'

type Concept = 'a' | 'b'
type Destination = 'Home' | 'Projects' | 'Activity' | 'Settings'

const params = new URLSearchParams(location.search)
const concept: Concept = params.get('concept') === 'b' ? 'b' : 'a'

const projects = [
  { name: 'MCP Code', path: 'D:\\Pulpit\\MCPCode', detail: 'Active now', initial: 'MC', tone: 'ink' },
  { name: 'Secure MCP Tunnel', path: 'D:\\Pulpit\\secure-mcp-tunnel', detail: 'Yesterday', initial: 'ST', tone: 'slate' },
  { name: 'Notes Workspace', path: 'D:\\Projekty\\notes-workspace', detail: 'Monday', initial: 'NW', tone: 'sand' },
]

const destinations: { name: Destination; icon: typeof House }[] = [
  { name: 'Home', icon: House },
  { name: 'Projects', icon: Folder },
  { name: 'Activity', icon: Activity },
  { name: 'Settings', icon: Settings2 },
]

export function Titlebar({ variant }: { variant: Concept }) {
  return <div className="prototype-titlebar">
    <div className="window-controls" aria-hidden="true"><i /><i /><i /></div>
    <div className="window-title"><img src="/app-icon.png" alt="" /> MCP Code</div>
    {variant === 'a' ? <button className="titlebar-search"><Search size={14} /> Search <kbd>⌘ K</kbd></button> : <div className="titlebar-trailing"><span>Local workspace</span><button aria-label="Search"><Search size={16} /></button></div>}
  </div>
}

export function Sidebar({ variant, destination, onDestination }: { variant: Concept; destination: Destination; onDestination: (value: Destination) => void }) {
  return <aside className="prototype-sidebar">
    <div className="sidebar-identity"><img src="/interface-logo.png" alt="MCP Code" /></div>
    <nav aria-label="Main navigation">
      {destinations.map(({ name, icon: Icon }) => <button key={name} className={`sidebar-link ${destination === name ? 'selected' : ''}`} onClick={() => onDestination(name)}>
        {variant === 'b' && destination === name && <motion.span layoutId="liquid-nav-selection" className="sidebar-selection" transition={{ type: 'spring', stiffness: 410, damping: 38 }} />}
        <Icon size={17} strokeWidth={1.85} /><span>{name}</span>{name === 'Activity' && <em>1</em>}
      </button>)}
    </nav>
    <div className="sidebar-foot"><div className="sidebar-workspace"><span className="workspace-monogram">S</span><span><strong>Personal workspace</strong><small>On this computer</small></span><ChevronDown size={13} /></div><div className="sidebar-mode"><span>Simple mode</span><span>Advanced <ArrowRight size={12} /></span></div></div>
  </aside>
}

export function NativeHome() {
  const [destination, setDestination] = useState<Destination>('Home')
  const [serverOn, setServerOn] = useState(true)
  const [tunnelOn, setTunnelOn] = useState(true)
  const [selected, setSelected] = useState<string | null>(null)
  return <div className="prototype-window concept-native">
    <Titlebar variant="a" />
    <div className="prototype-body"><Sidebar variant="a" destination={destination} onDestination={setDestination} />
      <main className="native-main">
        <div className="native-toolbar"><span>{destination}</span><button aria-label="More actions"><MoreHorizontal size={19} /></button></div>
        <div className="native-content">
          <header className="native-heading"><div><h1>Home</h1><p>Local projects and connections.</p></div><button className="native-icon-button" title="Help" aria-label="Help"><CircleHelp size={18} /></button></header>
          <div className="native-group connection-group" aria-label="Connections">
            <div className="native-connection-row"><span className="native-setting-icon"><Link2 size={20} /></span><span className="native-row-copy"><strong>MCP server</strong><small>{serverOn ? 'Running on this computer' : 'Stopped'}</small></span><span className={`native-connection-state ${serverOn ? 'online' : ''}`}>{serverOn ? 'Connected' : 'Off'}</span><button className={`native-switch ${serverOn ? 'on' : ''}`} role="switch" aria-label="MCP server" aria-checked={serverOn} onClick={() => setServerOn(!serverOn)}><span /></button></div>
            <div className="native-connection-row"><span className="native-setting-icon tunnel"><ShieldCheck size={19} /></span><span className="native-row-copy"><strong>Secure tunnel</strong><small>{tunnelOn ? 'Available to approved clients' : 'Disconnected'}</small></span><span className={`native-connection-state ${tunnelOn ? 'online' : ''}`}>{tunnelOn ? 'Connected' : 'Off'}</span><button className={`native-switch ${tunnelOn ? 'on' : ''}`} role="switch" aria-label="Secure tunnel" aria-checked={tunnelOn} onClick={() => setTunnelOn(!tunnelOn)}><span /></button></div>
          </div>
          <div className="native-section-header"><h2>Projects</h2><button aria-label="Add project"><FolderPlus size={17} /></button></div>
          <div className="native-group native-projects">
            {projects.map(project => <button className={`native-project ${selected === project.name ? 'chosen' : ''}`} key={project.name} onClick={() => setSelected(project.name)}><span className={`native-folder ${project.tone}`}><Folder size={21} fill="currentColor" strokeWidth={1.1} /></span><span className="native-row-copy"><strong>{project.name}</strong><small>{project.path}</small></span><span className="native-project-time">{project.detail}</span><ChevronRight size={16} /></button>)}
          </div>
          <div className="native-activity"><span className="native-activity-glyph"><Check size={15} /></span><span><strong>Last activity</strong> · Task completed in MCP Code</span><time>14:32</time><ChevronRight size={15} /></div>
        </div>
      </main>
    </div>
  </div>
}

export function LiquidHome() {
  const [destination, setDestination] = useState<Destination>('Home')
  const [connectionOpen, setConnectionOpen] = useState(false)
  const [serverOn, setServerOn] = useState(true)
  const [selected, setSelected] = useState<string | null>(null)
  const reducedMotion = useReducedMotion()
  const spring = reducedMotion ? { duration: 0 } : { type: 'spring' as const, stiffness: 370, damping: 34 }
  return <div className="prototype-window concept-liquid">
    <Titlebar variant="b" />
    <div className="prototype-body"><Sidebar variant="b" destination={destination} onDestination={setDestination} />
      <main className="liquid-main">
        <div className="liquid-toolbar"><div className="liquid-crumb">Workspace <ChevronRight size={13} /> <strong>{destination}</strong></div><div className="liquid-toolbar-actions"><button aria-label="Search"><Search size={17} /></button><button aria-label="Options"><SlidersHorizontal size={17} /></button></div></div>
        <div className="liquid-content">
          <header className="liquid-heading"><div><h1>Home</h1><p>Three projects, one recent task.</p></div><div className="liquid-connection-anchor">
            <motion.button layoutId="connection-island" transition={spring} className="liquid-connection-pill" onClick={() => setConnectionOpen(!connectionOpen)} aria-expanded={connectionOpen}><span className={`liquid-live-dot ${serverOn ? '' : 'off'}`} /><span>{serverOn ? 'MCP connected' : 'MCP stopped'}</span><ChevronDown size={15} /></motion.button>
            <AnimatePresence>{connectionOpen && <motion.div className="liquid-connection-popover" initial={{ opacity: 0, scale: .92, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .94, y: -8 }} transition={spring}><div className="liquid-popover-top"><span>Connection</span><button aria-label="Close connection controls" onClick={() => setConnectionOpen(false)}><X size={15} /></button></div><strong>Local MCP server</strong><small>127.0.0.1:8765 · Bearer protected</small><button className="liquid-popover-action" onClick={() => setServerOn(!serverOn)}>{serverOn ? <Square size={12} fill="currentColor" /> : <Link2 size={14} />}{serverOn ? 'Stop server' : 'Start server'}</button></motion.div>}</AnimatePresence>
          </div></header>
          <div className="liquid-columns"><div className="liquid-primary">
            <div className="liquid-list-heading"><h2>Projects</h2><button><FolderPlus size={17} /> Add project</button></div>
            <div className="liquid-project-list">{projects.map((project, index) => <motion.button layout key={project.name} className={`liquid-project ${selected === project.name ? 'chosen' : ''}`} onClick={() => setSelected(selected === project.name ? null : project.name)} transition={spring}><span className={`liquid-project-symbol symbol-${index}`}><Folder size={21} strokeWidth={1.6} /></span><span className="liquid-project-copy"><strong>{project.name}</strong><small>{project.path}</small></span><span className="liquid-project-meta">{project.detail}</span><ChevronRight size={16} /></motion.button>)}</div>
            <AnimatePresence>{selected && <motion.div className="liquid-project-detail" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring}><strong>{selected}</strong><span>Open project to browse files and review changes.</span><button>Open project <ArrowRight size={14} /></button></motion.div>}</AnimatePresence>
            <div className="liquid-activity-line"><span className="liquid-timeline-dot" /><span><strong>Task completed</strong><small>Tests passed in MCP Code</small></span><time>14:32</time></div>
          </div><aside className="liquid-rail">
            <div className="liquid-bot-wrap"><BotAvatar type="square" state="default" size={83} color="#9aafc6" brightness={1.2} saturation={0.7} shading="plastic" paused={reducedMotion ?? false} /></div>
            <h2>Workspace ready</h2><p>The server is running locally. Changes still require your approval.</p>
            <div className="liquid-rail-divider" />
            <button className="liquid-review-row"><span className="liquid-review-icon"><ShieldCheck size={17} /></span><span><strong>Change approvals</strong><small>1 awaiting review</small></span><ArrowRight size={16} /></button>
            <div className="liquid-rail-bottom"><Command size={14} /> Open commands <kbd>⌘ K</kbd></div>
          </aside></div>
        </div>
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(concept === 'a' ? <NativeHome /> : <LiquidHome />)
