import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { api, prefetch, refresh, setCached, useApi, fmtDate, ROLE_LABELS, PROJECT_ROLE_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import {
  Avatar, AvatarStack, Empty, ErrorBox, Field, Icon, Menu, Modal, ProgressBar, RunStatus, Segmented, Skeleton,
  useConfirm, useToast,
} from '../ui/ui.jsx'
import { ImportRuns } from './ImportCsv.jsx'
import CasesTab from './CasesTab.jsx'

export default function Project() {
  const { pid } = useParams()
  const { data, error, reload } = useApi(`/api/projects/${pid}`)
  // Until a deploy finishes, the backend can be a version behind and not send customFields.
  const project = useMemo(() => data && { customFields: [], ...data }, [data])
  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project ? project.name : '…' }])

  // Warm the other tabs in the background so switching between them is instant.
  useEffect(() => {
    if (!project) return undefined
    const t = setTimeout(() => ['runs', 'tags', 'members', 'modules', 'cases?status=ALL'].forEach((x) => prefetch(`/api/projects/${pid}/${x}`)), 300)
    return () => clearTimeout(t)
  }, [pid, project])

  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (!project) return <div className="card"><Skeleton rows={6} /></div>
  const isPM = project.myRole === 'TEST_MANAGER'

  return (
    <>
      {/* Counts live on the tabs and the create buttons inside them, so the header stays minimal. */}
      <div className="proj-head">
        <span className="proj-badge">{project.key.slice(0, 4)}</span>
        <div className="proj-title">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <h1>{project.name}</h1>
            {project.archived && <span className="pill run-not_started">Archived · read-only</span>}
          </div>
          {project.description && <p>{project.description}</p>}
        </div>
      </div>
      <nav className="tabs">
        <NavLink to={`/projects/${pid}`} end><Icon name="list" size={15} />Test cases<span className="tab-count">{project.caseCount}</span></NavLink>
        <NavLink to={`/projects/${pid}/runs`}><Icon name="play" size={14} />Runs<span className="tab-count">{project.activeRuns}</span></NavLink>
        <NavLink to={`/projects/${pid}/tags`}><Icon name="tag" size={15} />Tags</NavLink>
        <NavLink to={`/projects/${pid}/members`}><Icon name="users" size={15} />Members</NavLink>
        <NavLink to={`/projects/${pid}/settings`}>Settings</NavLink>
      </nav>
      <Routes>
        <Route index element={<CasesTab project={project} onChange={reload} />} />
        <Route path="runs" element={<RunsTab project={project} />} />
        <Route path="tags" element={<TagsTab project={project} />} />
        <Route path="members" element={<MembersTab project={project} />} />
        <Route path="settings" element={<SettingsTab project={project} />} />
        <Route path="*" element={<Empty icon="?" title="Nothing here"><Link to={`/projects/${pid}`}>Back to test cases</Link></Empty>} />
      </Routes>
    </>
  )
}

/* ---------------- runs ---------------- */

function RunsTab({ project }) {
  const { data, error, loading, reload } = useApi(`/api/projects/${project.id}/runs`)
  const [show, setShow] = useState('open')
  const [importing, setImporting] = useState(false)
  const all = data || []
  const list = all.filter((r) => (show === 'open' ? r.status !== 'COMPLETED' : show === 'done' ? r.status === 'COMPLETED' : true))
  const openCount = all.filter((r) => r.status !== 'COMPLETED').length

  return (
    <section className="card">
      <div className="toolbar">
        <Segmented value={show} onChange={setShow} options={[
          { value: 'open', label: `Active ${openCount}` },
          { value: 'done', label: `Completed ${all.length - openCount}` },
          { value: 'all', label: 'All' },
        ]} />
        <span className="grow" />
        {!project.archived && <button className="btn btn-sm btn-ghost" onClick={() => setImporting(true)}>Import past runs</button>}
        {!project.archived && <Link to={`/projects/${project.id}/runs/new`} className="btn btn-sm"><Icon name="plus" size={14} /> New run</Link>}
      </div>
      {importing && <ImportRuns project={project} onClose={() => setImporting(false)} onDone={() => { setImporting(false); setShow('done'); reload() }} />}
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Skeleton rows={5} /> : list.length ? (
        list.map((r) => (
          <Link key={r.id} to={`/runs/${r.id}`} className="run-card" onMouseEnter={() => prefetch(`/api/runs/${r.id}`)}>
            <div className="run-card-top">
              <div style={{ minWidth: 0 }}>
                <b>{r.name}</b>
                <div className="muted small">
                  {r.build && <>Build {r.build} · </>}by {r.createdBy?.name} · {fmtDate(r.createdAt)}
                  {r.dueDate && <> · due {fmtDate(r.dueDate)}</>}
                </div>
              </div>
              <div className="row">
                <AvatarStack people={r.team} />
                <RunStatus s={r.status} />
              </div>
            </div>
            <ProgressBar counts={r.counts} showLegend />
          </Link>
        ))
      ) : (
        <Empty icon="▶" title={show === 'done' ? 'No completed runs' : show === 'open' && data?.length ? 'No active runs' : 'No runs yet'}
               action={show !== 'done' && !project.archived && <Link to={`/projects/${project.id}/runs/new`} className="btn">Build a run</Link>}>
          A run picks cases by module, tag or by hand, and tracks one result per case.
        </Empty>
      )}
    </section>
  )
}

