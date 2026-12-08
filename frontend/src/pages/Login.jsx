import { useEffect, useState } from 'react'
import { api, API_URL } from '../api.js'

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [server, setServer] = useState('checking')
  const [show, setShow] = useState(false)

  // Wake the (free-tier) server early, so login is fast once the user has typed. Retries while it boots.
  useEffect(() => {
    let alive = true
    let tries = 0
    const ping = () => fetch(`${API_URL}/api/ping`).then((r) => { if (!r.ok) throw new Error() })
      .then(() => alive && setServer('up'))
      .catch(() => { if (!alive) return; tries += 1; setServer(tries > 2 ? 'down' : 'checking'); if (tries < 20) setTimeout(ping, 3000) })
    ping()
    return () => { alive = false }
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
        <div className="brand"><span className="brand-mark">✓</span> TestPortal</div>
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
            <span className="pw-wrap">
              <input type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
            </span>
          </label>
          {error && <div className="error-box">{error}</div>}
          <button className="btn btn-lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <div className={`server server-${server}`}>
            <i />
            {server === 'checking' && 'Connecting to the server…'}
            {server === 'up' && 'Server is online'}
            {server === 'down' && 'Server is starting up (up to a minute). Retrying…'}
          </div>
        </form>
      </section>
    </div>
  )
}
