import { invoke } from '@tauri-apps/api/core'

export interface Project {
  id: number
  name: string
  root: string
  active: number
  can_read: number
  can_edit: number
  can_delete: number
  can_build: number
  python_interpreter: string | null
}

export interface Change {
  id: number
  project_id: number
  kind: string
  path: string
  destination: string | null
  status: string
  command_id?: string | null
  added_lines?: number
  removed_lines?: number
  created_at: string
  decided_at: string | null
}

export interface Task {
  id: number
  project_id: number
  task_key: string
  status: string
  output: string
  exit_code: number | null
  created_at: string
  decided_at: string | null
}

export interface Event {
  id: number
  project_id: number | null
  kind: string
  detail: string
  created_at: string
}

export interface ServerStatus {
  state: 'stopped' | 'starting' | 'running' | 'error'
  port: number | null
  endpoint: string | null
  client_seen: boolean
  error: string | null
}

export interface Snapshot {
  version: string
  server: ServerStatus
  projects: Project[]
  changes: Change[]
  tasks: Task[]
  events: Event[]
  summary?: {
    projects: number
    completed_tasks: number
    pending_tasks: number
    applied_changes: number
    pending_changes: number
    messages_sent?: number
    active_days?: number
    activity_days: { date: string; count: number }[]
    calendar_days?: { date: string; count: number }[]
  }
}

export interface TunnelConfig {
  executable: string
  profile: string
  auto_start_mcp: boolean
  auto_start_tunnel: boolean
  reconnect: boolean
  mcp_port: number
}

export interface TunnelInstallProgress {
  active: boolean
  phase: 'idle' | 'downloading' | 'verifying' | 'extracting' | 'ready' | 'error'
  downloaded_bytes: number
  total_bytes: number | null
  attempt: number
  max_attempts: number
  version: string
  message: string | null
}

export interface TunnelStatus {
  config: TunnelConfig
  state: 'stopped' | 'starting' | 'connected' | 'process_running' | 'error'
  ready: boolean
  credential_present: boolean
  credential_source?: 'environment' | 'secure_store' | 'none'
  executable_found: boolean
  official_executable_verified?: boolean
  detected_executable: string | null
  profile_found: boolean
  profile_mcp_url: string | null
  profile_url_matches_mcp: boolean | null
  profile_issue: string | null
  error: string | null
  logs: string[]
  install?: TunnelInstallProgress
}

export function formatTunnelInstallProgress(progress?: TunnelInstallProgress | null): string | null {
  if (!progress || progress.phase === 'idle' || progress.phase === 'ready') return null
  const attemptSuffix = progress.attempt > 1 ? ` (attempt ${progress.attempt}/${progress.max_attempts})` : ''
  if (progress.phase === 'downloading') {
    const versionLabel = progress.version ? `v${progress.version}` : 'official client'
    if (progress.downloaded_bytes > 0) {
      const downloadedMb = (progress.downloaded_bytes / (1024 * 1024)).toFixed(1)
      if (progress.total_bytes && progress.total_bytes > 0) {
        const totalMb = (progress.total_bytes / (1024 * 1024)).toFixed(1)
        return `Downloading ${versionLabel} (${downloadedMb} / ${totalMb} MB)…${attemptSuffix}`
      }
      return `Downloading ${versionLabel} (${downloadedMb} MB)…${attemptSuffix}`
    }
    return `Downloading ${versionLabel}…${attemptSuffix}`
  }
  if (progress.phase === 'verifying') {
    return progress.message ?? 'Verifying SHA-256 integrity…'
  }
  if (progress.phase === 'extracting') {
    return progress.message ?? 'Extracting official bundle…'
  }
  if (progress.phase === 'error') {
    return progress.message ?? 'Official tunnel client download failed.'
  }
  return null
}

export interface TunnelStepState {
  isInstalling: boolean
  installError: string | null
  downloadButtonLabel: string
  canStartDownload: boolean
  nextStep: 'mcp' | 'binary' | 'profile' | 'key' | 'ready'
  statusSummary: string
}

