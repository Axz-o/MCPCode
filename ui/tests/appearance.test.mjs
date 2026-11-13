import assert from 'node:assert/strict'
import test from 'node:test'
import { appearanceKey, defaultAppearance, loadAppearance, saveAppearance } from '../src/appearance.ts'
import { contrastText, getProjectAppearance, loadProjectAppearances, projectAppearanceKey, saveProjectAppearances } from '../src/projectAppearance.ts'

function storage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
}

test('appearance preferences migrate valid legacy values and reject invalid options', () => {
  const legacy = storage({ 'mcp-code.theme': 'dark', 'liquid.motionOff': '1' })
  assert.deepEqual(loadAppearance(legacy), { ...defaultAppearance, theme: 'dark', reducedMotion: true })
  const malformed = storage({ [appearanceKey]: JSON.stringify({ style: 'unknown', theme: 'light', density: 'huge', reducedMotion: false, botAvatar: false }) })
  assert.deepEqual(loadAppearance(malformed), { ...defaultAppearance, theme: 'light', botAvatar: false })
})

test('style, theme and other settings survive a storage round trip independently', () => {
  const memory = storage()
  const chosen = { ...defaultAppearance, style: 'liquid', theme: 'dark', density: 'compact', defaultProjectColor: 'teal' }
  saveAppearance(chosen, memory)
  assert.deepEqual(loadAppearance(memory), chosen)
})

test('project appearance follows stable ID and root, not display name', () => {
  const memory = storage()
  const entries = { '42': { root: 'D:\\Work\\MCPCode', color: 'rose', icon: 'code', customAccent: '#d18287' } }
  saveProjectAppearances(entries, memory)
  assert.ok(memory.getItem(projectAppearanceKey))
  const loaded = loadProjectAppearances(memory)
  assert.equal(getProjectAppearance({ id: 42, name: 'Renamed', root: 'D:\\Work\\MCPCode' }, loaded, defaultAppearance).icon, 'code')
  assert.equal(getProjectAppearance({ id: 42, name: 'Other', root: 'D:\\Other' }, loaded, defaultAppearance).palette.id, defaultAppearance.defaultProjectColor)
})

test('custom accent validates hex and chooses readable foreground', () => {
  assert.equal(contrastText('#ffffff'), '#202329')
  assert.equal(contrastText('#111111'), '#ffffff')
  const invalid = { '1': { root: 'x', customAccent: 'red' } }
  assert.equal(getProjectAppearance({ id: 1, root: 'x' }, invalid, defaultAppearance).customAccent, undefined)
})

test('stored project appearance validates fields and keeps data keys inert', () => {
  const entries = Object.create(null)
  entries['1'] = { root: 'D:\\Work', color: 'neon', icon: 'code', customAccent: 12 }
  entries['2'] = { root: 42, color: 'rose' }
  Object.defineProperty(entries, '__proto__', { value: { root: 'D:\\Other', color: 'rose' }, enumerable: true })
  const loaded = loadProjectAppearances(storage({ [projectAppearanceKey]: JSON.stringify(entries) }))
  assert.deepEqual(loaded['1'], { root: 'D:\\Work', icon: 'code' })
  assert.equal(Object.hasOwn(loaded, '2'), false)
  assert.equal(Object.hasOwn(loaded, '__proto__'), true)
  assert.equal(Object.getPrototypeOf(loaded), Object.prototype)
})
