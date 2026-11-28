import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  describeZeroFrictionBridgeBar,
  isBridgeWaitTimedOut,
  isZeroFrictionReadyForProject,
} from '../src/aurora/mcpBridgeState.ts'

test('ZF connected + pairing null enables MCP send and shows Gateway status', () => {
  const zf = {
    state: 'connected',
    project_id: 7,
    project_name: 'DemoRepo',
    project_root: 'D:\\DemoRepo',
    pairing_code: null,
    pairing_expires_in: null,
    mcp_url: 'https://mcp-code-gateway.axooff.workers.dev/mcp',
    error: null,
    read_only: true,
  }
  assert.equal(isZeroFrictionReadyForProject(zf, 7), true)
  const bar = describeZeroFrictionBridgeBar(zf, { id: 7, name: 'DemoRepo' })
  assert.equal(bar.ready, true)
  assert.equal(bar.modeLabel, 'Read-only')
  assert.equal(bar.toggleLabel, 'Enable staged edits')
  assert.match(bar.text, /Connected to ChatGPT via MCP Code Gateway/)
  assert.match(bar.text, /DemoRepo/)

  const stagedBar = describeZeroFrictionBridgeBar({ ...zf, read_only: false }, { id: 7, name: 'DemoRepo' })
  assert.equal(stagedBar.ready, true)
  assert.equal(stagedBar.modeLabel, 'Staged edits enabled')
  assert.equal(stagedBar.toggleLabel, 'Switch to read-only')
})

test('ZF disconnected, connecting, error, or mismatched project disables send with Settings -> Connections CTA', () => {
  const disconnected = {
    state: 'disconnected',
    project_id: null,
    project_name: null,
    project_root: null,
    pairing_code: null,
    pairing_expires_in: null,
    mcp_url: 'https://mcp-code-gateway.axooff.workers.dev/mcp',
    error: null,
    read_only: true,
  }
  assert.equal(isZeroFrictionReadyForProject(disconnected, 7), false)
  const discBar = describeZeroFrictionBridgeBar(disconnected, { id: 7, name: 'DemoRepo' })
  assert.equal(discBar.ready, false)
  assert.match(discBar.text, /Settings → Connections/)
  assert.equal(discBar.actionLabel, 'Open Connections')

  const connecting = { ...disconnected, state: 'connecting', project_id: 7 }
  assert.equal(isZeroFrictionReadyForProject(connecting, 7), false)
  assert.match(describeZeroFrictionBridgeBar(connecting, { id: 7, name: 'DemoRepo' }).text, /Connecting/)

  const otherProject = { ...disconnected, state: 'connected', project_id: 99, project_name: 'OtherRepo' }
  assert.equal(isZeroFrictionReadyForProject(otherProject, 7), false)
  assert.equal(
    describeZeroFrictionBridgeBar(otherProject, { id: 7, name: 'DemoRepo' }).text,
    'Connected project: OtherRepo; switch back to send',
  )
})

test('command with pairing_id null still tracks waiting status and 45s timeout', () => {
  const now = Date.UTC(2026, 10, 28, 15, 0, 0)
  const freshWaiting = {
    id: 'cmd_zf_1',
    project_id: 7,
    pairing_id: null,
    text: 'Check README.md',
    status: 'waiting',
    widget_detail: null,
    created_at: '2026-11-28 14:59:30',
    updated_at: '2026-11-28 14:59:30',
  }
  assert.equal(isBridgeWaitTimedOut(freshWaiting, now), false)

  const timedOutWaiting = {
    ...freshWaiting,
    updated_at: '2026-11-28 14:59:00',
  }
  assert.equal(isBridgeWaitTimedOut(timedOutWaiting, now), true)

  const completed = {
    ...timedOutWaiting,
    status: 'completed',
  }
  assert.equal(isBridgeWaitTimedOut(completed, now), false)
})

test('ConversationView and bridge state contain no legacy Connect to Mico widget or pairing code UI', () => {
  const viewSource = readFileSync(new URL('../src/aurora/ConversationView.tsx', import.meta.url), 'utf8')
  const stateSource = readFileSync(new URL('../src/aurora/mcpBridgeState.ts', import.meta.url), 'utf8')
  for (const src of [viewSource, stateSource]) {
    assert.equal(src.includes('Connect to Mico'), false)
    assert.equal(src.includes('Pairing code:'), false)
    assert.equal(src.includes('Connect ChatGPT widget'), false)
  }
})
