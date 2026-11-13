import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, Settings2 } from 'lucide-react'
import { AnimatedSegmentedControl } from './AnimatedSegmentedControl'

export type InterfaceMode = 'simple' | 'advanced'

const modes = [
  { value: 'simple', label: 'Simple' },
  { value: 'advanced', label: 'Advanced' },
] as const

export function ModeSwitch({ value, onChange, reducedMotion, presentation = 'both' }: { value: InterfaceMode; onChange: (mode: InterfaceMode) => void; reducedMotion: boolean; presentation?: 'both' | 'expanded' | 'compact' }) {
  return <>
    {presentation !== 'compact' && <div className="sidebar-mode-expanded"><AnimatedSegmentedControl label="Interface mode" options={modes} value={value} onChange={onChange} reducedMotion={reducedMotion} className="mode-switch" /></div>}
    {presentation !== 'expanded' && <div className="sidebar-mode-compact"><DropdownMenu.Root>
      <DropdownMenu.Trigger type="button" className="mode-menu-trigger" data-mode={value} aria-label={`Interface mode: ${value}. Change mode`} title={`Interface mode: ${value}`}><Settings2 size={18} strokeWidth={1.8} /></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="mode-menu-content" side="right" align="end" sideOffset={12} collisionPadding={12}>
        <DropdownMenu.Label className="mode-menu-label">Interface mode</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={value} onValueChange={next => {
          const selected = modes.find(mode => mode.value === next)
          if (selected) onChange(selected.value)
        }}>
          {modes.map(mode => <DropdownMenu.RadioItem key={mode.value} value={mode.value} className="mode-menu-item">{mode.label}<DropdownMenu.ItemIndicator><Check size={15} /></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>)}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root></div>}
  </>
}
