// Run with: node --test src/csv.test.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { csvLine, csvRecords, parseCsv, unknownHeaders } from './csv.js'

test('quotes, escaped quotes, embedded newlines and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']])
})

test('BOM, header normalisation and missing cells', () => {
  assert.deepEqual(csvRecords('﻿Title,Bug link\nLogin works'), [{ title: 'Login works', buglink: '' }])
})

test('written lines read back the same, and unknown headers are reported', () => {
  const cells = ['Jira ID', 'a, "b"', 'two\nlines']
  assert.deepEqual(parseCsv(csvLine(cells)), [cells])
  assert.deepEqual(unknownHeaders('Title,jira_id,Sprint,\nx,y,z,', ['title', 'jiraid']), ['Sprint'])
})
