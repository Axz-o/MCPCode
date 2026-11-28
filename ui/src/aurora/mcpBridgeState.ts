import type { ZeroFrictionStatus } from '../api.ts'
import type { MicoCommand } from './data.ts'

export function isZeroFrictionReadyForProject(
  zeroFriction: ZeroFrictionStatus | null | undefined,
  projectId: number | null | undefined,
): boolean {
  if (!zeroFriction || projectId === null || projectId === undefined) return false
  if (zeroFriction.state !== 'connected') return false
  return zeroFriction.project_id === null || zeroFriction.project_id === projectId
}

export function isBridgeWaitTimedOut(command: MicoCommand | null, nowMs: number): boolean {
  if (!command) return false
  if (command.status !== 'waiting' && command.status !== 'dispatched') return false
  const ts = Date.parse(`${(command.updated_at || command.created_at).replace(' ', 'T')}Z`)
  return Number.isFinite(ts) && nowMs - ts >= 45_000
}

export function describeZeroFrictionBridgeBar(
  zeroFriction: ZeroFrictionStatus | null | undefined,
  project: { id: number; name: string } | null,
): {
  ready: boolean
  modeLabel: 'Read-only' | 'Staged edits enabled' | null
  toggleLabel: string | null
  text: string
  actionLabel: string
} {
  if (project && isZeroFrictionReadyForProject(zeroFriction, project.id)) {
    const readOnly = zeroFriction?.read_only !== false
    return {
      ready: true,
      modeLabel: readOnly ? 'Read-only' : 'Staged edits enabled',
      toggleLabel: readOnly ? 'Enable staged edits' : 'Switch to read-only',
      text: `Connected to ChatGPT via MCP Code Gateway · project ${project.name}`,
      actionLabel: 'Connections',
    }
  }
  if (zeroFriction?.state === 'connecting' || zeroFriction?.state === 'reconnecting') {
    return {
      ready: false,
      modeLabel: null,
      toggleLabel: null,
      text: 'Connecting to MCP Code Gateway…',
      actionLabel: 'Open Connections',
    }
  }
  if (zeroFriction?.state === 'connected' && project && zeroFriction.project_id !== project.id) {
    return {
      ready: false,
      modeLabel: null,
      toggleLabel: null,
      text: `Connected project: ${zeroFriction.project_name ?? String(zeroFriction.project_id ?? '')}; switch back to send`,
      actionLabel: 'Open Connections',
    }
  }
  if (zeroFriction?.state === 'error' && zeroFriction.error) {
    return {
      ready: false,
      modeLabel: null,
      toggleLabel: null,
      text: `MCP Code Gateway error: ${zeroFriction.error}`,
      actionLabel: 'Open Connections',
    }
  }
  return {
    ready: false,
    modeLabel: null,
    toggleLabel: null,
    text: 'Connect to ChatGPT in Settings → Connections to send messages via MCP',
    actionLabel: 'Open Connections',
  }
}
