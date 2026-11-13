import { LayoutGroup, motion } from 'motion/react'
import type { KeyboardEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { spring } from './motion'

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
}

export function LiquidNavigation<Page extends string>({ items, active, onSelect, badges = {}, fluid = true }: Props<Page>) {
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    if (event.key === 'ArrowDown') next = (index + 1) % items.length
    else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    else return
    event.preventDefault()
    onSelect(items[next].id)
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
  }

  return <LayoutGroup id="main-navigation"><nav aria-label="Main navigation" className="liquid-nav">
    {items.map((item, index) => {
      const Icon = item.icon
      return <button
        key={item.id}
        className={`nav-item ${active === item.id ? 'active' : ''}`}
        aria-current={active === item.id ? 'page' : undefined}
        onClick={() => onSelect(item.id)}
        onKeyDown={event => onKeyDown(event, index)}
        title={item.label}
      >
        {active === item.id && <motion.span layoutId="liquid-navigation-plate" className="nav-active-bg" transition={fluid ? spring : { duration: .14 }}><span className="nav-edge" /></motion.span>}
        <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>
        {!!badges[item.id] && <small>{badges[item.id]}</small>}
      </button>
    })}
  </nav></LayoutGroup>
}
