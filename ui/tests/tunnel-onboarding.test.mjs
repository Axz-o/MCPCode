import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deriveTunnelProfileActionState,
  deriveTunnelStepState,
  formatTunnelInstallProgress,
  validateTunnelIdFormat,
} from '../src/api.ts'

test('formatTunnelInstallProgress returns null when idle, ready, or absent', () => {
  assert.equal(formatTunnelInstallProgress(null), null)
  assert.equal(formatTunnelInstallProgress(undefined), null)
  assert.equal(
    formatTunnelInstallProgress({
      active: false,
      phase: 'idle',
      downloaded_bytes: 0,
      total_bytes: null,
      attempt: 0,
      max_attempts: 2,
      version: '0.0.21',
      message: null,
    }),
    null,
  )
  assert.equal(
    formatTunnelInstallProgress({
      active: false,
      phase: 'ready',
      downloaded_bytes: 29683613,
      total_bytes: 29683613,
      attempt: 1,
      max_attempts: 2,
      version: '0.0.21',
      message: null,
    }),
    null,
  )
})

test('formatTunnelInstallProgress formats download bytes, retry attempt, verification, extraction, and error', () => {
  assert.equal(
    formatTunnelInstallProgress({
      active: true,
      phase: 'downloading',
      downloaded_bytes: 0,
      total_bytes: null,
      attempt: 1,
      max_attempts: 2,
      version: '0.0.21',
      message: null,
    }),
    'Downloading v0.0.21…',
  )
  assert.equal(
    formatTunnelInstallProgress({
      active: true,
      phase: 'downloading',
      downloaded_bytes: Math.round(12.4 * 1024 * 1024),
      total_bytes: Math.round(28.3 * 1024 * 1024),
      attempt: 2,
      max_attempts: 2,
      version: '0.0.21',
      message: null,
    }),
    'Downloading v0.0.21 (12.4 / 28.3 MB)… (attempt 2/2)',
  )
  assert.equal(
    formatTunnelInstallProgress({
      active: true,
      phase: 'verifying',
      downloaded_bytes: 29683613,
      total_bytes: 29683613,
      attempt: 1,
      max_attempts: 2,
      version: '0.0.21',
      message: 'Verifying archive SHA-256…',
    }),
    'Verifying archive SHA-256…',
  )
  assert.equal(
    formatTunnelInstallProgress({
      active: true,
      phase: 'extracting',
      downloaded_bytes: 29683613,
      total_bytes: 29683613,
      attempt: 1,
      max_attempts: 2,
      version: '0.0.21',
      message: null,
    }),
    'Extracting official bundle…',
  )
  assert.equal(
    formatTunnelInstallProgress({
      active: false,
      phase: 'error',
      downloaded_bytes: 0,
      total_bytes: null,
      attempt: 2,
      max_attempts: 2,
      version: '0.0.21',
      message: 'Network timeout',
    }),
    'Network timeout',
  )
})

function baseTunnel(overrides = {}) {
  return {
    config: {
      executable: '',
      profile: 'mcp-code',
      auto_start_mcp: false,
      auto_start_tunnel: false,
      reconnect: false,
      mcp_port: 8765,
    },
    state: 'stopped',
    ready: false,
    credential_present: false,
    executable_found: false,
    detected_executable: null,
    profile_found: false,
    profile_mcp_url: null,
    profile_url_matches_mcp: null,
    profile_issue: null,
    error: null,
    logs: [],
    ...overrides,
  }
}

test('deriveTunnelStepState blocks concurrent downloads while installing', () => {
  const state = deriveTunnelStepState({
    tunnel: baseTunnel({
      install: {
        active: true,
        phase: 'downloading',
        downloaded_bytes: 1024,
        total_bytes: 4096,
        attempt: 1,
        max_attempts: 2,
        version: '0.0.21',
        message: null,
      },
    }),
    tunnelInstalling: true,
    tunnelInstallError: null,
    mcpRunning: true,
  })
  assert.equal(state.isInstalling, true)
  assert.equal(state.canStartDownload, false)
  assert.equal(state.downloadButtonLabel, 'Downloading…')
})

