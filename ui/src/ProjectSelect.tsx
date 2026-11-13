import { useState } from 'react'
import type { FocusEvent } from 'react'
import * as Select from '@radix-ui/react-select'
import { motion, useReducedMotion } from 'motion/react'
import { Check, ChevronDown, Folder } from 'lucide-react'
import type { Project } from './api'
import { modeSpring, noMotion } from './motion'

export function ProjectSelect({ projects, projectId, onSelect, reducedMotion = false }: { projects: Project[]; projectId: number | null; onSelect: (id: number) => void; reducedMotion?: boolean }) {
  const [highlight, setHighlight] = useState<{ top: number; height: number } | null>(null)
  const systemReduced = useReducedMotion()

  function updateHighlight(event: FocusEvent<HTMLDivElement>) {
    const item = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[role="option"]') : null
    if (item) setHighlight({ top: item.offsetTop, height: item.offsetHeight })
  }

  return <Select.Root value={projectId === null ? '' : String(projectId)} onValueChange={value => onSelect(Number(value))} disabled={!projects.length}>
    <Select.Trigger className="project-select-trigger" aria-label="Selected project">
      <Folder size={15} aria-hidden="true" /><Select.Value placeholder="Choose project" /><Select.Icon><ChevronDown size={15} aria-hidden="true" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal><Select.Content className="project-select-content" position="popper" side="bottom" align="end" sideOffset={6} collisionPadding={12} onCloseAutoFocus={() => setHighlight(null)}>
      <Select.Viewport className="project-select-viewport" onFocusCapture={updateHighlight}>
        {highlight && <motion.span className="project-select-highlight" aria-hidden="true" initial={false} animate={{ y: highlight.top, height: highlight.height }} transition={reducedMotion || systemReduced ? noMotion : modeSpring} />}
        {projects.map(project => <Select.Item key={project.id} value={String(project.id)} className="project-select-item" onPointerMove={event => setHighlight({ top: event.currentTarget.offsetTop, height: event.currentTarget.offsetHeight })}>
          <Select.ItemText>{project.name}</Select.ItemText><Select.ItemIndicator><Check size={15} aria-hidden="true" /></Select.ItemIndicator>
        </Select.Item>)}
      </Select.Viewport>
    </Select.Content></Select.Portal>
  </Select.Root>
}
