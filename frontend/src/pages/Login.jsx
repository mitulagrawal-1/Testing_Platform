import { useEffect, useState } from 'react'
import { api, API_URL } from '../api.js'

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [server, setServer] = useState('checking')

  // Wake the (free-tier) server early, so login is fast once the user has typed.
  useEffect(() => {
    fetch(`${API_URL}/api/health`).then((r) => r.json())
      .then((h) => setServer(h.database === 'UP' ? 'up' : 'degraded'))
      .catch(() => setServer('down'))
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onLogin(await api('/api/auth/login', { method: 'POST', body: { email, password } }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="brand brand-light"><span className="brand-mark">✓</span> TestPortal</div>
        <h1>Plan, run and track every test.</h1>
        <ul className="hero-points">
          <li><b>Organise</b> cases by project and module, and tag them across modules.</li>
          <li><b>Build runs</b> by module, tag or hand-pick, and split them across your team.</li>
          <li><b>Execute fast</b> with one-key results and see progress live.</li>
        </ul>
      </section>
      <section className="login-side">
        <form className="login-card" onSubmit={submit}>
          <h2>Welcome back</h2>
          <p className="muted">Sign in as a Test Manager or Tester. Accounts are created by a Test Manager.</p>
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <div className="error-box">{error}</div>}
          <button className="btn btn-lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <div className={`server server-${server}`}>
            <i />
            {server === 'checking' && 'Waking up the server… (can take ~30s)'}
            {server === 'up' && 'Server and database are online'}
            {server === 'degraded' && 'Server is up, but the database is unavailable'}
            {server === 'down' && 'Server unreachable. It may still be starting.'}
          </div>
        </form>
      </section>
    </div>
  )
}
