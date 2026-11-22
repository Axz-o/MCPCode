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

export interface TunnelStatus {
  config: TunnelConfig
  state: 'stopped' | 'starting' | 'connected' | 'process_running' | 'error'
  ready: boolean
  credential_present: boolean
  credential_source?: 'environment' | 'secure_store' | 'none'
  executable_found: boolean
  detected_executable: string | null
  profile_found: boolean
  profile_mcp_url: string | null
  profile_url_matches_mcp: boolean | null
  profile_issue: string | null
  error: string | null
  logs: string[]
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
