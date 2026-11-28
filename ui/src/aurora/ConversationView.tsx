import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Copy, File, FileCode2, FileDiff, FileJson, FileText, Folder, KeyRound, Link2, RotateCcw, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Liquid } from 'liquid-gooey'
import { ThinkingOrb } from 'thinking-orbs'
import { MicoAvatar } from '../MicoAvatar'
import { DiffTable, parseUnifiedDiff } from './DiffReview'
import type {
  AuroraChange, AuroraMessage, AuroraProject, ChatStatus, MicoBridgeStatus, MicoCommand, UndoActionState
} from './data'

function formatTime(value: string) {
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function commandStatusLabel(status: MicoCommand['status']): { label: string; tone: 'neutral' | 'ok' | 'warn' | 'err' } {
  switch (status) {
    case 'queued':
      return { label: 'Queued', tone: 'neutral' }
    case 'dispatched':
    case 'waiting':
      return { label: 'Waiting for ChatGPT…', tone: 'neutral' }
    case 'awaiting_confirmation':
      return { label: 'Confirmation required', tone: 'warn' }
    case 'completed':
      return { label: 'Completed', tone: 'ok' }
    case 'failed':
      return { label: 'Delivery failed', tone: 'err' }
  }
}

function isSafeExternalHref(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:'
  } catch {
    return false
  }
}

function renderInlineMarkdownSegments(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const tokenRe =
    /(\[([^\]]+)\]\(([^)\s]+)\)|\*\*\*([^*\n]+?)\*\*\*|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|~~([^~\n]+?)~~|\*([^*\s](?:[^*\n]*?[^*\s])?)\*|(?:^|(?<=[\s([{"']))_([^_\s](?:[^_\n]*?[^_\s])?)_(?=$|[\s.,!?:;)\]}"']))/g
  let lastIdx = 0
  let match: RegExpExecArray | null
  let tokenIdx = 0
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index))
    }
    const key = `${keyPrefix}-t${tokenIdx++}`
    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2]
      const href = match[3]
      if (isSafeExternalHref(href)) {
        nodes.push(
          <a key={key} className="aurora-md-link" href={href} target="_blank" rel="noreferrer">
            {label}
          </a>
        )
      } else {
        nodes.push(match[0])
      }
    } else if (match[4] !== undefined) {
      nodes.push(<strong key={key}><em>{match[4]}</em></strong>)
    } else if (match[5] !== undefined) {
      nodes.push(<strong key={key}>{match[5]}</strong>)
    } else if (match[6] !== undefined) {
      nodes.push(<strong key={key}>{match[6]}</strong>)
    } else if (match[7] !== undefined) {
      nodes.push(<del key={key}>{match[7]}</del>)
    } else if (match[8] !== undefined) {
      nodes.push(<em key={key}>{match[8]}</em>)
    } else if (match[9] !== undefined) {
      nodes.push(<em key={key}>{match[9]}</em>)
    }
    lastIdx = match.index + match[0].length
  }
  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx))
  }
  return nodes
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(`[^`\n]+`)/g)
  const out: ReactNode[] = []
  parts.forEach((part, idx) => {
    if (!part) return
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      out.push(
        <code key={`${keyPrefix}-c${idx}`} className="aurora-md-code">
          {part.slice(1, -1)}
        </code>
      )
      return
    }
    out.push(...renderInlineMarkdownSegments(part, `${keyPrefix}-s${idx}`))
  })
  return out
}

function renderMarkdownBlocks(chunk: string, keyPrefix: string): ReactNode[] {
  const lines = chunk.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let blockIdx = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = renderInlineMarkdown(headingMatch[2], `${keyPrefix}-h${blockIdx}`)
      const key = `${keyPrefix}-b${blockIdx++}`
      if (level === 1) blocks.push(<h1 key={key} className="aurora-md-h" data-level="1">{content}</h1>)
      else if (level === 2) blocks.push(<h2 key={key} className="aurora-md-h" data-level="2">{content}</h2>)
      else if (level === 3) blocks.push(<h3 key={key} className="aurora-md-h" data-level="3">{content}</h3>)
      else blocks.push(<h4 key={key} className="aurora-md-h" data-level="4">{content}</h4>)
      i++
      continue
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={`${keyPrefix}-b${blockIdx++}`} className="aurora-md-hr" />)
      i++
      continue
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''))
        i++
      }
      const key = `${keyPrefix}-b${blockIdx++}`
      blocks.push(
        <blockquote key={key} className="aurora-md-quote">
          {quoteLines.map((qLine, qi) => (
            <span key={qi}>
              {qi > 0 && <br />}
              {renderInlineMarkdown(qLine, `${key}-q${qi}`)}
            </span>
          ))}
        </blockquote>
      )
      continue
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''))
        i++
      }
      const key = `${keyPrefix}-b${blockIdx++}`
      blocks.push(
        <ul key={key} className="aurora-md-list">
          {items.map((item, li) => (
            <li key={li}>{renderInlineMarkdown(item, `${key}-li${li}`)}</li>
          ))}
        </ul>
      )
      continue
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
        i++
      }
      const key = `${keyPrefix}-b${blockIdx++}`
      blocks.push(
        <ol key={key} className="aurora-md-list aurora-md-ol">
          {items.map((item, li) => (
            <li key={li}>{renderInlineMarkdown(item, `${key}-oli${li}`)}</li>
          ))}
        </ol>
      )
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i])
      i++
    }
    const key = `${keyPrefix}-b${blockIdx++}`
    blocks.push(
      <p key={key} className="aurora-message-paragraph">
        {paraLines.map((pLine, pi) => (
          <span key={pi}>
            {pi > 0 && <br />}
            {renderInlineMarkdown(pLine, `${key}-p${pi}`)}
          </span>
        ))}
      </p>
    )
  }

  return blocks
}

function renderRichMessageText(text: string): ReactNode[] {
  const parts = text.split(/(```[\s\S]*?(?:```|$))/g)
  return parts.flatMap<ReactNode>((part, idx) => {
    if (part.startsWith('```')) {
      const closed = part.endsWith('```') && part.length >= 6
      const body = closed ? part.slice(3, -3) : part.slice(3)
      const langMatch = body.match(/^([a-zA-Z0-9_+-]+)\r?\n([\s\S]*)$/)
      const lang = langMatch ? langMatch[1] : null
      const code = (langMatch ? langMatch[2] : body.replace(/^\r?\n/, '')).replace(/\n$/, '')
      return [
        <div key={`code-${idx}`} className="aurora-code-wrap">
          {lang && <div className="aurora-code-lang">{lang}</div>}
          <pre className="aurora-code-block">
            <code>{code}</code>
          </pre>
        </div>,
      ]
    }
    if (!part) return []
    return renderMarkdownBlocks(part, `md-${idx}`)
  })
}

