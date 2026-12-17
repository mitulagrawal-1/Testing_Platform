// Run with: node --test src/sort.test.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { sortRows } from './sort.js'

test('IDs sort by number, empty values stay last both ways, input is untouched', () => {
  const rows = ['APP-10', null, 'APP-9']
  assert.deepEqual(sortRows(rows, (r) => r, 1), ['APP-9', 'APP-10', null])
  assert.deepEqual(sortRows(rows, (r) => r, -1), ['APP-10', 'APP-9', null])
  assert.deepEqual(rows, ['APP-10', null, 'APP-9'])
})
