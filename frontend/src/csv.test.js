// Run with: node --test src/csv.test.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { csvRecords, parseCsv } from './csv.js'

test('quotes, escaped quotes, embedded newlines and CRLF', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']])
})

test('BOM, header normalisation and missing cells', () => {
  assert.deepEqual(csvRecords('﻿Title,Bug link\nLogin works'), [{ title: 'Login works', buglink: '' }])
})
