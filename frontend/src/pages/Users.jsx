import { useState } from 'react'
import { api, refresh, useApi, fmtDate, ROLE_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import { Avatar, Empty, ErrorBox, Field, Icon, Menu, Modal, Segmented, Skeleton, useConfirm, useToast } from '../ui/ui.jsx'

/** Super Admin only: create accounts, edit or deactivate them, change roles, reset passwords. */
export default function Users() {
  const { user, setUser } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const { data, error, loading, reload, setData } = useApi('/api/users')
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState(null)
  const [editing, setEditing] = useState(null)
  const [q, setQ] = useState('')
  useCrumbs([{ label: 'People' }])

  const list = (data || []).filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()))
  const managers = (data || []).filter((u) => u.role === 'TEST_MANAGER').length
  const admins = (data || []).filter((u) => u.role === 'SUPER_ADMIN').length

  const setRole = async (u, role) => {
    const before = data
    setData(data.map((x) => (x.id === u.id ? { ...x, role } : x)))
    try {
      const saved = await api(`/api/users/${u.id}`, { method: 'PUT', body: { role } })
      setData((d) => d.map((x) => (x.id === u.id ? saved : x)))
      toast(`${u.name} is now a ${ROLE_LABELS[role]}`)
    } catch (e) { setData(before); toast(e.message, 'error') }
  }

  const replace = (saved) => {
    setData((d) => d.map((x) => (x.id === saved.id ? saved : x)))
    refresh('/api/projects/') // names and emails also show in project member lists
  }
  const setActive = async (u, active) => {
    if (!active && !(await confirm(`Deactivate ${u.name}?`, 'They are signed out and can’t sign in again. Cases assigned to them in open runs become unassigned. Their past results stay, and you can reactivate them any time.', { danger: true, ok: 'Deactivate' }))) return
    try {
      replace(await api(`/api/users/${u.id}`, { method: 'PUT', body: { active } }))
      toast(`${u.name} ${active ? 'reactivated' : 'deactivated'}`)
    } catch (e) { toast(e.message, 'error') }
  }
  const remove = async (u) => {
    if (!(await confirm(`Delete ${u.name}?`, 'The account is removed for good. This only works for people with no test history; deactivate anyone else.', { danger: true, ok: 'Delete' }))) return
    try {
      await api(`/api/users/${u.id}`, { method: 'DELETE' })
      setData((d) => d.filter((x) => x.id !== u.id))
      refresh('/api/projects/')
      toast(`${u.name} deleted`)
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>People</h1>
          <p>{data ? `${data.length} people · ${admins} Super Admin${admins === 1 ? '' : 's'} · ${managers} Test Manager${managers === 1 ? '' : 's'}` : 'Everyone who can sign in.'}</p>
        </div>
        <button className="btn" onClick={() => setCreating(true)}><Icon name="plus" size={15} /> Add person</button>
      </div>
      <section className="card">
        <div className="toolbar"><div className="search"><input placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
        <ErrorBox error={error} onRetry={reload} />
        {loading ? <Skeleton rows={5} /> : list.length === 0 ? <Empty icon="☺" title="Nobody matches" /> : (
          <div className="list">
            {list.map((u) => (
              <div key={u.id} className="list-item">
                <Avatar name={u.name} size={36} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <b>{u.name}</b>{u.id === user.id && <span className="muted"> (you)</span>} {u.active === false && <span className="pill run-not_started">Deactivated</span>}
                  <div className="muted small">{u.email} · added {fmtDate(u.createdAt)}</div>
                </div>
                <Segmented size="sm" value={u.role} disabled={u.id === user.id} onChange={(r) => setRole(u, r)} options={ROLE_OPTIONS} />
                <Menu items={[
                  { label: 'Edit details', onClick: () => setEditing(u) },
                  { label: 'Reset password', onClick: () => setResetting(u) },
                  u.id !== user.id && (u.active === false
                    ? { label: 'Reactivate', onClick: () => setActive(u, true) }
                    : { label: 'Deactivate', onClick: () => setActive(u, false) }),
                  u.id !== user.id && { label: 'Delete', danger: true, onClick: () => remove(u) },
                ]} />
              </div>
            ))}
          </div>
        )}
      </section>
      {creating && <NewUser onClose={() => setCreating(false)} onDone={(u) => { setData((d) => [u, ...(d || [])]); setCreating(false) }} />}
      {editing && <EditUser u={editing} onClose={() => setEditing(null)} onDone={(u) => { replace(u); if (u.id === user.id) setUser(u); setEditing(null) }} />}
      {resetting && <ResetPassword u={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

const ROLE_OPTIONS = [
  { value: 'TESTER', label: 'Tester' }, { value: 'TEST_MANAGER', label: 'Test Manager' }, { value: 'SUPER_ADMIN', label: 'Super Admin' },
]

function NewUser({ onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'TESTER' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const u = await api('/api/users', { method: 'POST', body: { ...f, name: f.name.trim(), email: f.email.trim() } })
      toast(`${u.name} added. Share the password with them privately.`)
      onDone(u)
    } catch (e2) { setErr(e2.message); setBusy(false) }
  }
  return (
    <Modal title="Add a person" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn" form="nu" disabled={busy}>{busy ? 'Adding…' : 'Add person'}</button></>}>
      <form id="nu" className="stack" onSubmit={submit}>
        <Field label="Full name"><input autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Temporary password" hint="8+ characters; they can change it under Account" error={f.password && f.password.length < 8 ? `${8 - f.password.length} more character${8 - f.password.length === 1 ? '' : 's'}` : null}>
          <input type="text" required minLength={8} autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
        <Field label="Role">
          <Segmented value={f.role} onChange={(r) => setF({ ...f, role: r })} options={ROLE_OPTIONS} />
        </Field>
        {err && <div className="error-box">{err}</div>}
      </form>
    </Modal>
  )
}

function EditUser({ u, onClose, onDone }) {
  const toast = useToast()
  const [f, setF] = useState({ name: u.name, email: u.email })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (!f.name.trim()) { setErr('Enter a name'); return }
    setBusy(true)
    setErr(null)
    try {
      const saved = await api(`/api/users/${u.id}`, { method: 'PUT', body: { name: f.name.trim(), email: f.email.trim() } })
      toast(`${saved.name} saved`)
      onDone(saved)
    } catch (e2) { setErr(e2.message); setBusy(false) }
  }
  return (
    <Modal title={`Edit ${u.name}`} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn" form="eu" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="eu" className="stack" onSubmit={submit}>
        <Field label="Full name"><input autoFocus required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email" hint="they sign in with this"><input type="email" required maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        {err && <div className="error-box">{err}</div>}
      </form>
    </Modal>
  )
}

function ResetPassword({ u, onClose }) {
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api(`/api/users/${u.id}`, { method: 'PUT', body: { password: pw } }); toast(`Password reset for ${u.name}`); onClose() }
    catch (e) { toast(e.message, 'error'); setBusy(false) }
  }
  return (
    <Modal title={`Reset password for ${u.name}`} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy || pw.length < 8} onClick={save}>Reset</button></>}>
      <Field label="New password" hint="8+ characters"><input autoFocus type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
    </Modal>
  )
}
