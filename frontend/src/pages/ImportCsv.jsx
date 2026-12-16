import { useState } from 'react'
import { api, PRIORITIES, RESULT_LABELS } from '../api.js'
import { csvRecords } from '../csv.js'
import { Field, Modal, useToast } from '../ui/ui.jsx'

/**
 * Picks a CSV file, turns each record into a request row with `toRow` (which returns a string to
 * reject that line), and posts all rows in one call. The server saves all rows or none.
 */
function CsvImport({ title, columns, template, fileName, toRow, endpoint, summary, onClose, onDone }) {
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)

  const pick = async (file) => {
    if (!file) return
    const out = []
    const errs = []
    csvRecords(await file.text()).forEach((rec, i) => {
      const r = toRow(rec)
      if (typeof r === 'string') errs.push(`Row ${i + 2}: ${r}`) // row 1 is the header
      else out.push(r)
    })
    setRows(out)
    setErrors(errs)
  }

  const run = async () => {
    setBusy(true)
    try {
      const res = await api(endpoint, { method: 'POST', body: { rows } })
      toast(summary(res))
      onDone()
    } catch (e) { setErrors([e.message]) } finally { setBusy(false) }
  }

  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([template], { type: 'text/csv' }))
    a.download = fileName
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Modal title={title} onClose={onClose} wide footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={busy || !rows?.length || errors.length > 0} onClick={run}>
          {busy ? 'Importing…' : rows?.length ? `Import ${rows.length} row${rows.length === 1 ? '' : 's'}` : 'Import'}
        </button>
      </>
    }>
      <div className="stack">
        <div className="small muted">
          Columns (first row is the header, order doesn't matter): {columns}{' '}
          <button type="button" className="btn btn-sm btn-ghost" onClick={download}>Download template</button>
        </div>
        <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files[0])} /></Field>
        {rows && !errors.length && <div className="banner banner-info">{rows.length} row{rows.length === 1 ? '' : 's'} ready to import.</div>}
        {errors.length > 0 && (
          <div className="error-box">
            {errors.slice(0, 15).map((e) => <div key={e}>{e}</div>)}
            {errors.length > 15 && <div>…and {errors.length - 15} more</div>}
          </div>
        )}
      </div>
    </Modal>
  )
}

const lines = (s) => (s ? s.split(/\r?\n/).map((x) => x.replace(/^\s*\d+[.)]\s*/, '').trim()) : [])

export function ImportCases({ project, onClose, onDone }) {
  const toRow = (r) => {
    if (!r.title) return 'title is empty'
    const priority = r.priority ? r.priority.toUpperCase() : null
    if (priority && !PRIORITIES.includes(priority)) return `priority must be one of ${PRIORITIES.join(', ')}`
    const actions = lines(r.steps)
    const expected = lines(r.expected)
    const steps = Array.from({ length: Math.max(actions.length, expected.length) }, (_, i) => ({ action: actions[i] || '', expected: expected[i] || '' }))
    return {
      module: r.module || null, title: r.title, preconditions: r.preconditions || null, steps, priority,
      type: r.type || null, tags: r.tags ? r.tags.split(/[,;]/).map((t) => t.trim()).filter(Boolean) : [],
    }
  }
  return (
    <CsvImport title={`Import test cases into ${project.key}`} onClose={onClose} onDone={onDone}
               endpoint={`/api/projects/${project.id}/cases/import`} toRow={toRow} fileName="test-cases.csv"
               columns={<><b>Title</b> (required), Module (e.g. "Checkout / Payment", created if missing), Preconditions, Steps and Expected (one per line, matched by line), Priority, Type, Tags (comma separated).</>}
               template={'Module,Title,Preconditions,Steps,Expected,Priority,Type,Tags\n"Checkout / Payment","Pay with a saved card","User has a saved card","Open cart\nClick Pay","Cart opens\nOrder is confirmed",HIGH,Functional,"smoke,payments"\n'}
               summary={(r) => `${r.created} cases imported${r.modulesCreated ? `, ${r.modulesCreated} modules created` : ''}`} />
  )
}

// Accepts PASSED / Passed / pass / Pass etc.
const RESULT_BY_NAME = Object.fromEntries(Object.entries(RESULT_LABELS).flatMap(([k, v]) => [[k.toLowerCase(), k], [v.toLowerCase(), k]]))
Object.assign(RESULT_BY_NAME, { pass: 'PASSED', fail: 'FAILED', skip: 'SKIPPED' })

export function ImportRuns({ project, onClose, onDone }) {
  const toRow = (r) => {
    if (!r.run) return 'run is empty'
    if (!r.case) return 'case is empty'
    const result = RESULT_BY_NAME[(r.result || '').toLowerCase()]
    if (!result || result === 'UNTESTED') return `result "${r.result}" is not one of Passed, Failed, Blocked, Skipped, Retest`
    let executedAt = null
    if (r.executedat) {
      const d = new Date(r.executedat)
      if (Number.isNaN(d.getTime())) return `executed at "${r.executedat}" is not a date (use e.g. 2026-03-14 or 2026-03-14 15:30)`
      executedAt = d.toISOString()
    }
    return {
      run: r.run, build: r.build || null, caseKey: r.case, result, comment: r.comment || null,
      bugLink: r.buglink || null, os: r.os || null, browser: r.browser || null, executedBy: r.executedby || null, executedAt,
    }
  }
  return (
    <CsvImport title={`Import past runs into ${project.key}`} onClose={onClose} onDone={onDone}
               endpoint={`/api/projects/${project.id}/runs/import`} toRow={toRow} fileName="past-runs.csv"
               columns={<><b>Run</b> (rows with the same name form one run), <b>Case</b> (its ID, e.g. {project.key}-12), <b>Result</b>, Comment, Bug link, OS, Browser, Build, Executed by (a member's email; you if empty), Executed at. Each run is imported as completed.</>}
               template={`Run,Build,Case,Result,Comment,Bug link,OS,Browser,Executed by,Executed at\n"Release 1.0 regression",1.0.0,${project.key}-1,Passed,,,Windows 11,Chrome,,2026-03-14 10:30\n"Release 1.0 regression",1.0.0,${project.key}-2,Failed,"Step 2 shows an error",https://jira.example.com/BUG-1,Windows 11,Chrome,,2026-03-14 11:00\n`}
               summary={(r) => `${r.runs} run${r.runs === 1 ? '' : 's'} imported with ${r.results} results`} />
  )
}