/* ---------------- tags ---------------- */

function TagsTab({ project }) {
  const { data, error, loading, reload } = useApi(`/api/projects/${project.id}/tags`)
  const navigate = useNavigate()
  const max = Math.max(1, ...(data || []).map((t) => t.caseCount))
  return (
    <section className="card">
      <div className="card-head"><h3>Tags</h3><span className="muted small">Shared across the project · click a tag to see its cases</span></div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Skeleton /> : data?.length ? (
        <div className="list">
          {data.map((t) => (
            <div key={t.id} className="list-item click" onClick={() => navigate(`/projects/${project.id}?tag=${encodeURIComponent(t.name)}`)}>
              <span className="chip chip-active" style={{ minWidth: 100 }}>#{t.name}</span>
              <div className="split-bar grow" style={{ maxWidth: 360 }}><span style={{ width: `${(t.caseCount * 100) / max}%` }} /></div>
              <span className="muted small" style={{ width: 80, textAlign: 'right' }}>{t.caseCount} case{t.caseCount === 1 ? '' : 's'}</span>
              <span className="go"><Icon name="arrow" size={15} /></span>
            </div>
          ))}
        </div>
      ) : <Empty icon="#" title="No tags yet">Add tags such as smoke or regression while editing a test case.</Empty>}
    </section>
  )
}

/* ---------------- members ---------------- */

