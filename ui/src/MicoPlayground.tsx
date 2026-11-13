import { useState } from 'react'
import type { BotAvatarState } from 'bot-avatars'
import { useReducedMotion } from 'motion/react'
import { MicoAvatar } from './MicoAvatar'

const states: { value: BotAvatarState; label: string }[] = [
  { value: 'default', label: 'Idle' },
  { value: 'working', label: 'Working' },
  { value: 'sleeping', label: 'Sleeping' },
]

export function MicoPlayground({ reducedMotion }: { reducedMotion: boolean }) {
  const [state, setState] = useState<BotAvatarState>('default')
  const systemReduced = useReducedMotion()
  const motionDisabled = reducedMotion || !!systemReduced

  return <section className="mico-playground" aria-labelledby="mico-playground-title">
    <div className="mico-playground-heading">
      <h2 id="mico-playground-title">Mico playground</h2>
      <p>Development only. Choose a state, move the pointer nearby, or click Mico to see the library animation.</p>
    </div>
    <div className="mico-playground-stage">
      <MicoAvatar state={state} size={160} reducedMotion={motionDisabled} label={`Mico playground: ${state}. Activate to jump.`} />
    </div>
    <div className="mico-playground-states" role="group" aria-label="Mico animation state">
      {states.map(option => <button key={option.value} type="button" aria-pressed={state === option.value} onClick={() => setState(option.value)}>{option.label}</button>)}
    </div>
    {motionDisabled && <p className="mico-playground-note">{reducedMotion ? 'Reduce motion is on. Turn it off above to test movement.' : 'System Reduce motion is on. Animations are paused to respect that setting.'}</p>}
  </section>
}
