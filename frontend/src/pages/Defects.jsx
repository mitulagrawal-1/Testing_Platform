import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api, prefetch, refresh, useApi, fmtDate, fmtDateTime, DEFECT_STATUS_LABELS, PRIORITIES, PRIORITY_LABELS,
} from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import {
  Avatar, DefectPill, Empty, ErrorBox, Field, Icon, Modal, PriorityTag, ResultPill, Segmented, Skeleton, useToast,
} from '../ui/ui.jsx'
import { StepsView } from './CasesTab.jsx'

const ACTIVE = ['OPEN', 'IN_PROGRESS', 'REOPENED']

/** What a person should act on next: developers fix open defects, reporters retest fixed ones. */
export function needsMe(d, user) {
  if (d.assignee?.id === user.id && ACTIVE.includes(d.status)) return true
  if (d.reportedBy?.id === user.id && d.status === 'FIXED') return true
  return false
}

/* ---------------- my defects (/defects) ---------------- */

export default function DefectsPage() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi('/api/me/defects')
  const isDev = user.role === 'DEVELOPER'
  const [show, setShow] = useState('todo')
  useCrumbs([{ label: 'Defects' }])

  const all = data || []
  const todo = all.filter((d) => needsMe(d, user))
  const lists = {
    todo,
    assigned: all.filter((d) => d.assignee?.id === user.id),
    reported: all.filter((d) => d.reportedBy?.id === user.id),
    closed: all.filter((d) => d.status === 'CLOSED'),
  }
  const list = (lists[show] || all).filter((d) => show === 'closed' || d.status !== 'CLOSED' || show !== 'todo')

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Defects</h1>
          <p>{loading ? 'Loading…' : todo.length
            ? `${todo.length} defect${todo.length === 1 ? ' needs' : 's need'} you${isDev ? '' : ': fixed and waiting for your retest'}.`
            : isDev ? 'Nothing assigned to you right now.' : 'Defects you log from failed cases show up here.'}</p>
        </div>
      </div>
      <section className="card">
        <div className="toolbar">
          <Segmented value={show} onChange={setShow} options={[
            { value: 'todo', label: `Needs me ${todo.length}` },
            isDev ? { value: 'assigned', label: `Assigned to me ${lists.assigned.length}` } : { value: 'reported', label: `Reported by me ${lists.reported.length}` },
            { value: 'closed', label: `Closed ${lists.closed.length}` },
          ]} />
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading ? <Skeleton rows={5} /> : list.length ? <DefectTable list={list} showProject /> : (
          <Empty icon="✓" title={show === 'todo' ? 'Nothing needs you' : 'No defects here'}>
            {isDev ? 'Defects testers assign to you appear here.' : 'When a case fails in a run, open it and choose “Log defect”.'}
          </Empty>
        )}
      </section>
    </>
  )
}

/* ---------------- a project's defects tab ---------------- */

export function ProjectDefects({ project }) {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi(`/api/projects/${project.id}/defects`)
  const [show, setShow] = useState('open')
  const all = data || []
  const open = all.filter((d) => d.status !== 'CLOSED')
  const list = show === 'open' ? open : show === 'closed' ? all.filter((d) => d.status === 'CLOSED') : all.filter((d) => needsMe(d, user))
  return (
    <section className="card">
      <div className="toolbar">
        <Segmented value={show} onChange={setShow} options={[
          { value: 'open', label: `Open ${open.length}` },
          { value: 'mine', label: `Needs me ${all.filter((d) => needsMe(d, user)).length}` },
          { value: 'closed', label: `Closed ${all.length - open.length}` },
        ]} />
        <span className="grow" />
        <span className="muted small hide-sm">Log a defect from a failed case inside a run</span>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Skeleton rows={5} /> : list.length ? <DefectTable list={list} /> : (
        <Empty icon="✓" title={show === 'closed' ? 'No closed defects' : 'No open defects'}>
          When a case fails in a run, the tester can log a defect and assign it to a developer.
        </Empty>
      )}
    </section>
  )
}

