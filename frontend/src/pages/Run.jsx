import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, prefetch, refresh, useApi, BROWSER_OPTIONS, OS_OPTIONS, envText, fmtDate, fmtDateTime, pct, RESULTS, RESULT_KEYS, RESULT_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import {
  Avatar, AvatarStack, DefectPill, Drawer, Empty, ErrorBox, Field, Icon, Menu, Modal, PriorityTag, ProgressBar, ResultPill, Ring,
  RunKind, RunStatus, Segmented, Skeleton, Spinner, TagChip, useConfirm, useToast,
} from '../ui/ui.jsx'
import { StepsView } from './CasesTab.jsx'
import { DefectChips, LogDefect } from './Defects.jsx'

export default function Run() {
  const { rid } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data, error, reload, setData } = useApi(`/api/runs/${rid}`)
  // The latest run data, for callbacks that fire after an async save.
  const dataRef = useRef(data)
  dataRef.current = data

  const [tab, setTab] = useState('cases')
  const [scope, setScope] = useState('all')
  const [resultF, setResultF] = useState('')
  const [personF, setPersonF] = useState('')
  const [moduleF, setModuleF] = useState('')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState(new Set())
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)

  useCrumbs(data ? [
    { label: 'Projects', to: '/projects' },
    { label: data.run.projectName, to: `/projects/${data.run.projectId}/runs` },
    { label: data.run.name },
  ] : [{ label: 'Projects', to: '/projects' }, { label: '…' }])

  // After results are saved, refresh the run (and the lists that show its progress) once things go quiet,
  // instead of after every single save.
  const quiet = useRef(null)
  const syncSoon = useCallback(() => {
    clearTimeout(quiet.current)
    quiet.current = setTimeout(() => {
      reload()
      refresh('/api/me/dashboard')
      refresh('/api/projects')
    }, 1500)
  }, [reload])
  useEffect(() => () => clearTimeout(quiet.current), [])

  const itemId = params.get('item') ? Number(params.get('item')) : null
  const assigning = params.get('assign') === '1'
  const setParam = (k, v) => setParams((p) => { const n = new URLSearchParams(p); v == null ? n.delete(k) : n.set(k, v); return n })

  // Default to "My cases" when I have some.
  const defaulted = useRef(false)
  useEffect(() => {
    if (data && !defaulted.current) {
      defaulted.current = true
      if (data.items.some((i) => i.assignee?.id === user.id)) setScope('mine')
    }
  }, [data, user.id])

  const items = useMemo(() => (data?.items || []).filter((i) =>
    (scope === 'all' || i.assignee?.id === user.id)
    && (!resultF || i.result === resultF)
    && (!personF || (personF === 'none' ? !i.assignee : String(i.assignee?.id) === personF))
    && (!moduleF || String(i.moduleId) === moduleF)
    && (!q || `${i.caseKey} ${i.title}`.toLowerCase().includes(q.toLowerCase()))), [data, scope, resultF, personF, moduleF, q, user.id])

  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (!data) return <div className="card"><Skeleton rows={8} /></div>

  const { run, permissions: can } = data
  const mine = run.mine
  const defectsByItem = {}
  for (const d of data.defects || []) (defectsByItem[d.itemId] ||= []).push(d)
  const act = async (path, msg, opts = {}) => {
    try {
      setData(await api(path, { method: 'POST', ...opts }))
      toast(msg)
      refresh('/api/me/dashboard')
      refresh('/api/projects')
    } catch (e) { toast(e.message, 'error') }
  }
  const allSel = items.length > 0 && items.every((i) => selected.has(i.id))
  const done = run.counts.total - run.counts.untested
  // "Start testing" opens the first case still needing a result: mine first, then anyone's.
  const isOpen = (i) => i.result === 'UNTESTED' || i.result === 'RETEST'
  const firstOpen = data.items.find((i) => isOpen(i) && i.assignee?.id === user.id) || data.items.find(isOpen)
  const startTesting = () => {
    if (!firstOpen) return
    if (firstOpen.assignee?.id !== user.id && scope === 'mine') setScope('all')
    setParam('item', firstOpen.id)
  }
  // The last case in the list was saved: close the drawer, and offer to close the run once every case has a result.
  const finish = async (saved) => {
    setParam('item', null)
    if (saved?.runStatus === 'COMPLETED') { toast('Retest run complete. Every fix has a verdict'); reload(); return }
    const d = dataRef.current
    if (!d || d.run.kind !== 'ROUTINE' || !d.permissions.canClose || d.items.some(isOpen)) return
    if (await confirm('Every case has a result', `Close "${d.run.name}" now? It becomes read-only; a Test Manager can reopen it.`, { ok: 'Close run' })) {
      act(`/api/runs/${rid}/close`, 'Run completed')
    }
  }
  const deleteRun = async () => {
    if (!(await confirm('Delete this run?', 'All of its results are removed. This cannot be undone.', { danger: true, ok: 'Delete' }))) return
    try {
      await api(`/api/runs/${rid}`, { method: 'DELETE' })
      toast('Run deleted')
      refresh(`/api/projects/${run.projectId}/runs`)
      refresh('/api/me/dashboard')
      refresh('/api/projects')
      navigate(`/projects/${run.projectId}/runs`)
    } catch (e) { toast(e.message, 'error') }
  }
  const runMenu = [
    can.canWork && { label: 'Assign people…', onClick: () => setParam('assign', '1') },
    can.canWork && { label: 'Add cases…', onClick: () => setAdding(true) },
    can.canEdit && { label: 'Edit details…', onClick: () => setEditing(true) },
    can.canDelete && (can.canWork || can.canEdit) && '-',
    can.canDelete && { label: 'Delete run', danger: true, onClick: deleteRun },
  ].filter(Boolean)

  return (
    <>
      {data.archived && <div className="banner" style={{ marginBottom: 14 }}>This run belongs to an archived project, so it is read-only.</div>}
      {data.readOnlyReason === 'developer' && <div className="dev-banner">You're viewing this run as a developer. Testers record results here; open a case to see its defects.</div>}
      {run.kind === 'RETEST' && (
        <div className="retest-banner">
          <Icon name="retest" size={16} />
          <span><b>Retest sub-run</b>{run.parentName && <> of <Link to={`/runs/${run.parentRunId}`}>{run.parentName}</Link></>}. These cases had defects that a developer has fixed. Passing a case closes its defect; failing it sends the defect back to the developer.</span>
        </div>
      )}
      <section className="card run-hero">
        <Ring value={run.counts.total ? done / run.counts.total : 0} size={92} stroke={9}
              color={run.counts.failed ? 'var(--bad)' : run.status === 'COMPLETED' ? 'var(--ok)' : 'var(--brand)'}
              label={`${pct(done, run.counts.total)}%`} sub={`${done}/${run.counts.total}`} />
        <div className="run-hero-main">
          <div className="run-hero-top">
            <div style={{ minWidth: 0 }}>
              <div className="row" style={{ marginBottom: 4, flexWrap: 'wrap' }}><h1>{run.name}</h1><RunKind k={run.kind} /><RunStatus s={run.status} /></div>
              <div className="run-meta">
                <Link to={`/projects/${run.projectId}/runs`} className="pkey" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>{run.projectKey}</Link>
                {run.build && <span>Build <b>{run.build}</b></span>}
                <span>by <b>{run.createdBy?.name}</b> · {fmtDate(run.createdAt)}</span>
                {run.dueDate && <span>Due <b>{fmtDate(run.dueDate)}</b></span>}
                {run.closedAt && <span>Closed {fmtDateTime(run.closedAt)}</span>}
              </div>
              {data.description && <p className="muted" style={{ marginTop: 6 }}>{data.description}</p>}
            </div>
            <div className="page-actions">
              {can.canWork && firstOpen && (
                <button className="btn" onClick={startTesting} onMouseEnter={() => prefetch(`/api/run-items/${firstOpen.id}`)}>
                  <Icon name="play" size={14} /> {done ? 'Continue testing' : 'Start testing'}
                </button>
              )}
              {can.canClose && (
                <button className={`btn ${firstOpen ? 'btn-ghost' : 'btn-ok'}`} disabled={run.counts.untested > 0}
                        title={run.counts.untested ? `${run.counts.untested} case${run.counts.untested === 1 ? ' is' : 's are'} still untested` : 'Mark this run as completed'}
                        onClick={async () => {
                          if (await confirm('Close this run?', 'It becomes read-only. A Test Manager can reopen it.', { ok: 'Close run' })) act(`/api/runs/${rid}/close`, 'Run completed')
                        }}><Icon name="check" size={15} /> Close run</button>
              )}
              {can.canReopen && <button className="btn btn-ghost" onClick={() => act(`/api/runs/${rid}/reopen`, 'Run reopened')}>Reopen</button>}
              {runMenu.length > 0 && <Menu items={runMenu} />}
            </div>
          </div>
          <ProgressBar counts={run.counts} height={10} showLegend />
          <div className="row between row-wrap small">
            <div className="row">
              <span className="muted">Team</span>
              {run.team.length ? <AvatarStack people={run.team} max={6} />
                : can.canWork ? <button className="link-btn" onClick={() => setParam('assign', '1')}>Assign people</button> : <span className="muted">nobody yet</span>}
              {can.canWork && run.team.length > 0 && <button className="link-btn small" onClick={() => setParam('assign', '1')}>Change</button>}
            </div>
            {mine.total > 0 && <span><b>Your cases:</b> {mine.total - mine.untested}/{mine.total} done</span>}
          </div>
        </div>
      </section>

      {data.retests?.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head"><h3>Retest sub-runs</h3><span className="muted small">created when developers fix defects from this run</span></div>
          {data.retests.map((r) => (
            <Link key={r.id} to={`/runs/${r.id}`} className="run-card retest" onMouseEnter={() => prefetch(`/api/runs/${r.id}`)}>
              <div className="run-card-top">
                <div style={{ minWidth: 0 }}><b>{r.name}</b><div className="muted small">{r.counts.total - r.counts.untested}/{r.counts.total} retested · {fmtDate(r.createdAt)}</div></div>
                <RunStatus s={r.status} />
              </div>
              <ProgressBar counts={r.counts} />
            </Link>
          ))}
        </section>
      )}

      <nav className="tabs">
        <a href="#" className={tab === 'cases' ? 'active' : ''} onClick={(e) => { e.preventDefault(); setTab('cases') }}>Cases<span className="tab-count">{run.counts.total}</span></a>
        <a href="#" className={tab === 'report' ? 'active' : ''} onClick={(e) => { e.preventDefault(); setTab('report') }}>Report</a>
      </nav>

      {tab === 'report' ? <Report data={data} onOpen={(id) => setParam('item', id)} /> : (
        <>
          <section className="card">
            <div className="filters">
              <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: 'mine', label: `My cases ${mine.total}` }, { value: 'all', label: `All ${run.counts.total}` }]} />
              <div className="search grow" style={{ minWidth: 160 }}><input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ padding: '6px 10px 6px 30px' }} /></div>
              <select value={resultF} onChange={(e) => setResultF(e.target.value)}>
                <option value="">Any result</option>
                {['UNTESTED', ...RESULTS].map((r) => <option key={r} value={r}>{RESULT_LABELS[r]}</option>)}
              </select>
              {scope === 'all' && (
                <select value={personF} onChange={(e) => setPersonF(e.target.value)}>
                  <option value="">Anyone</option>
                  <option value="none">Unassigned</option>
                  {run.team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              <select value={moduleF} onChange={(e) => setModuleF(e.target.value)}>
                <option value="">All modules</option>
                {data.byModule.map((m) => <option key={m.id} value={String(m.id)}>{m.label}</option>)}
              </select>
            </div>
            {items.length ? (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      {can.canWork && <th className="w-check"><input type="checkbox" checked={allSel} onChange={() => setSelected(allSel ? new Set() : new Set(items.map((i) => i.id)))} /></th>}
                      <th>ID</th><th>Case</th><th className="hide-sm">Assignee</th><th>Result</th><th className="hide-sm">Last run</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.id} className={`click ${selected.has(i.id) ? 'sel' : ''} ${i.id === itemId ? 'current' : ''}`} onClick={() => setParam('item', i.id)}
                          onMouseEnter={() => prefetch(`/api/run-items/${i.id}`)}>
                        {can.canWork && (
                          <td className="w-check" onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" aria-label={`Select ${i.caseKey}`} checked={selected.has(i.id)} onChange={() => setSelected((s) => { const n = new Set(s); n.has(i.id) ? n.delete(i.id) : n.add(i.id); return n })} />
                          </td>
                        )}
                        <td className="case-key">{i.caseKey}</td>
                        <td>
                          <div className="case-title">{i.title}</div>
                          <div className="case-meta"><span className="muted small">{i.moduleName}</span><PriorityTag p={i.priority} /><DefectChips defects={defectsByItem[i.id]} /></div>
                        </td>
                        <td className="hide-sm">{i.assignee ? <span className="row"><Avatar name={i.assignee.name} size={22} />{i.assignee.name}</span> : <span className="muted">Unassigned</span>}</td>
                        <td><ResultPill r={i.result} /></td>
                        <td className="hide-sm muted small">{i.executedAt ? `${i.executedBy?.name}, ${fmtDateTime(i.executedAt)}` : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="✓" title={scope === 'mine' && !q && !resultF ? 'Nothing assigned to you in this run' : 'No cases match'}>
                {scope === 'mine' && <button className="link-btn" onClick={() => setScope('all')}>Show all cases</button>}
              </Empty>
            )}
          </section>

          {selected.size > 0 && can.canWork && (
            <div className="bulkbar">
              <b>{selected.size} selected</b>
              <select value="" onChange={async (e) => {
                const v = e.target.value
                if (!v) return
                const userId = v === 'none' ? null : Number(v)
                await act(`/api/runs/${rid}/assignments`, userId ? `Assigned to ${run.team.find((p) => p.id === userId)?.name}` : 'Unassigned',
                  { method: 'PUT', body: { assignments: [...selected].map((itemId) => ({ itemId, userId })) } })
                setSelected(new Set())
              }}>
                <option value="">Assign to…</option>
                {run.team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value="none">Nobody</option>
              </select>
              {!run.team.length && <span className="small">Add people to the team first</span>}
              {can.canEdit && <button className="btn btn-sm btn-ghost" onClick={async () => {
                const removable = data.items.filter((i) => selected.has(i.id) && !i.executedAt)
                if (!removable.length) { toast('Only cases without a result can be removed', 'error'); return }
                if (!(await confirm(`Remove ${removable.length} case${removable.length === 1 ? '' : 's'} from the run?`, 'Cases that already have a result are kept.', { ok: 'Remove' }))) return
                await act(`/api/runs/${rid}/items/remove`, `${removable.length} removed`, { body: { ids: removable.map((i) => i.id) } })
                setSelected(new Set())
              }}>Remove from run</button>}
              <button className="icon-btn" style={{ color: '#fff' }} onClick={() => setSelected(new Set())} aria-label="Clear selection">✕</button>
            </div>
          )}
        </>
      )}

      {itemId && (
        <Execute key={itemId} itemId={itemId} canWork={can.canWork} order={items.length && items.some((i) => i.id === itemId) ? items : data.items}
                 onNavigate={(id) => setParam('item', id)} onClose={() => setParam('item', null)} onSaved={syncSoon} onFinished={finish}
                 onPatch={(id, change) => setData((d) => {
                   const items = d.items.map((i) => (i.id === id ? { ...i, ...change, executedBy: { id: user.id, name: user.name }, executedAt: new Date().toISOString() } : i))
                   return {
                     ...d,
                     items,
                     run: {
                       ...d.run,
                       status: d.run.status === 'NOT_STARTED' ? 'IN_PROGRESS' : d.run.status,
                       counts: countsOf(items),
                       mine: countsOf(items.filter((i) => i.assignee?.id === user.id)),
                     },
                   }
                 })} />
      )}
      {assigning && can.canWork && <AssignModal data={data} onClose={() => setParam('assign', null)} onDone={(d) => { setData(d); setParam('assign', null); refresh('/api/me/dashboard'); refresh('/api/projects') }} />}
      {editing && <EditRun data={data} onClose={() => setEditing(false)} onDone={(d) => { setData(d); setEditing(false) }} />}
      {adding && <AddCases data={data} onClose={() => setAdding(false)} onDone={(d) => { setData(d); setAdding(false); refresh('/api/projects') }} />}
    </>
  )
}

