import { useEffect, useState } from 'react'
import { api, API_URL } from '../api.js'
import { Ring } from '../ui/ui.jsx'

const HERO_ROWS = [
  ['ACC-14', 'Sign in with valid email and password', 'RK', 'Passed'],
  ['CHK-31', 'Apply an expired coupon at checkout', 'AS', 'Failed', 'DEF-12'],
  ['CHK-33', 'Pay with a saved card', 'AS', 'Blocked'],
  ['CRT-07', 'Update quantity in the cart', 'MJ', 'Passed'],
  ['CRT-09', 'Remove the last item from the cart', 'RK', 'Untested'],
  ['SRC-02', 'Search shows results for a partial name', 'MJ', 'Untested'],
  ['SRC-05', 'Filter results by price range', 'AS', 'Untested'],
  ['ORD-11', 'Cancel an order before it ships', 'RK', 'Untested'],
]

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
        <div className="login-copy">
          <h1>Plan, run and track every test</h1>
          <p>Organise cases by module and tag, build runs for your team and record each result with one key.</p>
        </div>
        <div className="hero-app" aria-hidden="true">
          <div className="hero-app-head">
            <Ring value={148 / 186} size={64} stroke={6} color="var(--ok)" label="80%" sub="done" />
            <div className="hero-app-title">
              <b>Release 4.2 · Regression</b>
              <div className="hero-app-meta"><span className="pill run-in_progress">In progress</span>SHOP · 148 of 186 done</div>
            </div>
          </div>
          <div style={{ paddingRight: 32, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="pbar">
              <div className="pbar-seg res-bg-passed" style={{ width: '68%' }} />
              <div className="pbar-seg res-bg-failed" style={{ width: '7%' }} />
              <div className="pbar-seg res-bg-blocked" style={{ width: '5%' }} />
            </div>
            <div className="legend">
              <span><i className="dot res-bg-passed" />127 passed</span>
              <span><i className="dot res-bg-failed" />13 failed</span>
              <span><i className="dot res-bg-blocked" />8 blocked</span>
              <span><i className="dot res-bg-untested" />38 untested</span>
            </div>
          </div>
          <div className="hero-app-table">
            {HERO_ROWS.map(([key, title, who, res, defect]) => (
              <div className="hero-app-row" key={key}>
                <span className="case-key">{key}</span>
                <span>{title}{defect && <span className="defect-chip">{defect}</span>}</span>
                <span className="avatar">{who}</span>
                <span className={`pill res-${res.toLowerCase()}`}>{res}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="login-side">
        <div className="brand"><span className="brand-mark">✓</span> TestPortal</div>
        <form className="login-card" onSubmit={submit}>
          <h2>Your test workspace</h2>
          <p className="muted">Sign in with the account your admin or Test Manager created for you.</p>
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
        </form>
        <div className={`server server-${server}`}>
          <i />
          {server === 'checking' && 'Connecting to the server…'}
          {server === 'up' && 'Server is online'}
          {server === 'down' && 'Server is starting up (up to a minute). Retrying…'}
        </div>
      </section>
    </div>
  )
}