export function DefectTable({ list, showProject }) {
  const navigate = useNavigate()
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="table">
        <thead>
          <tr><th>ID</th><th>Defect</th><th>Status</th><th className="hide-sm">Developer</th><th className="hide-sm">Reported</th></tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <tr key={d.id} className="click" onClick={() => navigate(`/defects/${d.id}`)} onMouseEnter={() => prefetch(`/api/defects/${d.id}`)}>
              <td className="case-key">{d.key}</td>
              <td>
                <div className="case-title">{d.title}</div>
                <div className="case-meta">
                  <PriorityTag p={d.severity} />
                  <span className="muted small">{showProject ? `${d.projectKey} · ` : ''}{d.caseKey} · {d.runName || 'run removed'}</span>
                </div>
              </td>
              <td><DefectPill s={d.status} /></td>
              <td className="hide-sm">{d.assignee ? <span className="row"><Avatar name={d.assignee.name} size={22} />{d.assignee.name}</span> : <span className="muted">Unassigned</span>}</td>
              <td className="hide-sm muted small">{d.reportedBy?.name}, {fmtDate(d.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Small links to the defects of one run case. */
export function DefectChips({ defects }) {
  if (!defects?.length) return null
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
      {defects.map((d) => (
        <Link key={d.id} to={`/defects/${d.id}`} className={`defect-chip ds-${d.status.toLowerCase()}`} title={`${d.title} · ${DEFECT_STATUS_LABELS[d.status]}`}
              onClick={(e) => e.stopPropagation()}>
          <Icon name="bug" size={12} />{d.key}
        </Link>
      ))}
    </span>
  )
}

/* ---------------- one defect (/defects/:id) ---------------- */

const EVENT_TEXT = {
  CREATED: 'logged this defect',
  ASSIGNED: 'assigned it to',
  STARTED: 'started working on it',
  FIXED: 'marked it fixed and sent it for retest',
  RETEST_PASSED: 'passed the retest; defect closed',
  RETEST_FAILED: 'failed the retest; defect reopened',
  REOPENED: 'reopened it',
  CLOSED: 'closed it',
  COMMENT: 'commented',
}

export function DefectDetail() {
  const { id } = useParams()
  const toast = useToast()
  const { data, error, reload, setData } = useApi(`/api/defects/${id}`)
  const [dialog, setDialog] = useState(null) // 'fix' | 'reopen' | 'close' | 'edit'
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const d = data?.defect
  const { data: devs } = useApi(d && data.permissions.canAssign ? `/api/projects/${d.projectId}/developers` : null)
  useCrumbs(d ? [
    { label: 'Defects', to: '/defects' },
    { label: d.projectKey, to: `/projects/${d.projectId}/defects` },
    { label: d.key },
  ] : [{ label: 'Defects', to: '/defects' }, { label: '…' }])

  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (!data) return <div className="card"><Skeleton rows={8} /></div>
  const can = data.permissions

  const act = async (path, body, msg, method = 'POST') => {
    setBusy(true)
    try {
      setData(await api(path, { method, body }))
      toast(msg)
      setDialog(null)
      refresh('/api/me/defects')
      refresh(`/api/projects/${d.projectId}/defects`)
      refresh('/api/projects')
      refresh('/api/me/dashboard')
      if (data.retest) refresh(`/api/runs/${data.retest.runId}`)
      return true
    } catch (e) { toast(e.message, 'error'); return false } finally { setBusy(false) }
  }

  return (
    <>
      {data.archived && <div className="banner" style={{ marginBottom: 14 }}>This defect belongs to an archived project, so it is read-only.</div>}
      <section className="card card-pad defect-hero">
        <div className="row between row-wrap" style={{ alignItems: 'flex-start', gap: 14 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row row-wrap" style={{ marginBottom: 6 }}>
              <span className="case-key">{d.key}</span>
              <DefectPill s={d.status} />
              <PriorityTag p={d.severity} />
            </div>
            <h1 style={{ fontSize: 22 }}>{d.title}</h1>
            <div className="run-meta" style={{ marginTop: 6 }}>
              <span>Reported by <b>{d.reportedBy?.name}</b> · {fmtDateTime(d.createdAt)}</span>
              {d.runId && d.runName && <span>in <Link to={`/runs/${d.runId}?item=${d.runItemId}`}>{d.runName}</Link></span>}
            </div>
          </div>
          <div className="page-actions">
            {can.canStart && <button className="btn btn-ghost" disabled={busy} onClick={() => act(`/api/defects/${id}/start`, undefined, 'Marked as in progress')}>Start work</button>}
            {can.canFix && <button className="btn btn-ok" disabled={busy} onClick={() => setDialog('fix')}><Icon name="check" size={15} /> Mark fixed</button>}
            {data.retest && d.status === 'FIXED' && !can.isDeveloper && !data.archived && (
              <Link className="btn" to={`/runs/${data.retest.runId}?item=${data.retest.itemId}`}><Icon name="play" size={14} /> Retest</Link>
            )}
            {can.canReopen && <button className="btn btn-ghost" disabled={busy} onClick={() => setDialog('reopen')}>Reopen</button>}
            {can.canClose && <button className="btn btn-ghost" disabled={busy} onClick={() => setDialog('close')}>Close</button>}
            {can.canEdit && <button className="btn btn-ghost" disabled={busy} onClick={() => setDialog('edit')}>Edit</button>}
          </div>
        </div>
        <DefectSteps status={d.status} />
      </section>

      <div className="defect-grid">
        <div className="stack">
          <section className="card card-pad stack">
            <h3>Details</h3>
            {data.description ? <div className="note pre">{data.description}</div> : <p className="muted">No description.</p>}
            {data.failure && (
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>What failed in the run</div>
                <div className="row" style={{ marginBottom: 4 }}><ResultPill r="FAILED" /><span className="muted small">{data.failure.executedBy?.name}, {fmtDateTime(data.failure.executedAt)}</span></div>
                {data.failure.comment && <div className="note">{data.failure.comment}</div>}
                {data.failure.bugLink && <a href={data.failure.bugLink} target="_blank" rel="noreferrer noopener" className="small">{data.failure.bugLink}</a>}
              </div>
            )}
            {data.fixNote && (
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>Developer's fix note</div>
                <div className="note pre">{data.fixNote}</div>
              </div>
            )}
          </section>

          {data.case?.id && (
            <section className="card card-pad stack">
              <div className="row between"><h3>Test case</h3><Link className="small" to={`/projects/${d.projectId}?case=${data.case.id}`}>{data.case.key} →</Link></div>
              <b>{data.case.title}</b>
              {data.case.preconditions && <div><div className="eyebrow" style={{ marginBottom: 6 }}>Preconditions</div><div className="note">{data.case.preconditions}</div></div>}
              <div><div className="eyebrow" style={{ marginBottom: 6 }}>Steps to reproduce</div><StepsView steps={data.case.steps || []} /></div>
            </section>
          )}

          <section className="card card-pad stack">
            <h3>Activity</h3>
            <div className="history">
              {data.events.map((e) => (
                <div key={e.id} className="h-item">
                  <Avatar name={e.user?.name || '?'} size={26} />
                  <div className="h-body">
                    <div className="row row-wrap">
                      <b>{e.user?.name || 'Someone'}</b>
                      <span>{EVENT_TEXT[e.kind] || e.kind}{e.kind === 'ASSIGNED' && e.note ? ` ${e.note}` : ''}</span>
                      <span className="muted small">{fmtDateTime(e.at)}</span>
                    </div>
                    {e.note && e.kind !== 'ASSIGNED' && <div className="pre" style={{ marginTop: 2 }}>{e.note}</div>}
                  </div>
                </div>
              ))}
            </div>
            {can.canComment && (
              <form className="stack" onSubmit={async (ev) => {
                ev.preventDefault()
                if (!comment.trim()) return
                if (await act(`/api/defects/${id}/comments`, { note: comment }, 'Comment added')) setComment('')
              }}>
                <textarea rows={2} placeholder="Add a comment for the developer or tester…" value={comment} onChange={(e) => setComment(e.target.value)} />
                <div className="row"><span className="grow" /><button className="btn btn-sm" disabled={busy || !comment.trim()}>Comment</button></div>
              </form>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card card-pad stack">
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Developer</div>
              {can.canAssign ? (
                <select value={d.assignee?.id || ''} disabled={busy} onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : null
                  act(`/api/defects/${id}/assignee`, { userId: v }, v ? `Assigned to ${devs?.find((x) => x.id === v)?.name}` : 'Unassigned', 'PUT')
                }}>
                  <option value="">Unassigned</option>
                  {(devs || (d.assignee ? [d.assignee] : [])).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              ) : d.assignee ? <span className="row"><Avatar name={d.assignee.name} size={24} />{d.assignee.name}</span> : <span className="muted">Unassigned</span>}
              {can.canAssign && devs && !devs.length && <p className="muted small" style={{ marginTop: 6 }}>No developers on this project yet. A Super Admin can add them on the Members tab.</p>}
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Reported by</div>
              <span className="row"><Avatar name={d.reportedBy?.name || '?'} size={24} />{d.reportedBy?.name}</span>
            </div>
            {data.retest && (
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>Retest</div>
                <Link to={`/runs/${data.retest.runId}?item=${data.retest.itemId}`}>{data.retest.runName}</Link>
                <div className="row" style={{ marginTop: 4 }}><ResultPill r={data.retest.result} />{data.retest.assignee && <span className="muted small">{data.retest.assignee.name}</span>}</div>
              </div>
            )}
            <div className="muted small">
              Updated {fmtDateTime(d.updatedAt)}
              {data.closedAt && <> · closed {fmtDateTime(data.closedAt)}</>}
            </div>
          </section>
          <section className="card card-pad small muted">
            <b style={{ color: 'var(--ink)' }}>How this works</b>
            <p style={{ marginTop: 6 }}>The developer marks the defect fixed with a note. The case then goes into a <b>Retest</b> run for the tester who reported it. Passing the retest closes the defect; failing it sends it back to the developer.</p>
          </section>
        </aside>
      </div>

      {dialog === 'fix' && (
        <NoteDialog title={`Mark ${d.key} fixed`} label="What did you change?" hint="the tester sees this when retesting" ok="Send for retest" busy={busy}
                    onClose={() => setDialog(null)} onSubmit={(note) => act(`/api/defects/${id}/fix`, { note }, 'Sent to the tester for retest')} />
      )}
      {dialog === 'reopen' && (
        <NoteDialog title={`Reopen ${d.key}`} label="Why is it not fixed?" ok="Reopen" busy={busy}
                    onClose={() => setDialog(null)} onSubmit={(note) => act(`/api/defects/${id}/reopen`, { note }, 'Defect reopened')} />
      )}
      {dialog === 'close' && (
        <NoteDialog title={`Close ${d.key}`} label="Note" hint="optional" optional ok="Close defect" busy={busy}
                    onClose={() => setDialog(null)} onSubmit={(note) => act(`/api/defects/${id}/close`, { note }, 'Defect closed')} />
      )}
      {dialog === 'edit' && <EditDefect data={data} busy={busy} onClose={() => setDialog(null)} onSave={(body) => act(`/api/defects/${id}`, body, 'Defect updated', 'PUT')} />}
    </>
  )
}

const FLOW = ['OPEN', 'IN_PROGRESS', 'FIXED', 'CLOSED']

function DefectSteps({ status }) {
  const at = status === 'REOPENED' ? 0 : FLOW.indexOf(status)
  return (
    <div className="flow">
      {FLOW.map((s, i) => (
        <div key={s} className={`flow-step ${i < at ? 'done' : ''} ${i === at ? 'on' : ''}`}>
          <span className="flow-dot">{i < at ? '✓' : i + 1}</span>
          <span>{s === 'OPEN' && status === 'REOPENED' ? 'Reopened' : DEFECT_STATUS_LABELS[s]}</span>
        </div>
      ))}
    </div>
  )
}

function NoteDialog({ title, label, hint, ok, busy, optional, onClose, onSubmit }) {
  const [note, setNote] = useState('')
  return (
    <Modal title={title} onClose={onClose} footer={
      <><button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={busy || (!optional && !note.trim())} onClick={() => onSubmit(note)}>{busy ? 'Saving…' : ok}</button></>
    }>
      <Field label={label} hint={hint || 'required'}><textarea autoFocus rows={4} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  )
}

function EditDefect({ data, busy, onClose, onSave }) {
  const [f, setF] = useState({ title: data.defect.title, description: data.description || '', severity: data.defect.severity })
  return (
    <Modal title={`Edit ${data.defect.key}`} onClose={onClose} footer={
      <><button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={busy || !f.title.trim()} onClick={() => onSave(f)}>Save</button></>
    }>
      <div className="stack">
        <Field label="Title"><input autoFocus maxLength={300} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Severity"><Segmented value={f.severity} onChange={(v) => setF({ ...f, severity: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} /></Field>
        <Field label="Description"><textarea rows={5} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

/* ---------------- log a defect from a failed run case ---------------- */

export function LogDefect({ item, onClose, onDone }) {
  const toast = useToast()
  const { data: devs } = useApi(`/api/projects/${item.projectId}/developers`)
  const steps = (item.case.steps || []).map((s, i) => `${i + 1}. ${s.action}${s.expected ? ` (expected: ${s.expected})` : ''}`).join('\n')
  const [f, setF] = useState({
    title: `${item.case.title}: fails`,
    severity: ['CRITICAL', 'HIGH'].includes(item.case.priority) ? item.case.priority : 'MEDIUM',
    description: [item.comment && `Actual result: ${item.comment}`, steps && `Steps:\n${steps}`].filter(Boolean).join('\n\n'),
    assigneeId: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const d = await api(`/api/run-items/${item.id}/defects`, { method: 'POST', body: { ...f, assigneeId: f.assigneeId ? Number(f.assigneeId) : null } })
      toast(`${d.defect.key} logged${d.defect.assignee ? ` and sent to ${d.defect.assignee.name}` : ''}`)
      refresh('/api/me/defects')
      refresh(`/api/projects/${item.projectId}/defects`)
      refresh('/api/projects')
      onDone(d)
    } catch (e) { setErr(e.message); setBusy(false) }
  }
  return (
    <Modal title={`Log a defect for ${item.case.key}`} onClose={onClose} wide footer={
      <><button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-danger" disabled={busy || !f.title.trim()} onClick={submit}><Icon name="bug" size={14} /> {busy ? 'Logging…' : 'Log defect'}</button></>
    }>
      <div className="stack">
        <Field label="Title"><input autoFocus maxLength={300} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="row row-wrap" style={{ gap: 14, alignItems: 'flex-end' }}>
          <Field label="Severity"><Segmented value={f.severity} onChange={(v) => setF({ ...f, severity: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} /></Field>
          <Field label="Assign to developer" hint={devs && !devs.length ? 'no developers on this project yet' : 'they get notified'}>
            <select value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}>
              <option value="">Unassigned (notify all developers)</option>
              {(devs || []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" hint="prefilled from the case and your comment"><textarea rows={8} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {err && <div className="error-box">{err}</div>}
      </div>
    </Modal>
  )
}
