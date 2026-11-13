import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Clock3, FolderPlus, GitBranch, RotateCcw, TerminalSquare } from 'lucide-react'
import type { Event, Project } from './api'
import { motionEase, motionTiming } from './motion'

const eventTypes: Record<string, { title: string; status: string; icon: typeof Check }> = {
  project_added: { title: 'Project added', status: 'Recorded', icon: FolderPlus },
  change_pending: { title: 'Change proposed', status: 'Proposed', icon: GitBranch },
  change_approved: { title: 'Change approved', status: 'Approved', icon: Check },
  change_rolled_back: { title: 'Change rolled back', status: 'Rolled back', icon: RotateCcw },
  task_pending: { title: 'Task requested', status: 'Requested', icon: TerminalSquare },
  task_finished: { title: 'Task finished', status: 'Finished', icon: TerminalSquare },
}

function eventStatus(event: Event, fallback: string) {
  if (event.kind !== 'task_finished') return fallback
  const reported = event.detail.match(/^\d+: (passed|failed|cancelled|timeout)$/)?.[1]
  return reported ? reported[0].toUpperCase() + reported.slice(1) : fallback
}

function dateText(value: string) {
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function ActivityTimeline({ events, projects, reducedMotion }: { events: Event[]; projects: Project[]; reducedMotion: boolean }) {
  const [expanded, setExpanded] = useState<number | null>(null)
  const detailTransition = reducedMotion ? { duration: 0 } : {
    height: { duration: motionTiming.reveal, ease: motionEase },
    opacity: { duration: motionTiming.standard },
  }
  if (!events.length) return <div className="timeline-empty"><Clock3 size={22} /><strong>No activity yet</strong><p>Project, change and task events will appear here.</p></div>
  return <div className="activity-timeline">{events.map(event => {
    const info = eventTypes[event.kind] ?? { title: event.kind.replaceAll('_', ' '), status: 'Recorded', icon: Clock3 }
    const Icon = info.icon
    const status = eventStatus(event, info.status)
    const project = projects.find(item => item.id === event.project_id)?.name ?? 'Workspace'
    const isExpanded = expanded === event.id
    return <section className="timeline-entry" key={event.id}>
      <span className="timeline-track" aria-hidden="true"><span className="timeline-glyph"><Icon size={16} /></span></span>
      <button type="button" className="timeline-summary" aria-expanded={isExpanded} aria-controls={`event-${event.id}`} onClick={() => setExpanded(isExpanded ? null : event.id)}>
        <span className="timeline-main"><strong>{info.title}</strong><small>{project} · {event.detail}</small></span>
        <span className={`timeline-status status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
        <time dateTime={`${event.created_at.replace(' ', 'T')}Z`}>{dateText(event.created_at)}</time>
        <ChevronDown className={isExpanded ? 'rotated' : ''} size={16} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>{isExpanded && <motion.div id={`event-${event.id}`} className="timeline-details" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={detailTransition}>
        <div className="timeline-details-inner"><dl><div><dt>Project</dt><dd>{project}</dd></div><div><dt>Status</dt><dd>{status}</dd></div><div><dt>Recorded</dt><dd>{dateText(event.created_at)}</dd></div><div><dt>Event</dt><dd>{event.kind}</dd></div></dl><p>{event.detail}</p></div>
      </motion.div>}</AnimatePresence>
    </section>
  })}</div>
}
