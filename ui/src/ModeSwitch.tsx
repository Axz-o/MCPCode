import { LayoutGroup, motion } from 'motion/react'
import { modeSpring, noMotion } from './motion'

type InterfaceMode = 'simple' | 'advanced'

export function ModeSwitch({ value, onChange, reducedMotion }: { value: InterfaceMode; onChange: (mode: InterfaceMode) => void; reducedMotion: boolean }) {
  return <LayoutGroup id="workspace-mode"><div className="mode-switch" role="group" aria-label="Interface mode">
    {(['simple', 'advanced'] as const).map(mode => <button key={mode} type="button" aria-pressed={value === mode} onClick={() => onChange(mode)}>
      {value === mode && <motion.span layoutId="mode-switch-thumb" className="mode-switch-thumb" transition={reducedMotion ? noMotion : modeSpring} />}
      <span className="mode-switch-label">{mode === 'simple' ? 'Simple' : 'Advanced'}</span>
    </button>)}
  </div></LayoutGroup>
}
