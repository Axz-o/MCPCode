import { useEffect, useRef, useState } from 'react'
import { BotAvatar, type BotAvatarState } from 'bot-avatars'
import { motion, useReducedMotion } from 'motion/react'

// Traced from the supplied Meet Mico artwork: four soft, asymmetric lobes.
const micoPath = 'M 45 14 C 53 7 66 9 73 16 C 80 22 81 30 82 35 C 84 41 91 43 94 52 C 98 63 92 73 83 77 C 77 80 72 80 68 87 C 62 96 49 98 40 93 C 32 89 31 81 25 77 C 15 72 9 64 10 53 C 11 43 18 36 27 33 C 35 31 37 21 45 14 Z'

interface Props {
  state: BotAvatarState
  size?: number
  reducedMotion?: boolean
  label?: string
  preview?: boolean
}

export function MicoAvatar({ state, size = 76, reducedMotion = false, label, preview = false }: Props) {
  const root = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  const [documentActive, setDocumentActive] = useState(document.visibilityState === 'visible')
  const [jump, setJump] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [clicked, setClicked] = useState(false)
  const systemReduced = useReducedMotion()
  const animate = visible && documentActive && !reducedMotion && !systemReduced

  useEffect(() => {
    const node = root.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.1 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const update = () => setDocumentActive(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  useEffect(() => {
    if (!clicked) return
    const timer = window.setTimeout(() => setClicked(false), 520)
    return () => window.clearTimeout(timer)
  }, [clicked, jump])

  const breath = state === 'working' ? { y: [0, -3, 0], scale: [1, 1.035, 1] }
    : state === 'sleeping' ? { y: [0, -1, 0], scale: [1, 1.012, 1] }
      : { y: [0, -1.5, 0], scale: [1, 1.02, 1] }
  const cheerful = state === 'working' || (state === 'default' && (hovered || clicked))

  return <motion.button
    ref={root}
    type="button"
    className={`mico-avatar mico-${state} ${preview ? 'mico-preview' : ''}`}
    style={{ width: size, height: size }}
    aria-label={label ?? `Mico: ${state === 'working' ? 'task running' : state === 'sleeping' ? 'workspace resting' : 'idle'}`}
    title={state === 'working' ? 'Mico · task running' : state === 'sleeping' ? 'Mico · resting' : 'Mico'}
    whileHover={animate ? { scale: 1.055, rotate: -2 } : undefined}
    whileTap={animate ? { scale: .96 } : undefined}
    onPointerEnter={() => setHovered(true)}
    onPointerLeave={() => setHovered(false)}
    onClick={() => { if (animate) { setJump(value => value + 1); setClicked(true) } }}
  >
    <motion.span
      key={jump}
      className="mico-jump"
      initial={false}
      animate={animate && jump ? { y: [0, -10, 0] } : { y: 0 }}
      transition={{ duration: .43, ease: [.22, 1, .36, 1] }}
    >
      <motion.span
        className="mico-breath"
        animate={animate ? breath : { y: 0, scale: 1 }}
        transition={animate ? { duration: state === 'working' ? 1.5 : state === 'sleeping' ? 6.2 : 4.3, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
      >
        <BotAvatar type="clover" path={micoPath} face="eyes" state={state} size={size}
          color="#edf0f4" ink="#edf0f4" saturation={0.5} brightness={1.06}
          shading="plastic" turn={0} jumpEvery={0} jumpSpin={0} interactive={false}
          paused aria-hidden="true" />
        <motion.svg className="mico-face" viewBox="0 0 100 100" aria-hidden="true"
          animate={animate && state !== 'sleeping' ? { x: [0, 1.2, 0, -1.1, 0] } : { x: 0 }}
          transition={animate && state !== 'sleeping' ? { duration: 8.5, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}>
          <motion.g animate={animate && state !== 'sleeping' ? { scaleY: [1, 1, 1, .22, 1, 1] } : { scaleY: 1 }}
            transition={animate && state !== 'sleeping' ? { duration: state === 'working' ? 4.2 : 6.4, repeat: Infinity, times: [0, .57, .60, .63, .67, 1] } : { duration: 0 }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
            {state === 'sleeping' ? <><path d="M 33 55 Q 40 59 47 56" /><path d="M 57 59 Q 64 63 72 60" /></>
              : cheerful ? <><path d="M 33 54 Q 40 46 48 56" /><path d="M 57 59 Q 64 51 72 62" /></>
                : <><ellipse cx="40" cy="54" rx="3.8" ry="5.1" /><ellipse cx="65" cy="58" rx="3.8" ry="5.1" /></>}
          </motion.g>
        </motion.svg>
      </motion.span>
    </motion.span>
  </motion.button>
}