export function deriveTunnelStepState(input: {
  tunnel: TunnelStatus | null
  tunnelInstalling: boolean
  tunnelInstallError: string | null
  mcpRunning: boolean
}): TunnelStepState {
  const { tunnel, tunnelInstalling, tunnelInstallError, mcpRunning } = input
  const exeOk = Boolean(tunnel?.executable_found)
  const profileOk = Boolean(tunnel?.profile_found) && tunnel?.profile_url_matches_mcp !== false
  const credentialOk = Boolean(tunnel?.credential_present)
  const isInstalling = tunnelInstalling || Boolean(tunnel?.install?.active)
  const installError =
    isInstalling || exeOk
      ? null
      : (tunnelInstallError ?? (tunnel?.install?.phase === 'error' ? tunnel.install.message : null))

  const downloadButtonLabel = isInstalling
    ? (tunnel?.install?.phase === 'verifying'
        ? 'Verifying…'
        : tunnel?.install?.phase === 'extracting'
          ? 'Extracting…'
          : 'Downloading…')
    : installError
      ? 'Retry download'
      : 'Download official client'

  const nextStep: TunnelStepState['nextStep'] = !mcpRunning
    ? 'mcp'
    : !exeOk
      ? 'binary'
      : !profileOk
        ? 'profile'
        : !credentialOk
          ? 'key'
          : 'ready'

  const statusSummary = !exeOk
    ? 'Download the official OpenAI tunnel-client.exe (Apache 2.0, SHA-256 verified) or choose an existing file. An existing mcp-code profile is still required.'
    : !profileOk
      ? 'tunnel-client.exe is ready, but an existing valid "mcp-code" profile is still required before connecting.'
      : !credentialOk
        ? 'Open OpenAI Tunnels, copy your Runtime API Key, and paste it below.'
        : 'Ready to test and start Secure Tunnel.'

  return {
    isInstalling,
    installError,
    downloadButtonLabel,
    canStartDownload: !isInstalling && !exeOk,
    nextStep,
    statusSummary,
  }
}

export interface TunnelProfileActionState {
  status: 'idle' | 'creating' | 'success' | 'conflict' | 'error'
  message: string | null
}

export function validateTunnelIdFormat(raw: string): string | null {
  if (!raw) return 'Enter a Tunnel ID from OpenAI Platform Tunnels.'
  if (raw.length > 64 || /\s/.test(raw) || /[\u0000-\u001f\u007f]/.test(raw)) {
    return 'Tunnel ID must not contain spaces or control characters.'
  }
  if (!/^tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}$/.test(raw)) {
    return 'Tunnel ID must match tunnel_<32 lowercase chars> or tunnel_<ns>_<32 lowercase chars>.'
  }
  return null
}

export function deriveTunnelProfileActionState(input: {
  tunnel: TunnelStatus | null
  mcpRunning: boolean
  tunnelIdDraft: string
  profileState: TunnelProfileActionState
}): {
  canCreate: boolean
  isCreating: boolean
  buttonLabel: string
  validationError: string | null
  ready: boolean
} {
  const { tunnel, mcpRunning, tunnelIdDraft, profileState } = input
  const officialVerified = Boolean(tunnel?.official_executable_verified)
  const credentialOk = Boolean(tunnel?.credential_present)
  const profileOk = Boolean(tunnel?.profile_found) && tunnel?.profile_url_matches_mcp !== false
  const isCreating = profileState.status === 'creating'
  const validationError = tunnelIdDraft.length > 0 ? validateTunnelIdFormat(tunnelIdDraft) : null
  const canCreate =
    mcpRunning &&
    officialVerified &&
    credentialOk &&
    !profileOk &&
    !isCreating &&
    validateTunnelIdFormat(tunnelIdDraft) === null

  return {
    canCreate,
    isCreating,
    buttonLabel: isCreating ? 'Creating profile…' : 'Create mcp-code profile',
    validationError,
    ready: Boolean(tunnel?.executable_found) && profileOk,
  }
}

export type TunnelDiagnoseCategory =
  | 'ok'
  | 'missing_executable'
  | 'profile_issue'
  | 'auth_error'
  | 'local_mcp_unavailable'
  | 'timeout'
  | 'error'

export interface TunnelDiagnoseResult {
  ok: boolean
  category: TunnelDiagnoseCategory
  summary: string
  next_step: string
  details: string
  exit_code: number | null
}

export interface ZeroFrictionStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'
  project_id: number | null
  project_name: string | null
  project_root: string | null
  pairing_code: string | null
  pairing_expires_in: number | null
  mcp_url: string
  error: string | null
  read_only: boolean
}

export interface AppUpdateInfo {
  checked: boolean
  update_available: boolean
  major_update?: boolean
  current_version: string
  latest_version: string | null
  download_url: string | null
  release_url: string
  prerelease: boolean
  error: string | null
}

export type BackendValue = string | number | boolean | null | readonly BackendValue[] | { readonly [key: string]: BackendValue }
export type BackendParams = { readonly [key: string]: BackendValue }

export function addedProjectId(value: unknown): number | null {
  if (value === null || typeof value !== 'object' || !('id' in value)) return null
  const id = value.id
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null
}

export function call<T>(method: string, params: BackendParams = {}): Promise<T> {
  return invoke<T>('backend_call', { method, params })
}