function MembersTab({ project }) {
  const isPM = project.myRole === 'TEST_MANAGER'
  const { user, isAdmin } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const { data, error, loading, reload, setData } = useApi(`/api/projects/${project.id}/members`)
  const [adding, setAdding] = useState(false)

  const changeRole = async (m, role) => {
    const before = data
    setData(data.map((x) => (x.userId === m.userId ? { ...x, role } : x)))
    try {
      setData(await api(`/api/projects/${project.id}/members/${m.userId}`, { method: 'PUT', body: { role } }))
      toast(`${m.name} is now ${ROLE_LABELS[role]} on ${project.key}`)
    } catch (e) { setData(before); toast(e.message, 'error') }
  }
  const remove = async (m) => {
    if (!(await confirm(`Remove ${m.name}?`, `They will lose access to ${project.name}. Their past results stay.`, { danger: true, ok: 'Remove' }))) return
    try {
      setData(await api(`/api/projects/${project.id}/members/${m.userId}`, { method: 'DELETE' }))
      toast(`${m.name} removed`)
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Members {data && <span className="muted small">· {data.length}</span>}</h3>
        {isPM && !project.archived && <button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Add people</button>}
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Skeleton /> : (
        <div className="list">
          {data?.map((m) => {
            // Super Admins manage every project, so their role can't change here.
            const fixed = m.globalRole === 'SUPER_ADMIN'
            return (
              <div key={m.userId} className="list-item">
                <Avatar name={m.name} size={34} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <b>{m.name}</b>{m.userId === user.id && <span className="muted"> (you)</span>}{m.active === false && <span className="muted"> · deactivated</span>}
                  <div className="muted small">{m.email}</div>
                </div>
                {isPM && !fixed && !project.archived ? (
                  // Managers can't change their own role (the server refuses); only a Super Admin can.
                  <Segmented size="sm" value={m.role} disabled={m.userId === user.id && !isAdmin} onChange={(r) => changeRole(m, r)} options={[
                    { value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Manager' },
                  ]} />
                ) : <span className={`badge-role ${m.role === 'TEST_MANAGER' || fixed ? 'mgr' : ''}`}>{m.globalRole === 'SUPER_ADMIN' ? 'Super Admin' : ROLE_LABELS[m.role]}</span>}
                {isPM && !project.archived && m.userId !== user.id && !fixed
                  ? <Menu items={[{ label: 'Remove from project', danger: true, onClick: () => remove(m) }]} />
                  : isPM && <span style={{ width: 30 }} />}
              </div>
            )
          })}
          {data?.length === 0 && <Empty icon="☺" title="No members yet" />}
        </div>
      )}
      {adding && <AddMembers project={project} current={data || []} onClose={() => setAdding(false)} onDone={(d) => { setData(d); setAdding(false); refresh('/api/projects') }} />}
    </section>
  )
}

function AddMembers({ project, current, onClose, onDone }) {
  const toast = useToast()
  const { data: users, error } = useApi(`/api/projects/${project.id}/candidates`)
  const [picked, setPicked] = useState({})
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [inviting, setInviting] = useState(false)
  const have = new Set(current.map((m) => m.userId))
  const candidates = (users || []).filter((u) => !have.has(u.id))
    .filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()))

  const toggle = (u) => setPicked((p) => {
    const n = { ...p }
    if (n[u.id]) delete n[u.id]
    else n[u.id] = u.role === 'TEST_MANAGER' ? 'TEST_MANAGER' : 'TESTER'
    return n
  })

  const save = async () => {
    setBusy(true)
    try {
      let last = current
      for (const [userId, role] of Object.entries(picked)) {
        last = await api(`/api/projects/${project.id}/members`, { method: 'POST', body: { userId: Number(userId), role } })
      }
      toast(`Added ${Object.keys(picked).length} ${Object.keys(picked).length === 1 ? 'person' : 'people'}`)
      onDone(last)
    } catch (e) { toast(e.message, 'error'); setBusy(false) }
  }

  const n = Object.keys(picked).length
  if (inviting) return <InviteMember project={project} onBack={() => setInviting(false)} onClose={onClose} onDone={onDone} />
  return (
    <Modal title={`Add people to ${project.key}`} onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={() => setInviting(true)}><Icon name="plus" size={14} /> Invite by email</button>
        <span className="grow" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={!n || busy} onClick={save}>{busy ? 'Adding…' : n ? `Add ${n}` : 'Add'}</button>
      </>
    }>
      <div className="stack">
        <div className="search"><input autoFocus placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <ErrorBox error={error} />
        <div className="list" style={{ maxHeight: 340, overflowY: 'auto', margin: '0 -20px' }}>
          {!users && !error && <Skeleton rows={3} />}
          {candidates.map((u) => (
            <div key={u.id} className="list-item click" onClick={() => toggle(u)}>
              <input type="checkbox" readOnly checked={!!picked[u.id]} />
              <Avatar name={u.name} size={30} />
              <div className="grow" style={{ minWidth: 0 }}><b>{u.name}</b><div className="muted small">{u.email}</div></div>
              {picked[u.id] && (
                <span onClick={(e) => e.stopPropagation()}>
                  <Segmented size="sm" value={picked[u.id]} onChange={(r) => setPicked({ ...picked, [u.id]: r })} options={[
                    { value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Manager' },
                  ]} />
                </span>
              )}
            </div>
          ))}
          {users && candidates.length === 0 && <p className="muted" style={{ padding: '12px 20px' }}>{q ? 'Nobody matches.' : 'Everyone is already on this project.'}</p>}
        </div>
      </div>
    </Modal>
  )
}

