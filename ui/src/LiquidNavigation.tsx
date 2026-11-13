import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import type { KeyboardEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { gentle, noMotion, spring } from './motion'

export interface NavigationItem<Page extends string> {
  id: Page
  label: string
  icon: LucideIcon
}

interface Props<Page extends string> {
  items: NavigationItem<Page>[]
  active: Page
  onSelect: (page: Page) => void
  badges?: Partial<Record<Page, number>>
  fluid?: boolean
  reducedMotion?: boolean
}

export function LiquidNavigation<Page extends string>({ items, active, onSelect, badges = {}, fluid = true, reducedMotion = false }: Props<Page>) {
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    if (event.key === 'ArrowDown') next = (index + 1) % items.length
    else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    else return
    event.preventDefault()
    onSelect(items[next].id)
    Array.from(event.currentTarget.closest('nav')?.querySelectorAll<HTMLButtonElement>('button[data-nav-id]') ?? [])
      .find(button => button.dataset.navId === items[next].id)?.focus()
  }

  const transition = reducedMotion ? noMotion : fluid ? spring : gentle
  return <LayoutGroup id="main-navigation"><motion.nav layout aria-label="Main navigation" className="liquid-nav">
    <AnimatePresence initial={false} mode="popLayout">{items.map((item, index) => {
      const Icon = item.icon
      return <motion.div key={item.id} layout="position" className="nav-slot"
        initial={reducedMotion ? false : { height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }}
        exit={reducedMotion ? { opacity: 0, transition: noMotion } : { height: 0, opacity: 0 }}
        transition={transition}><button type="button"
        key={item.id}
        data-nav-id={item.id}
        className={`nav-item ${active === item.id ? 'active' : ''}`}
        aria-current={active === item.id ? 'page' : undefined}
        onClick={() => onSelect(item.id)}
        onKeyDown={event => onKeyDown(event, index)}
        title={item.label}
      >
        {active === item.id && <motion.span layoutId="liquid-navigation-plate" className="nav-active-bg" transition={transition}><span className="nav-edge" /></motion.span>}
        <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>
        {!!badges[item.id] && <small>{badges[item.id]}</small>}
      </button></motion.div>
    })}</AnimatePresence>
  </motion.nav></LayoutGroup>
}
