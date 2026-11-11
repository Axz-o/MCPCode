export const spring = { type: 'spring' as const, stiffness: 420, damping: 35, mass: 0.8 }
export const gentle = { type: 'spring' as const, stiffness: 280, damping: 32, mass: 0.9 }
export const pageMotion = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
}
