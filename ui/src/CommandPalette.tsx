import { useEffect, useState } from 'react'
import { Command } from 'cmdk'
import { motion } from 'motion/react'
import { ArrowRight, Command as CommandIcon, Search } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { spring } from './motion'

export interface PaletteAction {
  id: string
  label: string
  detail?: string
  group: 'Navigate' | 'Projects' | 'Actions'
  icon: LucideIcon
  keys?: string[]
  keywords?: string[]
  run: () => void
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: PaletteAction[]
}

export function CommandPalette({ open, onOpenChange, actions }: Props) {
  const [selected, setSelected] = useState(actions[0]?.id ?? '')
  const [renderedOpen, setRenderedOpen] = useState(open)

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => setRenderedOpen(true))
      return () => window.cancelAnimationFrame(frame)
    }
    const timer = window.setTimeout(() => setRenderedOpen(false), 180)
    return () => window.clearTimeout(timer)
  }, [open])

  return <Command.Dialog
    open={renderedOpen}
    onOpenChange={onOpenChange}
    label="MCP Code commands"
    value={selected}
    onValueChange={setSelected}
    loop
    overlayClassName={`palette-overlay ${open ? '' : 'closing'}`}
    contentClassName="palette-dialog"
  >
    <motion.div className="palette-surface" initial={{ opacity: 0, scale: 0.96, y: -10 }} animate={open ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.985, y: -6 }} transition={open ? spring : { duration: 0.16, ease: 'easeInOut' }}>
      <div className="palette-input-row"><Search size={19} strokeWidth={1.8} /><Command.Input autoFocus placeholder="Search commands, projects, and settings…" aria-label="Search commands" /><kbd>ESC</kbd></div>
      <Command.List className="palette-list">
        <Command.Empty className="palette-empty">No matching commands</Command.Empty>
        {(['Navigate', 'Projects', 'Actions'] as const).map(group => <Command.Group key={group} heading={group} className="palette-group">
          {actions.filter(action => action.group === group).map(action => {
            const Icon = action.icon
            return <Command.Item
              key={action.id}
              value={action.id}
              keywords={[action.label, action.detail ?? '', ...(action.keywords ?? [])]}
              onSelect={() => { onOpenChange(false); action.run() }}
              className="palette-item"
            >
              {selected === action.id && <motion.span layoutId="palette-selection" className="palette-selection" transition={spring} />}
              <Icon size={17} strokeWidth={1.8} />
              <span className="palette-item-copy"><strong>{action.label}</strong>{action.detail && <small>{action.detail}</small>}</span>
              {action.keys?.length ? <span className="palette-keys">{action.keys.map(key => <kbd key={key}>{key}</kbd>)}</span> : <ArrowRight size={14} className="palette-item-arrow" />}
            </Command.Item>
          })}
        </Command.Group>)}
      </Command.List>
      <div className="palette-footer"><span><CommandIcon size={13} /> MCP Code</span><span><kbd>↑</kbd><kbd>↓</kbd> navigate <kbd>↵</kbd> select</span></div>
    </motion.div>
  </Command.Dialog>
}
