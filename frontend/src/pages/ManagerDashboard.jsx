import { useEffect, useState } from 'react'
import { api, ROLE_LABELS } from '../api.js'

const EMPTY = { name: '', email: '', password: '', role: 'TESTER' }

export default function ManagerDashboard({ user }) {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => api('/api/users').then(setUsers).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const create = async (e) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      const created = await api('/api/users', { method: 'POST', body: form })
      setNotice(`Created ${ROLE_LABELS[created.role]} ${created.email}. Share the password with them privately.`)
      setForm(EMPTY)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const testers = users.filter((u) => u.role === 'TESTER').length

  return (
    <main className="dash">
      <h2>Welcome, {user.name}</h2>
      <p className="muted">Testing Manager dashboard: manage your team and tests.</p>

      <div className="stats">
        <div className="card stat"><b>{users.length}</b><span>Users</span></div>
        <div className="card stat"><b>{testers}</b><span>Testers</span></div>
        <div className="card stat"><b>{users.length - testers}</b><span>Managers</span></div>
      </div>

      <section className="card">
        <h3>Add a user</h3>
        <form className="grid-form" onSubmit={create}>
          <input placeholder="Full name" value={form.name} onChange={set('name')} required />
          <input type="email" placeholder="Email" value={form.email} onChange={set('email')} required />
          <input type="password" placeholder="Temporary password (8+ chars)" minLength={8} autoComplete="new-password"
                 value={form.password} onChange={set('password')} required />
          <select value={form.role} onChange={set('role')}>
            <option value="TESTER">Tester</option>
            <option value="TEST_MANAGER">Testing Manager</option>
          </select>
          <button className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add user'}</button>
        </form>
        {error && <p className="down">{error}</p>}
        {notice && <p className="up">{notice}</p>}
      </section>

      <section className="card">
        <h3>Team</h3>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Added</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td><span className={`badge ${u.role === 'TEST_MANAGER' ? 'badge-mgr' : ''}`}>{ROLE_LABELS[u.role]}</span></td>
                <td className="muted">{new Date(u.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  )
}
