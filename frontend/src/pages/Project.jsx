import { useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { api, useApi, fmtDate, ROLE_LABELS } from '../api.js'
import { useAuth } from '../App.jsx'
import {
  Avatar, AvatarStack, Empty, ErrorBox, Field, Menu, Modal, ProgressBar, RunStatus, Segmented, Skeleton,
  useConfirm, useToast,
} from '../ui/ui.jsx'
import CasesTab from './CasesTab.jsx'

export default function Project() {
  const { pid } = useParams()
  const { data: project, error, reload } = useApi(`/api/projects/${pid}`)

  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (!project) return <div className="card"><Skeleton rows={6} /></div>
  const isPM = project.myRole === 'TEST_MANAGER'

  return (
    <>
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div>
          <div className="crumbs"><Link to="/projects">Projects</Link><span>/</span><span>{project.key}</span></div>
          <h1>{project.name} {project.archived && <span className="pill run-not_started" style={{ verticalAlign: 'middle' }}>Archived</span>}</h1>
          {project.description && <p>{project.description}</p>}
        </div>
        <Link to={`/projects/${pid}/runs/new`} className="btn">▶ New test run</Link>
      </div>
      <nav className="tabs">
        <NavLink to={`/projects/${pid}`} end>Test cases<span className="tab-count">{project.caseCount}</span></NavLink>
        <NavLink to={`/projects/${pid}/runs`}>Runs<span className="tab-count">{project.activeRuns}</span></NavLink>
        <NavLink to={`/projects/${pid}/tags`}>Tags</NavLink>
        <NavLink to={`/projects/${pid}/members`}>Members</NavLink>
        {isPM && <NavLink to={`/projects/${pid}/settings`}>Settings</NavLink>}
      </nav>
      <Routes>
        <Route index element={<CasesTab project={project} onChange={reload} />} />
        <Route path="runs" element={<RunsTab project={project} />} />
        <Route path="tags" element={<TagsTab project={project} />} />
        <Route path="members" element={<MembersTab project={project} />} />
        {isPM && <Route path="settings" element={<SettingsTab project={project} onChange={reload} />} />}
      </Routes>
    </>
  )
}

/* ---------------- runs ---------------- */

function RunsTab({ project }) {
  const { data, error, loading, reload } = useApi(`/api/projects/${project.id}/runs`)
  const [show, setShow] = useState('open')
  const list = (data || []).filter((r) => (show === 'open' ? r.status !== 'COMPLETED' : show === 'done' ? r.status === 'COMPLETED' : true))

  return (
    <section className="card">
      <div className="toolbar">
        <Segmented value={show} onChange={setShow} options={[
          { value: 'open', label: 'Active' }, { value: 'done', label: 'Completed' }, { value: 'all', label: 'All' },
        ]} />
        <span className="grow" />
        <Link to={`/projects/${project.id}/runs/new`} className="btn btn-sm">+ New run</Link>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Skeleton rows={5} /> : list.length ? (
        list.map((r) => (
          <Link key={r.id} to={`/runs/${r.id}`} className="run-card">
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
        <Empty icon="▶" title={show === 'done' ? 'No completed runs' : 'No runs yet'}
               action={show !== 'done' && <Link to={`/projects/${project.id}/runs/new`} className="btn">Build a run</Link>}>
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
      {loading && !data ? <Skeleton /> : data?.length ? (
        <div className="list">
          {data.map((t) => (
            <div key={t.id} className="list-item click" onClick={() => navigate(`/projects/${project.id}?tag=${encodeURIComponent(t.name)}`)}>
              <span className="chip chip-active" style={{ minWidth: 90 }}>#{t.name}</span>
              <div className="split-bar grow" style={{ maxWidth: 360 }}><span style={{ width: `${(t.caseCount * 100) / max}%` }} /></div>
              <span className="muted small" style={{ width: 80, textAlign: 'right' }}>{t.caseCount} case{t.caseCount === 1 ? '' : 's'}</span>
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
  const { user } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const { data, error, loading, reload, setData } = useApi(`/api/projects/${project.id}/members`)
  const [adding, setAdding] = useState(false)

  const changeRole = async (m, role) => {
    try {
      setData(await api(`/api/projects/${project.id}/members/${m.userId}`, { method: 'PUT', body: { role } }))
      toast(`${m.name} is now ${ROLE_LABELS[role]} on ${project.key}`)
    } catch (e) { toast(e.message, 'error') }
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
        <h3>Members</h3>
        {isPM && <button className="btn btn-sm" onClick={() => setAdding(true)}>+ Add people</button>}
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Skeleton /> : (
        <div className="list">
          {data?.map((m) => (
            <div key={m.userId} className="list-item">
              <Avatar name={m.name} size={34} />
              <div className="grow">
                <b>{m.name}</b>{m.userId === user.id && <span className="muted"> (you)</span>}
                <div className="muted small">{m.email}</div>
              </div>
              {isPM ? (
                <Segmented size="sm" value={m.role} onChange={(r) => changeRole(m, r)} options={[
                  { value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Manager' },
                ]} />
              ) : <span className={`badge-role ${m.role === 'TEST_MANAGER' ? 'mgr' : ''}`}>{ROLE_LABELS[m.role]}</span>}
              {isPM && <Menu items={[{ label: 'Remove from project', danger: true, onClick: () => remove(m) }]} />}
            </div>
          ))}
          {data?.length === 0 && <Empty icon="☺" title="No members yet" />}
        </div>
      )}
      {adding && <AddMembers project={project} current={data || []} onClose={() => setAdding(false)} onDone={(d) => { setData(d); setAdding(false) }} />}
    </section>
  )
}

function AddMembers({ project, current, onClose, onDone }) {
  const toast = useToast()
  const { data: users } = useApi('/api/users')
  const [picked, setPicked] = useState({})
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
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
  return (
    <Modal title={`Add people to ${project.key}`} onClose={onClose} footer={
      <>
        <span className="muted small grow">New accounts are created on the People page.</span>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={!n || busy} onClick={save}>{busy ? 'Adding…' : `Add ${n || ''}`}</button>
      </>
    }>
      <div className="stack">
        <div className="search"><input autoFocus placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="list" style={{ maxHeight: 340, overflowY: 'auto', margin: '0 -20px' }}>
          {candidates.map((u) => (
            <div key={u.id} className="list-item click" onClick={() => toggle(u)}>
              <input type="checkbox" readOnly checked={!!picked[u.id]} />
              <Avatar name={u.name} size={30} />
              <div className="grow"><b>{u.name}</b><div className="muted small">{u.email}</div></div>
              {picked[u.id] && (
                <span onClick={(e) => e.stopPropagation()}>
                  <Segmented size="sm" value={picked[u.id]} onChange={(r) => setPicked({ ...picked, [u.id]: r })} options={[
                    { value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Manager' },
                  ]} />
                </span>
              )}
            </div>
          ))}
          {users && candidates.length === 0 && <p className="muted" style={{ padding: '12px 20px' }}>Everyone is already on this project.</p>}
        </div>
      </div>
    </Modal>
  )
}

/* ---------------- settings ---------------- */

function SettingsTab({ project, onChange }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [form, setForm] = useState({ name: project.name, description: project.description || '' })
  const [busy, setBusy] = useState(false)
  const dirty = form.name !== project.name || form.description !== (project.description || '')

  const save = async (body, msg) => {
    setBusy(true)
    try {
      await api(`/api/projects/${project.id}`, { method: 'PUT', body })
      toast(msg)
      onChange()
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }

  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <section className="card card-pad stack">
        <h3>Project details</h3>
        <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Key" hint="can't be changed, since case IDs use it"><input value={project.key} disabled /></Field>
        <Field label="Description"><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div><button className="btn" disabled={!dirty || busy} onClick={() => save(form, 'Project saved')}>Save changes</button></div>
      </section>
      <section className="card card-pad stack">
        <h3>{project.archived ? 'Restore project' : 'Archive project'}</h3>
        <p className="muted">{project.archived
          ? 'Restoring makes the project active again, so new cases and runs can be added.'
          : 'Archived projects are read-only: no new cases or runs. All history is kept, and you can restore it any time.'}</p>
        <div>
          <button className={`btn ${project.archived ? '' : 'btn-danger'}`} disabled={busy} onClick={async () => {
            if (!project.archived && !(await confirm(`Archive ${project.name}?`, 'No new cases or runs can be added until it is restored.', { danger: true, ok: 'Archive' }))) return
            save({ archived: !project.archived }, project.archived ? 'Project restored' : 'Project archived')
          }}>{project.archived ? 'Restore project' : 'Archive project'}</button>
        </div>
      </section>
    </div>
  )
}