const RESULT_ICONS = { PASSED: '✓', FAILED: '✕', BLOCKED: '⊘', SKIPPED: '↷', RETEST: '↻' }

function countsOf(items) {
  const c = { total: 0, untested: 0, passed: 0, failed: 0, blocked: 0, skipped: 0, retest: 0 }
  for (const i of items) { c.total++; c[i.result.toLowerCase()]++ }
  return c
}

/* ---------------- execute one case (workflow 5) ---------------- */

function Execute({ itemId, order, canWork, onNavigate, onClose, onSaved, onPatch, onFinished }) {
  const toast = useToast()
  const { data: item, error, setData } = useApi(`/api/run-items/${itemId}`)
  const [result, setResult] = useState(null)
  const [comment, setComment] = useState('')
  const [bugLink, setBugLink] = useState('')
  const [os, setOs] = useState('')
  const [browser, setBrowser] = useState('')
  const [shots, setShots] = useState([]) // [{ name, dataUrl }] screenshots for this result
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [logging, setLogging] = useState(false)

  useEffect(() => {
    if (!item) return
    setResult(item.result === 'UNTESTED' ? null : item.result)
    setComment('')
    setBugLink(item.bugLink || '')
    // Testers usually stay on one machine: an untested case starts with the OS and browser used last.
    const fresh = item.result === 'UNTESTED'
    setOs((fresh ? localStorage.getItem('tp_os') : item.os) || '')
    setBrowser((fresh ? localStorage.getItem('tp_browser') : item.browser) || '')
    setShots([])
  }, [item])

  const addShots = async (files) => {
    const imgs = [...files].filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return false
    const big = imgs.find((f) => f.size > 5 * 1024 * 1024)
    if (big) { setErr(`${big.name || 'Screenshot'} is over 5 MB`); return true }
    const read = await Promise.all(imgs.map((f, k) => new Promise((ok) => {
      const r = new FileReader()
      r.onload = () => ok({ name: f.name && f.name !== 'image.png' ? f.name : `screenshot-${Date.now()}-${k}.png`, dataUrl: r.result })
      r.readAsDataURL(f)
    })))
    setShots((s) => [...s, ...read].slice(0, 10))
    return true
  }
  // Ctrl+V anywhere in the result box: pasted images become screenshots, pasted text stays text.
  const onPaste = (e) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (files.length) { e.preventDefault(); addShots(files) }
  }

  const idx = order.findIndex((i) => i.id === itemId)
  const prev = idx > 0 ? order[idx - 1] : null
  const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null
  // After saving, jump to the next case that still needs a result.
  // Wraps around to earlier open cases; null when every case in the list has a result.
  const openCase = (i) => i.id !== itemId && (i.result === 'UNTESTED' || i.result === 'RETEST')
  const nextOpen = order.slice(idx + 1).find(openCase) || order.slice(0, Math.max(0, idx)).find(openCase) || null

  const needsComment = result === 'FAILED' || result === 'BLOCKED'
  const commentRef = useRef(null)
  // Failed / Blocked need a reason: put the cursor straight in the comment box.
  const pick = (r) => {
    setResult(r)
    setErr(null)
    if (r === 'FAILED' || r === 'BLOCKED') setTimeout(() => commentRef.current?.focus(), 0)
  }

  // Prefetch the case we'll jump to, so "Save & next" opens it instantly.
  useEffect(() => { if (nextOpen) prefetch(`/api/run-items/${nextOpen.id}`) }, [nextOpen])

  const rememberEnv = () => { localStorage.setItem('tp_os', os.trim()); localStorage.setItem('tp_browser', browser.trim()) }

  // Optimistic: the list and progress update and the next case opens right away;
  // the server saves in the background, and a failure is reported and rolled back.
  const save = useCallback((goNext) => {
    if (!result) { setErr('Pick a result'); return }
    if (needsComment && !comment.trim()) { setErr(result === 'FAILED' ? 'Say what failed' : 'Give the reason it is blocked'); return }
    setErr(null)
    const key = item?.case?.key
    const moving = goNext && nextOpen
    rememberEnv()
    onPatch(itemId, { result, comment: comment.trim() || null, bugLink: bugLink.trim() || null })
    if (moving) onNavigate(nextOpen.id)
    else setBusy(true)
    api(`/api/run-items/${itemId}/result`, { method: 'POST', body: { result, comment, bugLink, os, browser, attachments: shots } })
      .then((saved) => {
        toast(`${key}: ${RESULT_LABELS[result]}`)
        // Nothing left to open in this list: close the drawer (and offer to close the run).
        if (!moving) onFinished(saved)
      })
      .catch((e) => toast(`${key} was not saved: ${e.message}`, 'error'))
      .finally(() => { setBusy(false); onSaved() })
  }, [result, needsComment, comment, bugLink, os, browser, shots, itemId, item, nextOpen, onNavigate, onPatch, onSaved, onFinished, setData, toast])

  // Saves a Failed result here (without moving on) and opens the defect form.
  const saveAndLog = async () => {
    if (!comment.trim() && result === 'FAILED') { setErr('Say what failed'); return }
    setErr(null)
    setBusy(true)
    rememberEnv()
    onPatch(itemId, { result, comment: comment.trim() || null, bugLink: bugLink.trim() || null })
    try {
      setData(await api(`/api/run-items/${itemId}/result`, { method: 'POST', body: { result, comment, bugLink, os, browser, attachments: shots } }))
      setLogging(true)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false); onSaved() }
  }

  // Keyboard: P F B S R pick a result, Enter saves and moves on, J/K step through cases.
  useEffect(() => {
    const h = (e) => {
      if (document.querySelector('.modal')) return // a confirm dialog is open on top
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canWork) { e.preventDefault(); save(true); return }
      // Enter saves even when a button has focus; stop that button from also being clicked.
      if (document.activeElement?.tagName === 'BUTTON' && e.key === 'Enter') e.preventDefault()
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      const r = Object.entries(RESULT_KEYS).find(([, k]) => k === e.key.toLowerCase())
      if (r && canWork) { e.preventDefault(); pick(r[0]); return }
      if (e.key === 'Enter' && canWork) { e.preventDefault(); save(true) }
      if (e.key === 'j' && next) onNavigate(next.id)
      if (e.key === 'k' && prev) onNavigate(prev.id)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [save, next, prev, onNavigate, canWork])

  if (!item) return <Drawer title="Loading…" onClose={onClose}>{error ? <ErrorBox error={error} /> : <Spinner />}</Drawer>
  const c = item.case

  return (
    <Drawer title={c.title} subtitle={`${c.key} · ${c.moduleName}${idx >= 0 ? ` · ${idx + 1} of ${order.length}` : ''}`} onClose={onClose} width={700} footer={
      <>
        <div className="row">
          <button className="btn btn-sm btn-ghost" disabled={!prev} onClick={() => onNavigate(prev.id)} title="Previous case (K)">← Prev</button>
          <button className="btn btn-sm btn-ghost" disabled={!next} onClick={() => onNavigate(next.id)} title="Next case (J)">Next →</button>
        </div>
        {canWork && (
          <div className="row">
            {result === 'FAILED' && item.result !== 'FAILED' && !item.defects.some((d) => d.status !== 'CLOSED') && (
              <button className="btn btn-ghost" disabled={busy} onClick={saveAndLog} title="Save the failure and log a defect for a developer"><Icon name="bug" size={14} /> Save & log defect</button>
            )}
            <button className="btn" disabled={busy || !result} onClick={() => save(true)} title="Enter">{busy ? 'Saving…' : nextOpen ? 'Save & next →' : 'Save & close'}</button>
          </div>
        )}
      </>
    }>
      <div className="stack">
        {c.version < c.currentVersion && <div className="banner">This run tests version {c.version}. The case has been edited since (now v{c.currentVersion}).</div>}
        {item.runKind === 'RETEST' && item.defects.some((d) => d.status === 'FIXED') && (
          <div className="retest-banner" style={{ marginBottom: 0 }}>
            <Icon name="retest" size={16} />
            <span>Retesting a fix. <b>Passed</b> closes the defect; <b>Failed</b> sends it back to the developer.</span>
          </div>
        )}
        {(item.defects.length > 0 || item.canLogDefect) && (
          <div className="defect-box">
            <div className="row between">
              <b className="row" style={{ gap: 6 }}><Icon name="bug" size={15} /> Defects</b>
              {item.canLogDefect && <button className="btn btn-sm btn-danger" onClick={() => setLogging(true)}>Log defect</button>}
            </div>
            {item.defects.map((d) => (
              <Link key={d.id} to={`/defects/${d.id}`} className="row" style={{ color: 'inherit', gap: 8 }}>
                <span className="case-key">{d.key}</span>
                <span className="grow" style={{ minWidth: 0 }}>{d.title}</span>
                {d.assignee && <span className="muted small hide-sm">{d.assignee.name}</span>}
                <DefectPill s={d.status} />
              </Link>
            ))}
            {!item.defects.length && <span className="muted small">This case failed. Log a defect to send it to a developer; when they fix it, it comes back to you as a retest.</span>}
          </div>
        )}
        <div className="row row-wrap">
          <PriorityTag p={c.priority} />
          {c.type && <span className="chip">{c.type}</span>}
          {c.tags.map((t) => <TagChip key={t} name={t} />)}
          <span className="grow" />
          <span className="muted small">{item.assignee ? `Assigned to ${item.assignee.name}` : 'Unassigned'}</span>
        </div>
        {c.preconditions && <div><div className="eyebrow" style={{ marginBottom: 6 }}>Preconditions</div><div className="note">{c.preconditions}</div></div>}
        <div><div className="eyebrow" style={{ marginBottom: 6 }}>Steps</div><StepsView steps={c.steps} /></div>

        {canWork ? (
          <div className="exec-box" onPaste={onPaste}>
            <div className="row between row-wrap"><b>Result</b><span className="kbd-hint"><kbd>P</kbd><kbd>F</kbd><kbd>B</kbd><kbd>S</kbd><kbd>R</kbd> pick · <kbd>Enter</kbd> save · <kbd>J</kbd><kbd>K</kbd> move</span></div>
            <div className="result-btns">
              {RESULTS.map((r) => (
                <button key={r} type="button" aria-pressed={result === r} className={`result-btn r-${r.toLowerCase()} ${result === r ? 'on' : ''}`} onClick={() => pick(r)}>
                  <span className="rb-ic">{RESULT_ICONS[r]}</span>{RESULT_LABELS[r]}<kbd>{RESULT_KEYS[r].toUpperCase()}</kbd>
                </button>
              ))}
            </div>
            <Field label={result === 'FAILED' ? 'What failed?' : result === 'BLOCKED' ? 'Why is it blocked?' : 'Comment'} hint={needsComment ? 'required' : 'optional'}>
              <textarea ref={commentRef} rows={3} value={comment} onChange={(e) => setComment(e.target.value)}
                        placeholder={result === 'BLOCKED' ? 'e.g. test environment is down' : result === 'FAILED' ? 'e.g. step 3 shows a 500 error' : ''} />
            </Field>
            <div className="grid-2">
              <Field label="OS" hint="optional">
                <input list="os-options" maxLength={60} value={os} placeholder="Windows 11" onChange={(e) => setOs(e.target.value)} />
                <datalist id="os-options">{OS_OPTIONS.map((o) => <option key={o} value={o} />)}</datalist>
              </Field>
              <Field label="Browser" hint="optional">
                <input list="browser-options" maxLength={60} value={browser} placeholder="Chrome 131" onChange={(e) => setBrowser(e.target.value)} />
                <datalist id="browser-options">{BROWSER_OPTIONS.map((b) => <option key={b} value={b} />)}</datalist>
              </Field>
            </div>
            <Field label="Screenshots" hint="optional · paste with Ctrl+V or attach">
              <div className="shots">
                {shots.map((s, k) => (
                  <div key={k} className="shot">
                    <img src={s.dataUrl} alt={s.name} />
                    <button type="button" className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => setShots(shots.filter((_, j) => j !== k))}>✕</button>
                  </div>
                ))}
                {shots.length < 10 && (
                  <label className="shot shot-add" title="Attach images">
                    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
                           onChange={(e) => { addShots(e.target.files); e.target.value = '' }} />
                    <Icon name="plus" size={16} />
                  </label>
                )}
              </div>
            </Field>
            {(result === 'FAILED' || bugLink) && (
              <Field label="Bug link" hint="optional, e.g. a Jira ticket"><input value={bugLink} placeholder="https://…" onChange={(e) => setBugLink(e.target.value)} /></Field>
            )}
            {err && <div className="error-box">{err}</div>}
          </div>
        ) : <div className="banner banner-info">This run is read-only{item.result !== 'UNTESTED' ? '' : ' and this case was not tested'}.</div>}

        {item.history.length > 0 && (
          <div>
            <div className="eyebrow" style={{ marginBottom: 10 }}>History · latest counts</div>
            <div className="history">
              {item.history.map((h, i) => (
                <div key={i} className="h-item">
                  <Avatar name={h.executedBy?.name || '?'} size={26} />
                  <div className="h-body">
                    <div className="row"><b>{h.executedBy?.name}</b><ResultPill r={h.result} /><span className="muted small">{fmtDateTime(h.executedAt)}</span>{envText(h) && <span className="muted small">{envText(h)}</span>}</div>
                    {h.comment && <div style={{ marginTop: 2 }}>{h.comment}</div>}
                    {h.bugLink && <a href={h.bugLink} target="_blank" rel="noreferrer noopener" className="small">{h.bugLink}</a>}
                    {h.attachments?.length > 0 && <div className="shots" style={{ marginTop: 6 }}>{h.attachments.map((a) => <Shot key={a.id} a={a} />)}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {logging && (
        <LogDefect item={item} onClose={() => setLogging(false)} onDone={(d) => {
          setLogging(false)
          setData({ ...item, defects: [...item.defects, { id: d.defect.id, key: d.defect.key, title: d.defect.title, status: d.defect.status, assignee: d.defect.assignee }] })
          onSaved()
          // The failure is recorded and handed to a developer: carry on with the next case.
          if (nextOpen) onNavigate(nextOpen.id)
          else onFinished(item)
        }} />
      )}
    </Drawer>
  )
}

/** A saved screenshot: a thumbnail that opens full size. */
function Shot({ a }) {
  const { data } = useApi(`/api/attachments/${a.id}`)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="shot" title={a.name} onClick={() => data && setOpen(true)}>
        {data ? <img src={data.dataUrl} alt={a.name} /> : <Spinner />}
      </button>
      {open && <Modal wide title={a.name} onClose={() => setOpen(false)}><img src={data.dataUrl} alt={a.name} style={{ maxWidth: '100%' }} /></Modal>}
    </>
  )
}

/* ---------------- assign & split (workflow 4) ---------------- */

function AssignModal({ data, onClose, onDone }) {
  const toast = useToast()
  const { run, items } = data
  const { data: allMembers } = useApi(`/api/projects/${run.projectId}/members`)
  // Developers fix defects; they don't execute runs.
  const members = useMemo(() => allMembers && allMembers.filter((m) => m.role !== 'DEVELOPER'), [allMembers])
  const [team, setTeam] = useState(run.team.map((p) => p.id))
  const [mode, setMode] = useState('even')
  const [one, setOne] = useState(run.team[0]?.id || null)
  const [byModule, setByModule] = useState({})
  const [byTag, setByTag] = useState({})
  const [includeDone, setIncludeDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const people = (members || []).filter((m) => team.includes(m.userId))
  const pool = items.filter((i) => includeDone || !i.executedAt)
  const modules = [...new Map(items.map((i) => [i.moduleId, i.moduleName])).entries()]
  const tags = [...new Set(items.flatMap((i) => i.tags))].sort()
  const executedCount = items.filter((i) => i.executedAt).length

  // Default module/tag owners round-robin as people change.
  useEffect(() => {
    if (!people.length) return
    setByModule((cur) => Object.fromEntries(modules.map(([id], k) => [id, people.some((p) => p.userId === cur[id]) ? cur[id] : people[k % people.length].userId])))
    setByTag((cur) => Object.fromEntries(tags.map((t, k) => [t, people.some((p) => p.userId === cur[t]) ? cur[t] : people[k % people.length].userId])))
    if (!people.some((p) => p.userId === one)) setOne(people[0].userId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team.join(','), members])

  /** itemId -> userId|null, the split being previewed */
  const plan = useMemo(() => {
    const out = new Map()
    if (!people.length || mode === 'manual') return out
    pool.forEach((i, k) => {
      let u = null
      if (mode === 'one' || people.length === 1) u = one ?? people[0].userId
      else if (mode === 'even') u = people[k % people.length].userId
      else if (mode === 'module') u = byModule[i.moduleId] ?? null
      else if (mode === 'tag') { const t = tags.find((tg) => i.tags.includes(tg)); u = t ? byTag[t] ?? null : null }
      out.set(i.id, u)
    })
    return out
  }, [people, mode, pool, one, byModule, byTag, tags])

  const perPerson = people.map((p) => ({ ...p, n: [...plan.values()].filter((u) => u === p.userId).length }))
  const unassigned = mode === 'manual' ? 0 : [...plan.values()].filter((u) => u == null).length
  const max = Math.max(1, ...perPerson.map((p) => p.n))

  const save = async () => {
    setBusy(true)
    try {
      let d = await api(`/api/runs/${run.id}/team`, { method: 'PUT', body: { ids: team } })
      if (mode !== 'manual' && plan.size) {
        d = await api(`/api/runs/${run.id}/assignments`, { method: 'PUT', body: { assignments: [...plan.entries()].map(([itemId, userId]) => ({ itemId, userId })) } })
      }
      toast(mode === 'manual' ? 'Team saved. Select cases in the list and use “Assign to…”.' : `Assigned ${plan.size - unassigned} cases`)
      onDone(d)
    } catch (e) { toast(e.message, 'error'); setBusy(false) }
  }

  return (
    <Modal wide title="Assign run" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : mode === 'manual' ? 'Save team' : 'Confirm assignment'}</button>
      </>
    }>
      <div className="stack">
        <div>
          <div className="field-label" style={{ marginBottom: 8 }}>1 · Who is on this run?</div>
          {!members ? <Spinner /> : (
            <div className="people-pick">
              {members.map((m) => (
                <button type="button" key={m.userId} className={`person ${team.includes(m.userId) ? 'on' : ''}`}
                        onClick={() => setTeam((t) => (t.includes(m.userId) ? t.filter((x) => x !== m.userId) : [...t, m.userId]))}>
                  <Avatar name={m.name} size={24} />{m.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {people.length > 0 && (
          <>
            <div>
              <div className="field-label" style={{ marginBottom: 8 }}>2 · How should the cases be split?</div>
              <Segmented value={people.length === 1 ? 'one' : mode} onChange={setMode} options={[
                { value: 'one', label: 'All to one' },
                { value: 'even', label: 'Evenly' },
                { value: 'module', label: 'By module' },
                { value: 'tag', label: 'By tag' },
                { value: 'manual', label: 'Manually' },
              ]} />
            </div>

            {(mode === 'one' || people.length === 1) && people.length > 1 && (
              <select value={one || ''} onChange={(e) => setOne(Number(e.target.value))} style={{ width: 240 }}>
                {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
              </select>
            )}
            {mode === 'module' && people.length > 1 && (
              <div className="assign-map">
                {modules.map(([id, name]) => (
                  <div key={id} className="row between">
                    <span>{name} <span className="muted small">· {pool.filter((i) => i.moduleId === id).length}</span></span>
                    <select value={byModule[id] || ''} onChange={(e) => setByModule({ ...byModule, [id]: Number(e.target.value) })}>
                      {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )}
            {mode === 'tag' && people.length > 1 && (
              tags.length ? (
                <div className="assign-map">
                  <p className="muted small">A case with several tags goes to the owner of its first tag in this list.</p>
                  {tags.map((t) => (
                    <div key={t} className="row between">
                      <TagChip name={t} />
                      <select value={byTag[t] || ''} onChange={(e) => setByTag({ ...byTag, [t]: Number(e.target.value) })}>
                        {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              ) : <p className="muted">None of the cases in this run have tags.</p>
            )}
            {mode === 'manual' && <p className="muted">Save the team, then tick cases in the list and choose <b>Assign to…</b>.</p>}

            {executedCount > 0 && mode !== 'manual' && (
              <label className="row small"><input type="checkbox" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} />
                Also reassign the {executedCount} case{executedCount === 1 ? '' : 's'} that already have a result (results are kept)</label>
            )}

            {mode !== 'manual' && (
              <div>
                <div className="field-label" style={{ marginBottom: 8 }}>3 · Review</div>
                <div className="split-summary">
                  {perPerson.map((p) => (
                    <div key={p.userId} className="split-row">
                      <Avatar name={p.name} size={26} />
                      <div><div className="small" style={{ marginBottom: 3 }}>{p.name}</div><div className="split-bar"><span style={{ width: `${(p.n * 100) / max}%` }} /></div></div>
                      <b style={{ textAlign: 'right' }}>{p.n}</b>
                    </div>
                  ))}
                  {unassigned > 0 && <div className="banner">{unassigned} case{unassigned === 1 ? '' : 's'} will be left unassigned.</div>}
                </div>
              </div>
            )}
          </>
        )}
        {members && !people.length && <p className="muted">Pick at least one person.</p>}
      </div>
    </Modal>
  )
}

/* ---------------- report ---------------- */

function Report({ data, onOpen }) {
  const failed = data.items.filter((i) => i.result === 'FAILED' || i.result === 'BLOCKED')
  const Breakdown = ({ title, rows }) => (
    <section className="card">
      <div className="card-head"><h3>{title}</h3></div>
      {rows.map((b) => (
        <div key={`${b.label}-${b.id}`} className="bd-row">
          <span className="bd-l">{b.label}</span>
          <ProgressBar counts={b.counts} />
          <span className="bd-n">{b.counts.total - b.counts.untested}/{b.counts.total}</span>
        </div>
      ))}
    </section>
  )
  const c = data.run.counts
  return (
    <div className="stack">
      <div className="stats">
        <div className="card stat"><b className="up">{c.passed}</b><span>Passed</span></div>
        <div className="card stat"><b className="down">{c.failed}</b><span>Failed</span></div>
        <div className="card stat"><b style={{ color: 'var(--warn)' }}>{c.blocked}</b><span>Blocked</span></div>
        <div className="card stat"><b>{c.skipped + c.retest}</b><span>Skipped / retest</span></div>
        <div className="card stat"><b className="muted">{c.untested}</b><span>Untested</span></div>
      </div>
      <div className="report-grid">
        <Breakdown title="By module" rows={data.byModule} />
        <Breakdown title="By person" rows={data.byPerson} />
      </div>
      <section className="card">
        <div className="card-head"><h3>Failed & blocked</h3><span className="muted small">{failed.length}</span></div>
        {failed.length ? (
          <div className="list">
            {failed.map((i) => (
              <div key={i.id} className="list-item click" onClick={() => onOpen(i.id)}>
                <span className="case-key">{i.caseKey}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="case-title">{i.title}</div>
                  {i.comment && <div className="muted small">{i.comment}</div>}
                </div>
                {i.bugLink && <a href={i.bugLink} target="_blank" rel="noreferrer noopener" className="small" onClick={(e) => e.stopPropagation()}>Bug ↗</a>}
                <ResultPill r={i.result} />
              </div>
            ))}
          </div>
        ) : <Empty icon="✓" title="Nothing failed or blocked" />}
      </section>
    </div>
  )
}

/* ---------------- small modals ---------------- */

function EditRun({ data, onClose, onDone }) {
  const toast = useToast()
  const r = data.run
  const [f, setF] = useState({ name: r.name, description: data.description || '', build: r.build || '', dueDate: r.dueDate || '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { onDone(await api(`/api/runs/${r.id}`, { method: 'PUT', body: { ...f, dueDate: f.dueDate || null } })); toast('Run updated') }
    catch (e) { toast(e.message, 'error'); setBusy(false) }
  }
  return (
    <Modal title="Edit run" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy || !f.name.trim()} onClick={save}>Save</button></>}>
      <div className="stack">
        <Field label="Name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid-2">
          <Field label="Build"><input value={f.build} onChange={(e) => setF({ ...f, build: e.target.value })} /></Field>
          <Field label="Due date"><input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        </div>
        <Field label="Description"><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

function AddCases({ data, onClose, onDone }) {
  const toast = useToast()
  const { data: cases } = useApi(`/api/projects/${data.run.projectId}/cases`)
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')
  const [picked, setPicked] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const inRun = new Set(data.items.map((i) => i.caseId))
  const available = (cases || []).filter((c) => !inRun.has(c.id))
  const tags = [...new Set(available.flatMap((c) => c.tags))].sort()
  const list = available.filter((c) => (!tag || c.tags.includes(tag)) && (!q || `${c.key} ${c.title}`.toLowerCase().includes(q.toLowerCase())))

  const save = async () => {
    setBusy(true)
    try { onDone(await api(`/api/runs/${data.run.id}/cases`, { method: 'POST', body: { ids: [...picked] } })); toast(`${picked.size} cases added`) }
    catch (e) { toast(e.message, 'error'); setBusy(false) }
  }
  return (
    <Modal wide title="Add cases to this run" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={() => setPicked(new Set(list.map((c) => c.id)))} disabled={!list.length}>Select all {list.length}</button>
        <span className="grow" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={!picked.size || busy} onClick={save}>Add {picked.size || ''}</button>
      </>
    }>
      <div className="stack">
        <div className="search"><input autoFocus placeholder="Search cases not yet in this run" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {tags.length > 0 && <div className="chips">{tags.map((t) => <TagChip key={t} name={t} active={tag === t} onClick={() => setTag(tag === t ? '' : t)} />)}</div>}
        <div style={{ maxHeight: 360, overflowY: 'auto', margin: '0 -20px' }}>
          {!cases ? <Spinner /> : list.length ? list.map((c) => (
            <label key={c.id} className="pv-row">
              <input type="checkbox" checked={picked.has(c.id)} onChange={() => setPicked((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })} />
              <span className="case-key">{c.key}</span><span className="case-title grow">{c.title}</span>
              <span className="muted small">{c.moduleName}</span><PriorityTag p={c.priority} />
            </label>
          )) : <p className="muted" style={{ padding: '10px 20px' }}>Every active case is already in this run.</p>}
        </div>
      </div>
    </Modal>
  )
}
