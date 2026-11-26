import { useEffect, useState } from 'react'
import { AlertTriangle, ChevronDown, ExternalLink, X } from 'lucide-react'
import { motion } from 'motion/react'

const LAST_SEEN_VERSION_KEY = 'mcp-code.aurora.lastSeenVersion.v1'
const WEBSITE_CHANGELOG_URL = 'https://axz-o.github.io/MCPCode/changelog/'
const OPEN_FIX_LIMIT = 3

export interface WhatsNewEntryItem {
  headline: string
  detail?: string
}

export interface ReleaseHighlight {
  version: string
  date: string
  notices?: WhatsNewEntryItem[]
  groups: {
    type: 'added' | 'changed' | 'fixed'
    label: 'New' | 'Improved' | 'Fixed'
    items: WhatsNewEntryItem[]
  }[]
}

const RELEASE_HIGHLIGHTS: Record<string, ReleaseHighlight> = {
  '0.3.0': {
    version: '0.3.0',
    date: 'November 24, 2026',
    groups: [
      {
        type: 'added',
        label: 'New',
        items: [
          {
            headline: 'Safe Undo Changes directly in Mico Chat.',
            detail:
              'Roll back individual approved changes by exact change ID with inline confirmation, conflict protection when files were edited later, and persistent Undone status.',
          },
        ],
      },
      {
        type: 'changed',
        label: 'Improved',
        items: [
          {
            headline: 'Clearer Mico assistant response bubble.',
            detail:
              'Added a subtle translucent surface, crisp border, and balanced contrast in both Dark and Light mode while preserving Liquid and reduced motion.',
          },
        ],
      },
    ],
  },
  '0.2.0': {
    version: '0.2.0',
    date: 'November 22, 2026',
    notices: [
      {
        headline: 'Review your accent color and connection setup once after updating.',
        detail:
          'Settings → Connections now defaults to Simple 4-step mode; switch to Advanced anytime for raw ports, diagnostics, and API provider keys.',
      },
    ],
    groups: [
      {
        type: 'added',
        label: 'New',
        items: [
          {
            headline: 'Google (Gemini) added to AI Providers in API mode.',
            detail:
              'Connect your Gemini API key in Settings → Connections (Advanced) to chat with Gemini 3.5 Flash-Lite, Gemini 4 Hydrogen, Gemini 3.8 Flash, Gemini 3.1 Flash-Lite, and Gemini 3.6 Flash.',
          },
          {
            headline: 'Unified Review changes card directly in Chat.',
            detail:
              'Collapse or expand proposed edits (New, Edited, Deleted), inspect +/- line counts, and approve or reject everything in one click.',
          },
          {
            headline: 'UI Accent color palette in Appearance settings.',
            detail:
              'Switch primary buttons and highlights between Blue, Sage, Teal, Plum, and Graphite circular swatches.',
          },
          {
            headline: 'Post-update What’s New dialog and one-click update pill.',
            detail:
              'Automatically shows what changed after an update, plus an Update pill in the top bar whenever a newer release is available.',
          },
        ],
      },
      {
        type: 'changed',
        label: 'Improved',
        items: [
          {
            headline: 'Project customization popover now shows the folder path.',
            detail: 'Inspect the local repository root and copy it in one click alongside custom name, color, and icon.',
          },
          {
            headline: 'Online Changelog page added to the MCP Code website.',
            detail: 'Browse full version history and installer links directly from the footer or What’s New.',
          },
        ],
      },
      {
        type: 'fixed',
        label: 'Fixed',
        items: [
          {
            headline: 'Orphaned tunnel-client.exe processes no longer block Secure Tunnel.',
            detail: 'Leftover tunnel processes on port 18080 are cleaned up automatically before starting, and startup errors surface the last log line.',
          },
        ],
      },
    ],
  },
}

export function getLastSeenVersion(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_VERSION_KEY)
  } catch {
    return null
  }
}

export function saveLastSeenVersion(version: string): void {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, version)
  } catch {
    // Ignore storage errors
  }
}