test('deriveTunnelStepState surfaces Retry download on error and clears error on success', () => {
  const errState = deriveTunnelStepState({
    tunnel: baseTunnel({
      install: {
        active: false,
        phase: 'error',
        downloaded_bytes: 0,
        total_bytes: null,
        attempt: 2,
        max_attempts: 2,
        version: '0.0.21',
        message: 'Network timeout',
      },
    }),
    tunnelInstalling: false,
    tunnelInstallError: 'Network timeout',
    mcpRunning: true,
  })
  assert.equal(errState.installError, 'Network timeout')
  assert.equal(errState.downloadButtonLabel, 'Retry download')
  assert.equal(errState.canStartDownload, true)

  // After binary succeeds, error is cleared and nextStep advances to profile (not ready!)
  const afterBinary = deriveTunnelStepState({
    tunnel: baseTunnel({
      executable_found: true,
      profile_found: false,
      install: {
        active: false,
        phase: 'ready',
        downloaded_bytes: 100,
        total_bytes: 100,
        attempt: 1,
        max_attempts: 2,
        version: '0.0.21',
        message: null,
      },
    }),
    tunnelInstalling: false,
    tunnelInstallError: 'stale error',
    mcpRunning: true,
  })
  assert.equal(afterBinary.installError, null)
  assert.equal(afterBinary.nextStep, 'profile')
  assert.match(afterBinary.statusSummary, /profile/i)
  assert.doesNotMatch(afterBinary.statusSummary, /Ready to test and start/i)
})

test('validateTunnelIdFormat validates standard and namespaced IDs and rejects invalid input', () => {
  assert.equal(validateTunnelIdFormat('tunnel_0123456789abcdef0123456789abcdef'), null)
  assert.equal(validateTunnelIdFormat('tunnel_org1_0123456789abcdef0123456789abcdef'), null)
  assert.notEqual(validateTunnelIdFormat(''), null)
  assert.notEqual(validateTunnelIdFormat('tunnel_short'), null)
  assert.notEqual(validateTunnelIdFormat(' tunnel_0123456789abcdef0123456789abcdef'), null)
  assert.notEqual(validateTunnelIdFormat('tunnel_0123456789abcdef0123456789abcde\n'), null)
})

test('deriveTunnelProfileActionState locks double click and reaches ready only after refreshed profile', () => {
  const validId = 'tunnel_0123456789abcdef0123456789abcdef'
  const creating = deriveTunnelProfileActionState({
    tunnel: baseTunnel({
      executable_found: true,
      official_executable_verified: true,
      credential_present: true,
      profile_found: false,
    }),
    mcpRunning: true,
    tunnelIdDraft: validId,
    profileState: { status: 'creating', message: null },
  })
  assert.equal(creating.isCreating, true)
  assert.equal(creating.canCreate, false)
  assert.equal(creating.ready, false)

  // Even if profileState says success, ready stays false until refreshed tunnel confirms profile_found
  const successUnrefreshed = deriveTunnelProfileActionState({
    tunnel: baseTunnel({
      executable_found: true,
      official_executable_verified: true,
      credential_present: true,
      profile_found: false,
    }),
    mcpRunning: true,
    tunnelIdDraft: validId,
    profileState: { status: 'success', message: 'created' },
  })
  assert.equal(successUnrefreshed.ready, false)

  const refreshed = deriveTunnelProfileActionState({
    tunnel: baseTunnel({
      executable_found: true,
      official_executable_verified: true,
      credential_present: true,
      profile_found: true,
      profile_url_matches_mcp: true,
    }),
    mcpRunning: true,
    tunnelIdDraft: '',
    profileState: { status: 'success', message: 'created' },
  })
  assert.equal(refreshed.ready, true)

  const conflict = deriveTunnelProfileActionState({
    tunnel: baseTunnel({
      executable_found: true,
      official_executable_verified: true,
      credential_present: true,
      profile_found: false,
    }),
    mcpRunning: true,
    tunnelIdDraft: validId,
    profileState: { status: 'conflict', message: 'Profile conflict' },
  })
  assert.equal(conflict.ready, false)
  assert.equal(conflict.canCreate, true)
})
