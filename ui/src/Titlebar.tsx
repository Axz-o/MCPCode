import { useCallback, useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'

interface Props {
  onError: (message: string) => void
}

const appWindow = getCurrentWindow()
const nativeMacTitlebar = /Mac/.test(navigator.platform)

export function Titlebar({ onError }: Props) {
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

  function drag(event: MouseEvent<HTMLDivElement>) {
    if (event.buttons !== 1) return
    if (event.detail === 2) void appWindow.toggleMaximize().then(update).catch(error => onError(String(error)))
    else void appWindow.startDragging().catch(error => onError(String(error)))
  }

  function run(operation: Promise<void>) {
    void operation.catch(error => onError(String(error)))
  }

  if (nativeMacTitlebar) return null

  return <header className="window-titlebar" aria-label="MCP Code window">
    <div className="window-drag-region" onMouseDown={drag}>
      <img src="/app-icon.png" alt="" draggable={false} />
      <strong>MCP Code</strong>
      <span className="window-titlebar-separator" />
      <span className="window-titlebar-context">Workspace</span>
    </div>
    <div className="window-controls" aria-label="Window controls">
      <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => run(appWindow.minimize())}><Minus size={15} strokeWidth={1.8} /></button>
      <button type="button" aria-label={maximized ? 'Restore window' : 'Maximize window'} title={maximized ? 'Restore' : 'Maximize'} onClick={() => void appWindow.toggleMaximize().then(update).catch(error => onError(String(error)))}>{maximized ? <Copy size={13} strokeWidth={1.7} /> : <Square size={12} strokeWidth={1.8} />}</button>
      <button type="button" className="window-close" aria-label="Close window" title="Close" onClick={() => run(appWindow.close())}><X size={16} strokeWidth={1.8} /></button>
    </div>
  </header>
}
