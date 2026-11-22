import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

type TooltipPlacement = 'top' | 'bottom' | 'right'

interface TooltipState {
  text: string
  x: number
  y: number
  placement: TooltipPlacement
}

function splitTooltipShortcut(text: string): { label: string; shortcut: string | null } {
  const match = text.match(/^(.*?)\s+\(((?:Ctrl\+|Alt\+|Shift\+|⌘|Esc|Enter|Tab|Space|Alt\+[←→])[^()]{0,16})\)$/)
  if (!match) return { label: text, shortcut: null }
  return { label: match[1], shortcut: match[2] }
}

export function AuroraTooltipLayer({ reduced }: { reduced: boolean }) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const [shiftX, setShiftX] = useState(0)
  const [shiftY, setShiftY] = useState(0)
  const showTimerRef = useRef<number | null>(null)
  const lastShownAtRef = useRef(0)
  const activeElRef = useRef<HTMLElement | null>(null)
  const tipRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function clearShowTimer() {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current)
        showTimerRef.current = null
      }
    }

    function hide() {
      clearShowTimer()
      activeElRef.current = null
      setTooltip(prev => {
        if (prev) lastShownAtRef.current = Date.now()
        return null
      })
      setShiftX(0)
      setShiftY(0)
    }

    function syncTitleAttribute(el: HTMLElement) {
      if (!el.hasAttribute('title')) return
      const nativeTitle = el.getAttribute('title') ?? ''
      el.removeAttribute('title')
      const trimmed = nativeTitle.trim()
      if (trimmed) {
        el.setAttribute('data-tooltip', trimmed)
        el.setAttribute('data-tooltip-managed', '1')
      } else if (el.hasAttribute('data-tooltip-managed')) {
        el.removeAttribute('data-tooltip')
      }
    }

    function resolveTarget(node: EventTarget | null): { el: HTMLElement; text: string } | null {
      if (!(node instanceof Element)) return null
      const el = node.closest('[title], [data-tooltip]')
      if (!(el instanceof HTMLElement)) return null
      syncTitleAttribute(el)
      const text = (el.getAttribute('data-tooltip') || '').trim()
      if (!text) return null
      return { el, text }
    }

    function positionFor(el: HTMLElement, text: string, pointerX?: number): TooltipState {
      const rect = el.getBoundingClientRect()
      const explicit = el.getAttribute('data-tooltip-placement')
      const inLeftRail = Boolean(el.closest('.aurora-rail')) || (rect.left < 68 && rect.width <= 48 && rect.top > 44)
      if (explicit === 'right' || (explicit !== 'top' && explicit !== 'bottom' && inLeftRail)) {
        return {
          text,
          x: rect.right + 10,
          y: rect.top + rect.height / 2,
          placement: 'right',
        }
      }

      const preferBottom = rect.top < 46 || (window.innerHeight - rect.bottom > 56 && el.closest('.aurora-chrome') !== null)
      const placement: TooltipPlacement = preferBottom ? 'bottom' : 'top'
      const centerX =
        rect.width > 180 && typeof pointerX === 'number'
          ? Math.max(rect.left + 24, Math.min(pointerX, rect.right - 24))
          : rect.left + rect.width / 2
      const y = placement === 'bottom' ? rect.bottom + 8 : rect.top - 8
      return { text, x: centerX, y, placement }
    }

    function onPointerOver(event: PointerEvent) {
      const found = resolveTarget(event.target)
      if (!found) {
        if (activeElRef.current) hide()
        return
      }
      if (activeElRef.current === found.el) return
      clearShowTimer()
      activeElRef.current = found.el
      const pointerX = event.clientX
      const warm = Date.now() - lastShownAtRef.current < 380
      const delay = warm ? 45 : 220
      showTimerRef.current = window.setTimeout(() => {
        if (activeElRef.current !== found.el || !found.el.isConnected) return
        const freshText = (found.el.getAttribute('data-tooltip') || '').trim()
        if (!freshText) {
          hide()
          return
        }
        setShiftX(0)
        setShiftY(0)
        setTooltip(positionFor(found.el, freshText, pointerX))
      }, delay)
    }

    function onPointerOut(event: PointerEvent) {
      const current = activeElRef.current
      if (!current) return
      const next = resolveTarget(event.relatedTarget)
      if (next && next.el === current) return
      hide()
    }

    function onFocusIn(event: FocusEvent) {
      if (event.target instanceof HTMLElement && !event.target.matches(':focus-visible')) return
      const found = resolveTarget(event.target)
      if (!found) return
      clearShowTimer()
      activeElRef.current = found.el
      setShiftX(0)
      setShiftY(0)
      setTooltip(positionFor(found.el, found.text))
    }

    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type !== 'attributes' || !(record.target instanceof HTMLElement)) continue
        const el = record.target
        if (record.attributeName === 'title' && el.hasAttribute('title')) {
          syncTitleAttribute(el)
        }
        if (activeElRef.current === el) {
          const updated = (el.getAttribute('data-tooltip') || '').trim()
          if (!updated || !el.isConnected || el.hasAttribute('disabled')) {
            hide()
          } else {
            setTooltip(prev => (prev ? { ...prev, text: updated } : prev))
          }
        }
      }
    })
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['title', 'data-tooltip', 'disabled'],
    })

    window.addEventListener('pointerover', onPointerOver, true)
    window.addEventListener('pointerout', onPointerOut, true)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('focusin', onFocusIn, true)
    window.addEventListener('focusout', hide, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('keydown', hide, true)
    window.addEventListener('blur', hide)

    return () => {
      clearShowTimer()
      observer.disconnect()
      window.removeEventListener('pointerover', onPointerOver, true)
      window.removeEventListener('pointerout', onPointerOut, true)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('focusin', onFocusIn, true)
      window.removeEventListener('focusout', hide, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('keydown', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  useLayoutEffect(() => {
    if (!tooltip || !tipRef.current) return
    const tipRect = tipRef.current.getBoundingClientRect()
    const pad = 10
    if (tooltip.placement === 'right') {
      let deltaX = 0
      let deltaY = 0
      if (tooltip.x + tipRect.width > window.innerWidth - pad) {
        deltaX = window.innerWidth - pad - tipRect.width - tooltip.x
      }
      const halfH = tipRect.height / 2
      if (tooltip.y - halfH < pad) deltaY = pad - (tooltip.y - halfH)
      else if (tooltip.y + halfH > window.innerHeight - pad) deltaY = window.innerHeight - pad - (tooltip.y + halfH)
      setShiftX(deltaX)
      setShiftY(deltaY)
      return
    }

    const halfW = tipRect.width / 2
    const leftEdge = tooltip.x - halfW
    const rightEdge = tooltip.x + halfW
    let deltaX = 0
    if (leftEdge < pad) deltaX = pad - leftEdge
    else if (rightEdge > window.innerWidth - pad) deltaX = window.innerWidth - pad - rightEdge
    setShiftX(deltaX)
    setShiftY(0)
  }, [tooltip])

  const parsed = tooltip ? splitTooltipShortcut(tooltip.text) : null

  return (
    <AnimatePresence>
      {tooltip && parsed && (
        <div
          ref={tipRef}
          className="aurora-tooltip-anchor"
          data-placement={tooltip.placement}
          style={{ left: tooltip.x + shiftX, top: tooltip.y + shiftY }}
        >
          <motion.div
            role="tooltip"
            className="aurora-tooltip"
            initial={
              reduced
                ? false
                : tooltip.placement === 'right'
                  ? { opacity: 0, scale: 0.96, x: -4 }
                  : { opacity: 0, scale: 0.96, y: tooltip.placement === 'bottom' ? -3 : 3 }
            }
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, scale: 0.96 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 560, damping: 36 }}
          >
            <span className="aurora-tooltip-label">{parsed.label}</span>
            {parsed.shortcut && <kbd className="aurora-tooltip-kbd">{parsed.shortcut}</kbd>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
