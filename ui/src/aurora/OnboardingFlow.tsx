import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Liquid } from 'liquid-gooey'
import { ThinkingOrb } from 'thinking-orbs'
import { MicoAvatar } from '../MicoAvatar'
import type { ZeroFrictionStatus } from '../api'
import type { AuroraProject } from './data'
import { PROFILE_COLORS, profileInitials, type LocalProfile } from './profile'

type OnboardingStep = 'meet' | 'profile' | 'connect'

const EASE_OUT = [0.23, 1, 0.32, 1] as const

function statusLabel(state?: ZeroFrictionStatus['state']): string {
  switch (state) {
    case 'connected':
      return 'Connected'
    case 'connecting':
      return 'Connecting…'
    case 'reconnecting':
      return 'Reconnecting…'
    case 'error':
      return 'Connection failed'
    default:
      return 'Not connected'
  }
}

export function OnboardingFlow({
  initialProfile,
  reduced,
  projects = [],
  zeroFriction = null,
  onAddProject,
  onConnectChatGPT,
  onComplete,
  onSkip,
}: {
  initialProfile: LocalProfile
  reduced: boolean
  projects?: AuroraProject[]
  zeroFriction?: ZeroFrictionStatus | null
  onAddProject?: () => Promise<number | null>
  onConnectChatGPT?: (projectId: number) => Promise<void>
  onComplete: (profile: LocalProfile) => void
  onSkip: () => void
}) {
  const [step, setStep] = useState<OnboardingStep>('meet')
  const [micoEmerged, setMicoEmerged] = useState(reduced)
  const [name, setName] = useState(
    initialProfile.name === 'Developer' ? '' : initialProfile.name
  )
  const [color, setColor] = useState(initialProfile.color || PROFILE_COLORS[0])
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(
    projects[0]?.id ?? null
  )
  const [connectBusy, setConnectBusy] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (projects.length > 0 && (selectedProjectId === null || !projects.some(p => p.id === selectedProjectId))) {
      setSelectedProjectId(projects[0].id)
    }
  }, [projects, selectedProjectId])

  useEffect(() => {
    if (reduced || step !== 'meet') {
      setMicoEmerged(true)
      return
    }
    setMicoEmerged(false)
    const timer = window.setTimeout(() => setMicoEmerged(true), 520)
    return () => window.clearTimeout(timer)
  }, [reduced, step])

  useEffect(() => {
    if (step !== 'profile') return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [step])

  const previewName = name.trim() || 'Developer'
  const initials = profileInitials(previewName)
  const isConnected = zeroFriction?.state === 'connected'

  function handleSubmitProfile() {
    if (onConnectChatGPT) {
      setStep('connect')
      return
    }
    onComplete({
      name: previewName,
      color,
    })
  }

  async function handleChooseFolder() {
    if (!onAddProject) return
    setConnectError(null)
    const newId = await onAddProject()
    if (newId !== null) setSelectedProjectId(newId)
  }

  async function handleConnect() {
    if (!onConnectChatGPT) return
    let targetId = selectedProjectId
    if (targetId === null && onAddProject) {
      targetId = await onAddProject()
      if (targetId !== null) setSelectedProjectId(targetId)
    }
    if (targetId === null) {
      setConnectError('Choose a project folder first.')
      return
    }
    setConnectBusy(true)
    setConnectError(null)
    try {
      await onConnectChatGPT(targetId)
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err))
    } finally {
      setConnectBusy(false)
    }
  }

  function handleCopyCode() {
    if (!zeroFriction?.pairing_code) return
    void navigator.clipboard?.writeText(zeroFriction.pairing_code).then(() => {
      setCodeCopied(true)
      window.setTimeout(() => setCodeCopied(false), 1600)
    }).catch(() => {})
  }

  function finishOnboarding() {
    onComplete({
      name: previewName,
      color,
    })
  }

  return (
    <motion.div
      className="aurora-onboarding"
      role="dialog"
      aria-modal="true"
      aria-label="MCP Code introduction"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.16 : 0.24, ease: EASE_OUT }}
    >
      <div className="aurora-onboarding-brand">
        <img src="/interface-logo.png" alt="MCP Code" />
        <span>MCP Code</span>
      </div>

      <div className="aurora-onboarding-card">
        <AnimatePresence mode="wait" initial={false}>
          {step === 'meet' ? (
            <motion.div
              key="step-meet"
              className="aurora-onboarding-step"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: reduced ? 0.14 : 0.22, ease: EASE_OUT }}
            >
              <div className="aurora-onboarding-stage" aria-hidden="true">
                {!reduced ? (
                  <Liquid
                    blur={10}
                    contrast={18}
                    fill="rgba(255, 255, 255, 0.055)"
                    className="aurora-onboarding-liquid"
                  >
                    <Liquid.Item
                      effect="morph"
                      morph={{ shape: true, speed: 1.1, bounce: 0.2 }}
                      className="aurora-onboarding-liquid-blob"
                    >
                      <div className="aurora-onboarding-orb-wrap">
                        <AnimatePresence mode="wait" initial={false}>
                          {!micoEmerged ? (
                            <motion.div
                              key="orb"
                              className="aurora-onboarding-orb"
                              initial={{ opacity: 0, scale: 0.9 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.92 }}
                              transition={{ duration: 0.26, ease: EASE_OUT }}
                            >
                              <ThinkingOrb size={64} state="breathing" theme="dark" />
                            </motion.div>
                          ) : (
                            <motion.div
                              key="mico"
                              className="aurora-onboarding-mico"
                              initial={{ opacity: 0, scale: 0.92 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.34, ease: EASE_OUT }}
                            >
                              <MicoAvatar size={72} state="default" label="Mico" />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </Liquid.Item>
                  </Liquid>
                ) : (
                  <div className="aurora-onboarding-orb-wrap">
                    <MicoAvatar size={68} state="default" label="Mico" />
                  </div>
                )}
              </div>

              <h1 className="aurora-onboarding-title">Meet Mico</h1>
              <p className="aurora-onboarding-copy">
                Connect your AI to local projects and review changes before they’re applied.
              </p>

              <div className="aurora-onboarding-actions">
                <button
                  type="button"
                  className="aurora-onboarding-primary"
                  onClick={() => setStep('profile')}
                >
                  Get started
                </button>
                <button
                  type="button"
                  className="aurora-onboarding-skip"
                  onClick={onSkip}
                >
                  Skip for now
                </button>
              </div>
            </motion.div>
          ) : step === 'profile' ? (
            <motion.div
              key="step-profile"
              className="aurora-onboarding-step"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: reduced ? 0.14 : 0.22, ease: EASE_OUT }}
            >
              <div className="aurora-onboarding-avatar-stage">
                <motion.div
                  layoutId={reduced ? undefined : 'onboarding-profile-avatar'}
                  className="aurora-onboarding-avatar"
                  style={{ background: color }}
                  transition={
                    reduced
                      ? { duration: 0.15 }
                      : { type: 'spring', duration: 0.55, bounce: 0.16 }
                  }
                >
                  <span>{initials}</span>
                </motion.div>
              </div>

              <h1 className="aurora-onboarding-title">Name your profile</h1>
              <p className="aurora-onboarding-copy">
                Saved locally on this device. Leave blank to use Developer.
              </p>

              <form
                className="aurora-onboarding-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  handleSubmitProfile()
                }}
              >
                <input
                  ref={inputRef}
                  type="text"
                  className="aurora-onboarding-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Developer"
                  maxLength={40}
                  aria-label="Profile name"
                />

                <div className="aurora-onboarding-swatches" role="radiogroup" aria-label="Profile color">
                  {PROFILE_COLORS.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      className={`aurora-onboarding-swatch ${color === swatch ? 'is-active' : ''}`}
                      style={{ background: swatch }}
                      aria-label={`Select color ${swatch}`}
                      aria-checked={color === swatch}
                      role="radio"
                      onClick={() => setColor(swatch)}
                    />
                  ))}
                </div>

                <div className="aurora-onboarding-actions">
                  <button type="submit" className="aurora-onboarding-primary">
                    Continue
                  </button>
                  <button
                    type="button"
                    className="aurora-onboarding-skip"
                    onClick={onSkip}
                  >
                    Skip for now
                  </button>
                </div>
              </form>
            </motion.div>
          ) : (
            <motion.div
              key="step-connect"
              className="aurora-onboarding-step"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: reduced ? 0.14 : 0.22, ease: EASE_OUT }}
            >
              <div className="aurora-zf-status-row">
                <span className="aurora-zf-status-pill" data-state={zeroFriction?.state ?? 'disconnected'}>
                  <i />
                  <span>{statusLabel(zeroFriction?.state)}</span>
                </span>
              </div>

              <h1 className="aurora-onboarding-title">Connect to ChatGPT</h1>
              <p className="aurora-onboarding-copy">
                Choose a project folder and connect. Read-only access; local changes always stay under your approval.
              </p>

              <div className="aurora-zf-onboarding-controls">
                {projects.length > 0 ? (
                  <div className="aurora-zf-project-picker">
                    <select
                      className="aurora-zf-select"
                      aria-label="Select project"
                      value={selectedProjectId ?? ''}
                      onChange={(e) => setSelectedProjectId(Number(e.target.value) || null)}
                      disabled={connectBusy}
                    >
                      {projects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.name}
                        </option>
                      ))}
                    </select>
                    {onAddProject && (
                      <button
                        type="button"
                        className="aurora-btn-secondary"
                        onClick={() => void handleChooseFolder()}
                        disabled={connectBusy}
                      >
                        Add folder…
                      </button>
                    )}
                  </div>
                ) : (
                  onAddProject && (
                    <button
                      type="button"
                      className="aurora-btn-secondary"
                      onClick={() => void handleChooseFolder()}
                      disabled={connectBusy}
                    >
                      Choose project folder…
                    </button>
                  )
                )}

                {zeroFriction?.pairing_code && (
                  <div className="aurora-zf-code-box" role="status" aria-label="One-time pairing code">
                    <span className="aurora-zf-code-label">One-time pairing code</span>
                    <strong className="aurora-zf-code-value">{zeroFriction.pairing_code}</strong>
                    <button
                      type="button"
                      className="aurora-btn-secondary"
                      onClick={handleCopyCode}
                    >
                      {codeCopied ? 'Copied' : 'Copy code'}
                    </button>
                  </div>
                )}

                {connectError && (
                  <p className="aurora-settings-error" role="alert">{connectError}</p>
                )}

                <div className="aurora-onboarding-actions">
                  {!isConnected ? (
                    <button
                      type="button"
                      className="aurora-onboarding-primary"
                      onClick={() => void handleConnect()}
                      disabled={connectBusy}
                    >
                      {connectBusy ? 'Connecting…' : 'Connect to ChatGPT'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="aurora-onboarding-primary"
                      onClick={finishOnboarding}
                    >
                      Done
                    </button>
                  )}
                  <button
                    type="button"
                    className="aurora-onboarding-skip"
                    onClick={finishOnboarding}
                  >
                    {isConnected ? 'Continue to app' : 'Skip for now'}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
