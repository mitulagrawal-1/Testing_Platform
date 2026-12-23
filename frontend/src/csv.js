/** Parses CSV text (RFC 4180: quoted fields, "" escapes, newlines inside quotes) into rows of strings. */
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const s = text.replace(/^﻿/, '') // Excel adds a BOM
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

/** How headers are compared: "Bug link", "bug_link" and "BugLink" are the same column. */
export const csvKey = (header) => header.trim().toLowerCase().replace(/[\s_-]+/g, '')

/** One CSV line, quoting the cells that need it. */
export const csvLine = (cells) => cells.map((c) => (/[",\r\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(',')

/** Headers in the file that aren't one of `keys`. */
export const unknownHeaders = (text, keys) => (parseCsv(text)[0] || []).map((h) => h.trim()).filter((h) => h && !keys.includes(csvKey(h)))

/** CSV rows as objects keyed by the header, lowercased with spaces removed ("Bug link" -> "buglink"). */
export function csvRecords(text) {
  const [head = [], ...body] = parseCsv(text)
  const keys = head.map(csvKey)
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])))
}
