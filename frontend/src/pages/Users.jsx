import { useState } from 'react'
import { api, useApi, fmtDate, ROLE_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import { Avatar, Empty, ErrorBox, Field, Icon, Menu, Modal, Segmented, Skeleton, useToast } from '../ui/ui.jsx'

/** Super Admin only: create accounts, change roles, reset passwords. */
export default function Users() {
  const { user } = useAuth()
  const toast = useToast()
  const { data, error, loading, reload, setData } = useApi('/api/users')
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState(null)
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
                  <b>{u.name}</b>{u.id === user.id && <span className="muted"> (you)</span>}
                  <div className="muted small">{u.email} · added {fmtDate(u.createdAt)}</div>
                </div>
                <Segmented size="sm" value={u.role} disabled={u.id === user.id} onChange={(r) => setRole(u, r)} options={ROLE_OPTIONS} />
                <Menu items={[{ label: 'Reset password', onClick: () => setResetting(u) }]} />
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="muted small" style={{ marginTop: 12 }}>
        Super Admins see every project and manage people. Test Managers create projects and run the ones they are added to. Testers work in their assigned projects and can't archive or delete. Developers read cases and runs and fix the defects testers log; add them to projects from a project's Members tab.
      </p>
      {creating && <NewUser onClose={() => setCreating(false)} onDone={(u) => { setData((d) => [u, ...(d || [])]); setCreating(false) }} />}
      {resetting && <ResetPassword u={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

const ROLE_OPTIONS = [
  { value: 'TESTER', label: 'Tester' }, { value: 'DEVELOPER', label: 'Developer' }, { value: 'TEST_MANAGER', label: 'Test Manager' }, { value: 'SUPER_ADMIN', label: 'Super Admin' },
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