export function getReleaseHighlight(version: string): ReleaseHighlight {
  const clean = version.replace(/^v/i, '').split('-')[0]
  return (
    RELEASE_HIGHLIGHTS[clean] ?? {
      version: clean,
      date: '',
      groups: RELEASE_HIGHLIGHTS['0.2.0'].groups,
    }
  )
}

export function WhatsNewModal({
  version,
  previousVersion,
  reduced,
  onOpenExternal,
  onClose,
}: {
  version: string
  previousVersion: string | null
  reduced: boolean
  onOpenExternal: (url: string) => void
  onClose: () => void
}) {
  const notes = getReleaseHighlight(version)
  const [fixesExpanded, setFixesExpanded] = useState(false)

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [onClose])

  const subtitle = previousVersion
    ? `Updated from ${previousVersion} to ${notes.version}${notes.date ? ` · ${notes.date}` : ''}`
    : `Version ${notes.version}${notes.date ? ` · ${notes.date}` : ''}`

  return (
    <div className="aurora-modal-backdrop" role="presentation" onClick={onClose}>
      <motion.section
        className="aurora-whatsnew-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`What's new in MCP Code ${notes.version}`}
        initial={reduced ? false : { opacity: 0, y: 12, scale: 0.975 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduced ? undefined : { opacity: 0, y: 6, scale: 0.985 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        onClick={event => event.stopPropagation()}
      >
        <button
          type="button"
          className="aurora-whatsnew-close"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={15} />
        </button>

        <header className="aurora-whatsnew-head">
          <div className="aurora-whatsnew-logo-wrap" aria-hidden="true">
            <img src="/interface-logo.png" alt="" />
          </div>
          <h2>What’s new in MCP Code</h2>
          <p>{subtitle}</p>
        </header>

        <div className="aurora-whatsnew-body">
          {notes.notices && notes.notices.length > 0 && (
            <section className="aurora-whatsnew-notice" aria-label="Good to know after updating">
              <h3>
                <AlertTriangle size={15} aria-hidden="true" />
                <span>Good to know after updating</span>
              </h3>
              <ul className="aurora-whatsnew-list">
                {notes.notices.map(notice => (
                  <li key={notice.headline} className="aurora-whatsnew-item">
                    <strong>{notice.headline}</strong>
                    {notice.detail && <span>{notice.detail}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notes.groups.map(group => {
            const collapsible = group.type === 'fixed' && group.items.length > OPEN_FIX_LIMIT
            const visibleItems = !collapsible || fixesExpanded ? group.items : []
            return (
              <section key={group.type} className="aurora-whatsnew-group" data-type={group.type}>
                <h3>
                  <span className="aurora-whatsnew-dot" aria-hidden="true" />
                  <span>{group.label}</span>
                  <span className="aurora-whatsnew-count">{group.items.length}</span>
                </h3>
                {visibleItems.length > 0 && (
                  <ul className="aurora-whatsnew-list">
                    {visibleItems.map(item => (
                      <li key={item.headline} className="aurora-whatsnew-item">
                        <strong>{item.headline}</strong>
                        {item.detail && <span>{item.detail}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {collapsible && (
                  <button
                    type="button"
                    className="aurora-whatsnew-toggle"
                    aria-expanded={fixesExpanded}
                    onClick={() => setFixesExpanded(v => !v)}
                  >
                    <span>{fixesExpanded ? 'Hide fixes' : `Show ${group.items.length} fixes`}</span>
                    <ChevronDown size={14} data-open={fixesExpanded ? 'true' : 'false'} />
                  </button>
                )}
              </section>
            )
          })}
        </div>

        <footer className="aurora-whatsnew-foot">
          <button
            type="button"
            className="aurora-btn-ghost"
            onClick={() => onOpenExternal(WEBSITE_CHANGELOG_URL)}
          >
            <span>Full changelog</span>
            <ExternalLink size={12} />
          </button>
          <button type="button" className="aurora-whatsnew-done-btn" onClick={onClose}>
            Got it
          </button>
        </footer>
      </motion.section>
    </div>
  )
}