function AssistantBubble({
  text,
  animateReveal,
  reduced,
  theme,
}: {
  text: string
  animateReveal: boolean
  reduced: boolean
  theme: 'dark' | 'light'
}) {
  const shouldAnimate = animateReveal && !reduced && text.length > 0
  const [visibleCount, setVisibleCount] = useState(() => (shouldAnimate ? Math.min(6, text.length) : text.length))

  useEffect(() => {
    if (!shouldAnimate) {
      setVisibleCount(text.length)
      return
    }
    if (visibleCount >= text.length) return
    const step = Math.max(2, Math.ceil(text.length / 65))
    const timer = window.setInterval(() => {
      setVisibleCount(prev => {
        const next = Math.min(text.length, prev + step)
        if (next >= text.length) window.clearInterval(timer)
        return next
      })
    }, 18)
    return () => window.clearInterval(timer)
  }, [shouldAnimate, text, visibleCount])

  const shownText = visibleCount >= text.length ? text : text.slice(0, visibleCount)
  const bubbleFill = theme === 'dark' ? 'rgba(255, 255, 255, 0.055)' : 'rgba(15, 23, 42, 0.045)'

  return (
    <Liquid fill={bubbleFill} blur={5} contrast={16} className="aurora-liquid-wrap">
      <Liquid.Item
        effect="morph"
        morph={reduced || !animateReveal ? { shape: false } : { shape: true, speed: 1.4, bounce: 0.25, contentBlur: 0 }}
        observe={animateReveal && !reduced}
        radius={16}
        className="aurora-liquid-bubble"
      >
        <div
          className="aurora-assistant-bubble"
          onClick={() => {
            if (visibleCount < text.length) setVisibleCount(text.length)
          }}
        >
          {renderRichMessageText(shownText)}
        </div>
      </Liquid.Item>
    </Liquid>
  )
}

function isBridgeWaitTimedOut(command: MicoCommand | null, nowMs: number): boolean {
  if (!command) return false
  if (command.status !== 'waiting' && command.status !== 'dispatched') return false
  const ts = Date.parse(`${(command.updated_at || command.created_at).replace(' ', 'T')}Z`)
  return Number.isFinite(ts) && nowMs - ts >= 45_000
}

function fileIconFor(path: string) {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (['ts', 'tsx', 'js', 'jsx', 'py', 'rs', 'css', 'html', 'sh'].includes(ext)) return FileCode2
  if (['json', 'yaml', 'yml', 'toml'].includes(ext)) return FileJson
  if (['md', 'txt'].includes(ext)) return FileText
  return File
}

function splitPathParts(fullPath: string): { name: string; dir: string } {
  const norm = fullPath.replace(/\\/g, '/')
  const idx = norm.lastIndexOf('/')
  if (idx < 0) return { name: norm, dir: '' }
  return { name: norm.slice(idx + 1), dir: norm.slice(0, idx) }
}

