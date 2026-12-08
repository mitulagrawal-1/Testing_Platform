import { useState } from 'react'
import { api, ROLE_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import { Avatar, Field, useToast } from '../ui/ui.jsx'

export default function Account() {
  const { user } = useAuth()
  const toast = useToast()
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  useCrumbs([{ label: 'Account' }])

  const submit = async (e) => {
    e.preventDefault()
    if (f.newPassword !== f.confirm) { setErr('The new passwords do not match'); return }
    if (f.newPassword === f.currentPassword) { setErr('The new password must be different from the current one'); return }
    setBusy(true)
    setErr(null)
    try {
      await api('/api/auth/password', { method: 'POST', body: { currentPassword: f.currentPassword, newPassword: f.newPassword } })
      toast('Password changed')
      setF({ currentPassword: '', newPassword: '', confirm: '' })
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <div className="page-head"><div><h1>Account</h1><p>Your profile and password.</p></div></div>
      <section className="card card-pad row" style={{ marginBottom: 18, gap: 16 }}>
        <Avatar name={user.name} size={52} />
        <div>
          <h2>{user.name}</h2>
          <div className="muted">{user.email} · {ROLE_LABELS[user.role]}</div>
        </div>
      </section>
      <form className="card card-pad stack" onSubmit={submit}>
        <h3>Change password</h3>
        <Field label="Current password"><input type="password" autoComplete="current-password" required value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
        <Field label="New password" hint="8+ characters"><input type="password" autoComplete="new-password" required minLength={8} value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></Field>
        <Field label="Repeat new password"><input type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        {err && <div className="error-box">{err}</div>}
        <div><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </div>
  )
}