/** Add someone by email; creates their account first if they don't have one yet. */
function InviteMember({ project, onBack, onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ email: '', name: '', password: '', role: 'TESTER' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const list = await api(`/api/projects/${project.id}/members/invite`, {
        method: 'POST', body: { ...f, email: f.email.trim(), name: f.name.trim() },
      })
      toast(f.password ? `${f.name || f.email} added. Share the password with them privately.` : `${f.email} added to ${project.key}`)
      onDone(list)
    } catch (e2) { setErr(e2.message); setBusy(false) }
  }
  return (
    <Modal title={`Invite to ${project.key}`} onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onBack}>Back</button>
        <span className="grow" />
        <button className="btn" form="inv" disabled={busy}>{busy ? 'Adding…' : 'Add to project'}</button>
      </>
    }>
      <form id="inv" className="stack" onSubmit={submit}>
        <Field label="Email"><input autoFocus type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <p className="muted small" style={{ margin: 0 }}>If they don't have an account yet, fill in a name and temporary password and one is created for them.</p>
        <Field label="Full name" hint="new accounts only"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Temporary password" hint="new accounts only · 8+ characters">
          <input type="text" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
        <Field label="Role in this project">
          <Segmented value={f.role} onChange={(r) => setF({ ...f, role: r })} options={[{ value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Manager' }]} />
        </Field>
        {err && <div className="error-box">{err}</div>}
      </form>
    </Modal>
  )
}

/* ---------------- settings ---------------- */

/** Managers see everything; testers only the custom fields. */
function SettingsTab({ project }) {
  const isPM = project.myRole === 'TEST_MANAGER'
  const toast = useToast()
  const confirm = useConfirm()
  const [form, setForm] = useState({ name: project.name, description: project.description || '' })
  const [field, setField] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = form.name.trim() !== project.name || form.description !== (project.description || '')

  const save = async (change, msg) => {
    setBusy(true)
    try {
      const body = typeof change === 'function' ? await change() : change
      setCached(`/api/projects/${project.id}`, await api(`/api/projects/${project.id}`, { method: 'PUT', body }))
      refresh('/api/projects')
      toast(msg)
      return true
    } catch (e) { toast(e.message, 'error'); return false } finally { setBusy(false) }
  }

  // Starts from the server's list, so a field a colleague just added isn't dropped.
  const latestFields = async () => (await api(`/api/projects/${project.id}`)).customFields
  const addField = async (e) => {
    e.preventDefault()
    if (await save(async () => ({ customFields: [...await latestFields(), field.trim()] }), `${field.trim()} added`)) { setField(''); refresh('/api/cases/') }
  }
  const removeField = async (f) => {
    if (!(await confirm(`Remove ${f}?`, 'It disappears from every test case in this project. What was filled in is kept, and comes back if you add a field with exactly the same name.', { danger: true, ok: 'Remove' }))) return
    if (await save(async () => ({ customFields: (await latestFields()).filter((x) => x !== f) }), `${f} removed`)) refresh('/api/cases/')
  }

  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      {isPM && <section className="card card-pad stack">
        <h3>Project details</h3>
        <Field label="Name"><input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Key" hint="can't be changed, since case IDs use it"><input value={project.key} disabled /></Field>
        <Field label="Description"><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div><button className="btn" disabled={!dirty || busy || !form.name.trim()} onClick={() => save({ ...form, name: form.name.trim() }, 'Project saved')}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </section>}
      <section className="card card-pad stack">
        <h3>Custom fields</h3>
        <p className="muted">Extra fields for this project's test cases, e.g. Jira ID or Sprint. They appear when creating a case and as columns in the CSV import.</p>
        {project.customFields.map((f) => (
          <div key={f} className="row between">
            <span style={{ overflowWrap: 'anywhere' }}>{f}</span>
            {!project.archived && <button className="btn btn-sm btn-ghost" disabled={busy} aria-label={`Remove ${f}`} onClick={() => removeField(f)}>Remove</button>}
          </div>
        ))}
        {!project.archived && project.customFields.length < 20 && (
          <form className="row" onSubmit={addField}>
            <input className="grow" aria-label="New field name" placeholder="New field name" maxLength={60} value={field} onChange={(e) => setField(e.target.value)} />
            <button className="btn" disabled={busy || !field.trim()}>Add field</button>
          </form>
        )}
      </section>
      {isPM && <section className="card card-pad stack">
        <h3>{project.archived ? 'Restore project' : 'Archive project'}</h3>
        <p className="muted">{project.archived
          ? 'Restoring makes the project editable again, so cases and runs can be changed and added.'
          : 'Archived projects are read-only: nothing can be added or changed. All history is kept, and you can restore it any time.'}</p>
        <div>
          <button className={`btn ${project.archived ? '' : 'btn-danger'}`} disabled={busy} onClick={async () => {
            if (!project.archived && !(await confirm(`Archive ${project.name}?`, 'It becomes read-only until it is restored.', { danger: true, ok: 'Archive' }))) return
            save({ archived: !project.archived }, project.archived ? 'Project restored' : 'Project archived')
          }}>{project.archived ? 'Restore project' : 'Archive project'}</button>
        </div>
      </section>}
    </div>
  )
}