function AppliedChangesCard({
  changes,
  undoStates,
  onRollbackChange,
  reduced,
}: {
  changes: AuroraChange[]
  undoStates: Record<number, UndoActionState>
  onRollbackChange: (changeId: number) => void
  reduced: boolean
}) {
  const [expanded, setExpanded] = useState(true)
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  if (changes.length === 0) return null

  const rows = [...changes].reverse()
  const totalAdded = rows.reduce((sum, ch) => sum + ch.addedLines, 0)
  const totalRemoved = rows.reduce((sum, ch) => sum + ch.removedLines, 0)
  const activeCount = rows.filter(ch => ch.status === 'approved').length

  return (
    <div className="aurora-applied-card">
      <button
        type="button"
        className="aurora-applied-head"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
      >
        <strong className="aurora-applied-title">
          {rows.length} {rows.length === 1 ? 'applied change' : 'applied changes'}
          {activeCount < rows.length ? ` (${rows.length - activeCount} undone)` : ''}
        </strong>
        <span className="aurora-applied-stats">
          <span className="is-add">+{totalAdded}</span>
          <span className="is-del">&minus;{totalRemoved}</span>
        </span>
        <ChevronDown
          size={14}
          className="aurora-applied-chevron"
          data-open={expanded ? 'true' : 'false'}
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            className="aurora-applied-list"
            initial={reduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduced ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {rows.map(change => {
              const Icon = fileIconFor(change.path)
              const { name, dir } = splitPathParts(change.path)
              const undoState = undoStates[change.id]
              const isBusy = undoState?.status === 'busy'
              const isUndone = change.status === 'rolled_back'
              const isConfirming = confirmingId === change.id && change.status === 'approved' && !isBusy

              return (
                <div key={change.id} className="aurora-applied-item">
                  <div className="aurora-applied-row" data-undone={isUndone ? 'true' : 'false'}>
                    <Icon size={14} className="aurora-applied-icon" />
                    <span className="aurora-applied-file">{name}</span>
                    {dir && <span className="aurora-applied-dir">{dir}</span>}
                    <span className="aurora-applied-stats aurora-applied-row-stats">
                      <span className="is-add">+{change.addedLines}</span>
                      <span className="is-del">&minus;{change.removedLines}</span>
                    </span>
                    <div className="aurora-applied-actions">
                      {isUndone ? (
                        <span className="aurora-applied-undone">Undone</span>
                      ) : change.status === 'approved' ? (
                        isBusy ? (
                          <button
                            type="button"
                            className="aurora-applied-undo-btn"
                            disabled
                            aria-busy="true"
                          >
                            Undoing…
                          </button>
                        ) : isConfirming ? (
                          <div className="aurora-applied-confirm" role="group" aria-label={`Confirm undo for ${name}`}>
                            <button
                              type="button"
                              className="aurora-applied-confirm-btn"
                              onClick={() => {
                                setConfirmingId(null)
                                onRollbackChange(change.id)
                              }}
                            >
                              Confirm undo
                            </button>
                            <button
                              type="button"
                              className="aurora-applied-cancel-btn"
                              onClick={() => setConfirmingId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="aurora-applied-undo-btn"
                            aria-label={`Undo change ${change.id} on ${name}`}
                            onClick={() => setConfirmingId(change.id)}
                          >
                            <RotateCcw size={12} />
                            <span>Undo</span>
                          </button>
                        )
                      ) : null}
                    </div>
                  </div>
                  {!isUndone && (undoState?.status === 'conflict' || undoState?.status === 'error') && undoState.message && (
                    <div className="aurora-applied-feedback" data-tone={undoState.status} role="alert">
                      {undoState.message}
                    </div>
                  )}
                </div>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function changeKindMeta(kind: string): { label: string; tone: 'new' | 'edited' | 'deleted' } {
  const normalized = kind.toLowerCase()
  if (normalized === 'create' || normalized === 'new' || normalized === 'mkdir') {
    return { label: 'New', tone: 'new' }
  }
  if (normalized === 'delete' || normalized === 'remove') {
    return { label: 'Deleted', tone: 'deleted' }
  }
  return { label: 'Edited', tone: 'edited' }
}

function splitFilePath(path: string): { dir: string; name: string } {
  const normalized = path.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  if (idx === -1) return { dir: '', name: normalized }
  return { dir: normalized.slice(0, idx + 1), name: normalized.slice(idx + 1) }
}

function ReviewChangesCard({
  changes,
  diffs,
  actionBusy,
  docked = false,
  onLoadDiff,
  onApproveChange,
  onRejectChange,
  onApproveAllChanges,
  onRejectAllChanges,
}: {
  changes: AuroraChange[]
  diffs: Record<number, string>
  actionBusy: boolean
  docked?: boolean
  onLoadDiff: (changeId: number) => void
  onApproveChange: (changeId: number) => void
  onRejectChange: (changeId: number) => void
  onApproveAllChanges?: (changeIds: number[]) => void
  onRejectAllChanges?: (changeIds: number[]) => void
}) {
  const [dockCollapsed, setDockCollapsed] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>(() =>
    !docked && changes[0] ? { [changes[0].id]: true } : {}
  )

  useEffect(() => {
    for (const change of changes) {
      if (expandedIds[change.id] && diffs[change.id] === undefined) {
        onLoadDiff(change.id)
      }
    }
  }, [changes, diffs, expandedIds, onLoadDiff])

  function toggleRow(changeId: number) {
    const nextOpen = !expandedIds[changeId]
    setExpandedIds(current => ({ ...current, [changeId]: nextOpen }))
    if (nextOpen && diffs[changeId] === undefined) {
      onLoadDiff(changeId)
    }
  }

  let totalAdditions = 0
  let totalDeletions = 0
  const statsById = new Map<number, { additions: number; deletions: number }>()
  for (const change of changes) {
    const raw = diffs[change.id]
    if (raw !== undefined) {
      const parsed = parseUnifiedDiff(raw)
      totalAdditions += parsed.additions
      totalDeletions += parsed.deletions
      statsById.set(change.id, { additions: parsed.additions, deletions: parsed.deletions })
    }
  }

  const allIds = changes.map(change => change.id)

  return (
    <section
      className="aurora-review-card"
      data-docked={docked ? 'true' : 'false'}
      data-collapsed={docked && dockCollapsed ? 'true' : 'false'}
      aria-label="Review changes"
    >
      <header className="aurora-review-head">
        <div className="aurora-review-head-left">
          <span className="aurora-review-head-icon" aria-hidden="true">
            <FileDiff size={14} />
          </span>
          <div className="aurora-review-head-copy">
            <strong>Review changes</strong>
            <small>{changes.length} {changes.length === 1 ? 'file pending' : 'files pending'}</small>
          </div>
        </div>
        <div className="aurora-review-head-right">
          {(totalAdditions > 0 || totalDeletions > 0) && (
            <span className="aurora-review-totals">
              {totalAdditions > 0 && <span className="aurora-diff-stat-add">+{totalAdditions}</span>}
              {totalDeletions > 0 && <span className="aurora-diff-stat-del">-{totalDeletions}</span>}
            </span>
          )}
          <span className="aurora-review-counter">{changes.length} to review</span>
          {docked && (
            <button
              type="button"
              className="aurora-review-dock-toggle"
              aria-expanded={!dockCollapsed}
              aria-label={dockCollapsed ? 'Expand pending changes' : 'Collapse pending changes'}
              title={dockCollapsed ? 'Expand pending changes' : 'Collapse pending changes'}
              onClick={() => setDockCollapsed(open => !open)}
            >
              {dockCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
      </header>

      {(!docked || !dockCollapsed) && (
        <>
          <div className="aurora-review-list">
            {changes.map(change => {
              const isOpen = Boolean(expandedIds[change.id])
              const kind = changeKindMeta(change.kind)
              const { dir, name } = splitFilePath(change.path)
              const stats = statsById.get(change.id)
              const diffRaw = diffs[change.id]

              return (
                <div key={change.id} className="aurora-review-item" data-open={isOpen ? 'true' : 'false'}>
                  <div className="aurora-review-row-head-wrap">
                    <button
                      type="button"
                      className="aurora-review-row-head"
                      aria-expanded={isOpen}
                      onClick={() => toggleRow(change.id)}
                    >
                      <span className="aurora-review-kind" data-tone={kind.tone}>{kind.label}</span>
                      <span
                        className="aurora-review-path"
                        title={dir || name.length > 28 ? change.path : undefined}
                      >
                        {dir && <span className="aurora-review-path-dir">{dir}</span>}
                        <strong>{name}</strong>
                      </span>
                      <span className="aurora-review-row-meta">
                        {stats && (stats.additions > 0 || stats.deletions > 0) && (
                          <span className="aurora-review-totals">
                            {stats.additions > 0 && <span className="aurora-diff-stat-add">+{stats.additions}</span>}
                            {stats.deletions > 0 && <span className="aurora-diff-stat-del">-{stats.deletions}</span>}
                          </span>
                        )}
                        <span className="aurora-review-chevron" aria-hidden="true">
                          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </span>
                      </span>
                    </button>
                    <div className="aurora-review-row-quick">
                      <button
                        type="button"
                        className="aurora-review-quick-btn"
                        data-tone="reject"
                        disabled={actionBusy}
                        aria-label={`Reject ${name}`}
                        title={`Reject ${name}`}
                        onClick={() => onRejectChange(change.id)}
                      >
                        <X size={13} />
                      </button>
                      <button
                        type="button"
                        className="aurora-review-quick-btn"
                        data-tone="accept"
                        disabled={actionBusy}
                        aria-label={`Accept ${name}`}
                        title={`Accept ${name}`}
                        onClick={() => onApproveChange(change.id)}
                      >
                        <Check size={13} />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="aurora-review-row-body">
                      <div className="aurora-review-row-toolbar">
                        <span className="aurora-review-row-kind-note">{change.kind}</span>
                        <div className="aurora-review-row-actions">
                          <button
                            type="button"
                            className="aurora-btn-ghost"
                            disabled={actionBusy}
                            onClick={() => onRejectChange(change.id)}
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            className="aurora-btn-secondary"
                            disabled={actionBusy}
                            onClick={() => onApproveChange(change.id)}
                          >
                            Accept
                          </button>
                        </div>
                      </div>
                      {diffRaw !== undefined ? (
                        <DiffTable diffText={diffRaw} />
                      ) : (
                        <div className="aurora-review-loading">Loading diff…</div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <footer className="aurora-review-foot">
            <button
              type="button"
              className="aurora-btn-ghost"
              disabled={actionBusy}
              onClick={() => (onRejectAllChanges ? onRejectAllChanges(allIds) : changes.forEach(c => onRejectChange(c.id)))}
            >
              {changes.length > 1 ? 'Reject all' : 'Reject'}
            </button>
            <button
              type="button"
              className="aurora-btn-primary aurora-review-accept-all"
              disabled={actionBusy}
              onClick={() => (onApproveAllChanges ? onApproveAllChanges(allIds) : changes.forEach(c => onApproveChange(c.id)))}
            >
              <Check size={14} />
              <span>{changes.length > 1 ? `Accept all (${changes.length})` : 'Accept'}</span>
            </button>
          </footer>
        </>
      )}
    </section>
  )
}

function Message({
  item,
  reduced,
  theme,
  animateReveal,
  command,
  nowMs,
  appliedChanges,
  undoStates,
  onRollbackChange,
}: {
  item: AuroraMessage
  reduced: boolean
  theme: 'dark' | 'light'
  animateReveal: boolean
  command: MicoCommand | null
  nowMs: number
  appliedChanges: AuroraChange[]
  undoStates: Record<number, UndoActionState>
  onRollbackChange: (changeId: number) => void
}) {
  if (item.role === 'user') {
    const timedOut = isBridgeWaitTimedOut(command, nowMs)
    const statusInfo = command
      ? timedOut
        ? { label: 'Timed out', tone: 'warn' as const }
        : commandStatusLabel(command.status)
      : null
    const detailText = timedOut
      ? 'Timed out (45s) — ChatGPT did not reply yet. Auto-bridge works only while the MCP Code widget stays open in an active ChatGPT conversation.'
      : command?.widget_detail ||
        (command?.status === 'failed'
          ? 'Delivery failed — check that ChatGPT is connected and the MCP Code widget is active in your conversation.'
          : null)
    return (
      <article className="aurora-message aurora-message-user">
        <div className="aurora-message-content">
          <p>{item.text}</p>
          <div className="aurora-message-meta">
            <time>{formatTime(item.createdAt)}</time>
            {statusInfo && (
              <span className="aurora-command-status-text" data-tone={statusInfo.tone} title={detailText ?? undefined}>
                {statusInfo.label}
              </span>
            )}
          </div>
          {detailText && (timedOut || command?.status === 'awaiting_confirmation' || command?.status === 'failed') && (
            <div className="aurora-command-detail">{detailText}</div>
          )}
        </div>
      </article>
    )
  }
  return (
    <article className="aurora-message aurora-message-assistant">
      <span className="aurora-mico-avatar">
        <MicoAvatar state="default" size={32} reducedMotion={reduced} label="Assistant avatar" />
      </span>
      <div className="aurora-message-content">
        <strong>Mico</strong>
        <AssistantBubble text={item.text} animateReveal={animateReveal} reduced={reduced} theme={theme} />
        <AppliedChangesCard
          changes={appliedChanges}
          undoStates={undoStates}
          onRollbackChange={onRollbackChange}
          reduced={reduced}
        />
        <time>{formatTime(item.createdAt)}</time>
      </div>
    </article>
  )
}

function MessageComposer({
  project,
  chatStatus,
  chatTransport,
  bridgePaired,
  busy,
  draft,
  dockContent,
  onDraft,
  onSend,
  onProjectOpen,
}: {
  project: AuroraProject | null
  chatStatus: ChatStatus | null
  chatTransport: 'mcp' | 'api'
  bridgePaired: boolean
  busy: boolean
  draft: string
  dockContent?: ReactNode
  onDraft: (value: string) => void
  onSend: (text: string) => Promise<boolean>
  onProjectOpen: () => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const modeReady = chatTransport === 'mcp' ? bridgePaired : Boolean(chatStatus?.configured)
  const canSend = Boolean(project && modeReady && draft.trim() && !busy)
  const expanded = draft.includes('\n') || draft.length > 72

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '24px'
    if (draft) el.style.height = `${Math.min(el.scrollHeight, 144)}px`
  }, [draft])

  async function submit() {
    const text = draft.trim()
    if (!project || !modeReady || !text || busy) return
    const ok = await onSend(text)
    if (ok) {
      onDraft('')
      if (textareaRef.current) textareaRef.current.style.height = '24px'
    }
  }

  return (
    <div className="aurora-composer-wrap" data-docked={dockContent ? 'true' : 'false'}>
      {dockContent}
      <div className="aurora-composer" data-expanded={expanded ? 'true' : 'false'}>
        <button
          type="button"
          className="aurora-composer-project"
          aria-label="Choose project"
          title={project ? `Switch project · ${project.name}` : 'Choose project'}
          onClick={onProjectOpen}
        >
          <Folder size={15} />
        </button>
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={6000}
          value={draft}
          disabled={busy}
          aria-label="Message to Mico"
          placeholder={project ? 'Message Mico…' : 'Select a project to start…'}
          onChange={event => onDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              if (canSend) void submit()
            }
          }}
        />
        <button
          type="button"
          className="aurora-composer-send"
          aria-label={canSend ? 'Send message' : (chatTransport === 'mcp' ? 'Connect ChatGPT widget to send' : 'Configure an AI provider key in Settings')}
          title={canSend ? 'Send message (Enter)' : (chatTransport === 'mcp' ? 'Connect ChatGPT widget to send' : 'Configure an AI provider key in Settings')}
          disabled={!canSend}
          onClick={() => void submit()}
        >
          <ArrowUp size={16} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  )
}

export function ConversationView({
  project,
  messages,
  chatStatus,
  chatTransport,
  micoBridge,
  pendingChanges,
  approvedChanges,
  undoStates,
  diffs,
  actionBusy,
  busy,
  loading,
  historyLoading,
  error,
  sendError,
  onDismissSendError,
  reduced,
  theme,
  draft,
  savedScrollTop,
  onSaveScrollTop,
  onDraft,
  onSend,
  onCreateMicoPairing,
  onRevokeMicoPairing,
  onOpenProviders,
  onLoadDiff,
  onApproveChange,
  onRejectChange,
  onRollbackChange,
  onApproveAllChanges,
  onRejectAllChanges,
  onRetry,
  onProjectOpen,
  onAddProject,
}: {
  project: AuroraProject | null
  messages: AuroraMessage[]
  chatStatus: ChatStatus | null
  chatTransport: 'mcp' | 'api'
  micoBridge: MicoBridgeStatus | null
  pendingChanges: AuroraChange[]
  approvedChanges: AuroraChange[]
  undoStates: Record<number, UndoActionState>
  diffs: Record<number, string>
  actionBusy: boolean
  busy: boolean
  loading: boolean
  historyLoading: boolean
  error: string | null
  sendError: string | null
  onDismissSendError: () => void
  reduced: boolean
  theme: 'dark' | 'light'
  draft: string
  savedScrollTop: number | null
  onSaveScrollTop: (projectId: number, scrollTop: number, nearBottom: boolean) => void
  onDraft: (value: string) => void
  onSend: (text: string) => Promise<boolean>
  onCreateMicoPairing: () => void
  onRevokeMicoPairing: () => void
  onOpenProviders: () => void
  onLoadDiff: (changeId: number) => void
  onApproveChange: (changeId: number) => void
  onRejectChange: (changeId: number) => void
  onRollbackChange: (changeId: number) => void
  onApproveAllChanges?: (changeIds: number[]) => void
  onRejectAllChanges?: (changeIds: number[]) => void
  onRetry: () => void
  onProjectOpen: () => void
  onAddProject: () => void
}) {
  const scroller = useRef<HTMLElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const prevCountRef = useRef(messages.length)
  const prevProjectIdRef = useRef<number | null>(project?.id ?? null)
  const pendingInitialScrollRef = useRef<number | null>(null)
  const isNearBottomRef = useRef(true)
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const historyAssistantIdsRef = useRef<Set<number>>(new Set())
  const historyInitializedForRef = useRef<number | null>(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const pairing = micoBridge?.pairing ?? null
  const bridgePaired = pairing?.status === 'paired'
  const commandById = new Map((micoBridge?.commands ?? []).map(cmd => [cmd.id, cmd]))
  const hasWaitingBridge = (micoBridge?.commands ?? []).some(
    cmd => cmd.pairing_id !== null && (cmd.status === 'waiting' || cmd.status === 'dispatched')
  )
  useEffect(() => {
    if (!hasWaitingBridge) return
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 2000)
    return () => window.clearInterval(timer)
  }, [hasWaitingBridge])

  const pid = project?.id ?? null
  if (pid !== historyInitializedForRef.current) {
    if (!historyLoading) {
      historyInitializedForRef.current = pid
      historyAssistantIdsRef.current = new Set(
        messages.filter(m => m.role === 'assistant').map(m => m.id)
      )
    }
  }

  const answeredCommandIds = new Set(
    messages.filter(m => m.role === 'assistant' && m.commandId).map(m => m.commandId!)
  )
  const activeWorkingCommand =
    (micoBridge?.commands ?? []).find(
      cmd =>
        (cmd.status === 'queued' || cmd.status === 'dispatched' || cmd.status === 'waiting') &&
        !answeredCommandIds.has(cmd.id) &&
        !isBridgeWaitTimedOut(cmd, nowMs)
    ) ?? null

  function copyPairingCode(code: string) {
    void navigator.clipboard?.writeText(code).then(() => {
      setCodeCopied(true)
      window.setTimeout(() => setCodeCopied(false), 1600)
    }).catch(() => {})
  }

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const scrollToEndNow = () => {
      el.scrollTop = el.scrollHeight
      isNearBottomRef.current = true
      setShowScrollBtn(false)
    }

    if (pid !== prevProjectIdRef.current) {
      prevProjectIdRef.current = pid
      prevCountRef.current = messages.length
      if (savedScrollTop !== null) {
        pendingInitialScrollRef.current = null
        el.scrollTop = savedScrollTop
        const near = el.scrollHeight - el.scrollTop - el.clientHeight < 96
        isNearBottomRef.current = near
        setShowScrollBtn(!near && el.scrollHeight - el.clientHeight > 120)
      } else if (messages.length > 0) {
        pendingInitialScrollRef.current = null
        scrollToEndNow()
        requestAnimationFrame(scrollToEndNow)
      } else {
        pendingInitialScrollRef.current = pid
      }
      return
    }

    if (pendingInitialScrollRef.current !== null && pendingInitialScrollRef.current === pid && messages.length > 0) {
      pendingInitialScrollRef.current = null
      scrollToEndNow()
      requestAnimationFrame(scrollToEndNow)
      prevCountRef.current = messages.length
      return
    }

    if (messages.length > prevCountRef.current && isNearBottomRef.current) {
      scrollToEndNow()
      requestAnimationFrame(scrollToEndNow)
    }
    prevCountRef.current = messages.length
  }, [messages.length, pid, savedScrollTop])

  // Also ensure on initial mount when messages are already cached, we land immediately at bottom.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || savedScrollTop !== null || messages.length === 0) return
    el.scrollTop = el.scrollHeight
    isNearBottomRef.current = true
    setShowScrollBtn(false)
    const raf = requestAnimationFrame(() => {
      if (scroller.current && savedScrollTop === null) {
        scroller.current.scrollTop = scroller.current.scrollHeight
      }
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function scrollToBottom() {
    const el = scroller.current
    isNearBottomRef.current = true
    setShowScrollBtn(false)
    if (project) onSaveScrollTop(project.id, 0, true)
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'instant' : 'smooth' })
    }
  }

  return (
    <div className="aurora-conversation-view" data-theme={theme}>
      <section
        ref={scroller}
        className="aurora-thread-scroll"
        aria-label="Project chat history"
        onScroll={event => {
          const el = event.currentTarget
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
          const near = distFromBottom < 96
          isNearBottomRef.current = near
          setShowScrollBtn(distFromBottom > 120 && messages.length > 0)
          if (project) onSaveScrollTop(project.id, el.scrollTop, near)
        }}
      >
        {error ? (
          <div className="aurora-empty" role="alert">
            <h2>Local data unavailable</h2>
            <p>{error}</p>
            <button type="button" className="aurora-panel-link" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="aurora-empty">
            <p>Loading workspace…</p>
          </div>
        ) : !project ? (
          <div className="aurora-empty">
            <MicoAvatar state="default" size={98} reducedMotion={reduced} label="Mico avatar" />
            <h2>Choose a project</h2>
            <p>Select a local repository from the sidebar or add a project folder.</p>
            <button type="button" className="aurora-panel-link" onClick={onAddProject}>
              Add project folder
            </button>
          </div>
        ) : historyLoading && messages.length === 0 ? (
          <div className="aurora-empty">
            <p>Loading conversation…</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="aurora-empty aurora-empty-welcome">
            <MicoAvatar state={busy ? 'working' : 'default'} size={98} reducedMotion={reduced} label="Mico avatar" />
            <h2>Hi, I’m Mico</h2>
          </div>
        ) : (
          <div className="aurora-thread">
            {messages.map(item => (
              <Message
                key={item.id}
                item={item}
                reduced={reduced}
                theme={theme}
                animateReveal={
                  item.role === 'assistant' &&
                  historyInitializedForRef.current === pid &&
                  !historyAssistantIdsRef.current.has(item.id)
                }
                command={item.commandId ? (commandById.get(item.commandId) ?? null) : null}
                nowMs={nowMs}
                appliedChanges={item.role === 'assistant' && item.commandId ? approvedChanges.filter(c => c.commandId === item.commandId) : []}
                undoStates={undoStates}
                onRollbackChange={onRollbackChange}
              />
            ))}
            {(activeWorkingCommand || (busy && chatTransport === 'api')) && (
              <article className="aurora-message aurora-message-assistant aurora-message-working" aria-live="polite">
                <span className="aurora-mico-avatar">
                  <MicoAvatar state="working" size={32} reducedMotion={reduced} label="Mico working" />
                </span>
                <div className="aurora-message-content">
                  <strong>Mico</strong>
                  <div className="aurora-working-indicator">
                    <ThinkingOrb
                      state="working"
                      size={20}
                      theme={theme}
                      speed={reduced ? 0 : 0.9}
                      paused={reduced}
                      color={theme === 'dark' ? '#93c5fd' : '#2563eb'}
                      aria-label="Mico is working"
                    />
                    <span>Mico is working…</span>
                  </div>
                </div>
              </article>
            )}
            <div ref={end} />
          </div>
        )}
      </section>
      <AnimatePresence>
        {showScrollBtn && (
          <motion.button
            type="button"
            className="aurora-scroll-bottom-btn"
            aria-label="Scroll to bottom"
            title="Scroll to bottom"
            onClick={scrollToBottom}
            initial={reduced ? false : { opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, y: 6, scale: 0.9 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
          >
            <ArrowDown size={16} />
          </motion.button>
        )}
      </AnimatePresence>
      {project && (
        <div className="aurora-bridge-bar">
          <AnimatePresence mode="wait" initial={false}>
            {chatTransport === 'mcp' ? (
              <motion.div
                key="bridge-mcp"
                className="aurora-bridge-inner"
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="aurora-bridge-copy">
                  <Link2 size={14} />
                  {bridgePaired ? (
                    <span>
                      Connected to <strong>chatgpt.com</strong> · project <strong>{project.name}</strong>
                    </span>
                  ) : pairing?.status === 'pending' ? (
                    <span>
                      Pairing code: <code className="aurora-bridge-code">{pairing.code}</code> · enter in the &ldquo;Connect to Mico&rdquo; widget on chatgpt.com
                    </span>
                  ) : (
                    <span>Connect a regular chatgpt.com chat via the &ldquo;Connect to Mico&rdquo; widget</span>
                  )}
                </div>
                <div className="aurora-bridge-actions">
                  {pairing?.status === 'pending' && (
                    <button
                      type="button"
                      className="aurora-btn-ghost"
                      onClick={() => copyPairingCode(pairing.code)}
                    >
                      {codeCopied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{codeCopied ? 'Copied' : 'Copy code'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="aurora-btn-secondary"
                    disabled={actionBusy}
                    onClick={onCreateMicoPairing}
                  >
                    {bridgePaired || pairing?.status === 'pending' ? 'New code' : 'Connect ChatGPT'}
                  </button>
                  {(bridgePaired || pairing?.status === 'pending') && (
                    <button
                      type="button"
                      className="aurora-btn-ghost"
                      disabled={actionBusy}
                      onClick={onRevokeMicoPairing}
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="bridge-api"
                className="aurora-bridge-inner"
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="aurora-bridge-copy">
                  <KeyRound size={14} />
                  {chatStatus?.configured ? (
                    <span>
                      External API · <strong>{chatStatus.provider}</strong> ({chatStatus.model})
                    </span>
                  ) : (
                    <span>External API mode · add an OpenAI, Anthropic, xAI, or Google Gemini key to chat directly</span>
                  )}
                </div>
                <div className="aurora-bridge-actions">
                  <button
                    type="button"
                    className={chatStatus?.configured ? 'aurora-btn-ghost' : 'aurora-btn-secondary'}
                    onClick={onOpenProviders}
                  >
                    {chatStatus?.configured ? 'Manage keys' : 'Set up API key'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      {sendError && (
        <div className="aurora-send-error-banner" role="alert">
          <span>{sendError}</span>
          <button type="button" className="aurora-btn-ghost" onClick={onDismissSendError}>
            Dismiss
          </button>
        </div>
      )}
      <MessageComposer
        project={project}
        chatStatus={chatStatus}
        chatTransport={chatTransport}
        bridgePaired={bridgePaired}
        busy={busy}
        draft={draft}
        dockContent={
          project && pendingChanges.length > 0 ? (
            <div className="aurora-composer-dock">
              <ReviewChangesCard
                docked
                changes={pendingChanges}
                diffs={diffs}
                actionBusy={actionBusy}
                onLoadDiff={onLoadDiff}
                onApproveChange={onApproveChange}
                onRejectChange={onRejectChange}
                onApproveAllChanges={onApproveAllChanges}
                onRejectAllChanges={onRejectAllChanges}
              />
            </div>
          ) : undefined
        }
        onDraft={onDraft}
        onSend={onSend}
        onProjectOpen={onProjectOpen}
      />
    </div>
  )
}
