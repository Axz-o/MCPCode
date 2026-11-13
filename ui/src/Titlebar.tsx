import { useCallback, useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Folder, Minus, PanelLeftClose, PanelLeftOpen, Square, X } from 'lucide-react'

interface Props {
  projectName: string
  collapsed: boolean
  onToggleSidebar: () => void
  onError: (message: string) => void
}

const appWindow = getCurrentWindow()
const nativeMacTitlebar = /Mac/.test(navigator.platform)

export function Titlebar({ projectName, collapsed, onToggleSidebar, onError }: Props) {
  const [maximized, setMaximized] = useState(false)
  const update = useCallback(() => void appWindow.isMaximized()
    .then(setMaximized)
    .catch(error => onError(String(error))), [onError])

  useEffect(() => {
    if (nativeMacTitlebar) return
    update()
    let active = true
    let unlisten: (() => void) | undefined
    void appWindow.onResized(update).then(stop => { if (active) unlisten = stop; else stop() })
      .catch(error => onError(String(error)))
    return () => { active = false; unlisten?.() }
  }, [onError, update])

  function drag(event: MouseEvent<HTMLButtonElement>) {
    if (event.buttons !== 1) return
    if (event.detail === 2) void appWindow.toggleMaximize().then(update).catch(error => onError(String(error)))
    else void appWindow.startDragging().catch(error => onError(String(error)))
  }

  function run(operation: Promise<void>) {
    void operation.catch(error => onError(String(error)))
  }

  if (nativeMacTitlebar) return null

  return <header className="window-titlebar">
    <div className="titlebar-app-icon"><img src="/app-icon.png" alt="" /></div>
    <button type="button" className="titlebar-sidebar-toggle" aria-label={collapsed ? 'Expand workspace sidebar' : 'Collapse workspace sidebar'} aria-expanded={!collapsed} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggleSidebar}>{collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</button>
    <button type="button" className="window-drag-region" aria-label="Drag window; double click to maximize" onMouseDown={drag} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void appWindow.toggleMaximize().then(update).catch(error => onError(String(error))) } }}>
      <span className="titlebar-tab"><Folder size={13} aria-hidden="true" /><strong>MCP Code</strong><span>{projectName}</span></span>
    </button>
    <section className="window-controls" aria-label="Window controls">
      <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => run(appWindow.minimize())}><Minus size={15} strokeWidth={1.8} /></button>
      <button type="button" aria-label={maximized ? 'Restore window' : 'Maximize window'} title={maximized ? 'Restore' : 'Maximize'} onClick={() => void appWindow.toggleMaximize().then(update).catch(error => onError(String(error)))}>{maximized ? <Copy size={13} strokeWidth={1.7} /> : <Square size={12} strokeWidth={1.8} />}</button>
      <button type="button" className="window-close" aria-label="Close window" title="Close" onClick={() => run(appWindow.close())}><X size={16} strokeWidth={1.8} /></button>
    </section>
  </header>
}
