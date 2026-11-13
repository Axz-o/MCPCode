import assert from 'node:assert/strict'
import test from 'node:test'
import { addedProjectId } from '../src/api.ts'

test('new project response accepts only a positive safe integer ID', () => {
  assert.equal(addedProjectId({ id: 42, name: 'Project' }), 42)
  for (const value of [null, {}, [], { id: '42' }, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: Infinity }, { id: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.equal(addedProjectId(value), null)
  }
})
