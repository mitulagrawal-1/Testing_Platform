import { useEffect, useState } from 'react'

// Set VITE_API_URL in Vercel, e.g. https://testing-portal-api.onrender.com
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

export default function App() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  const checkHealth = () => {
    setLoading(true)
    setError(null)
    fetch(`${API_URL}/api/health`)
      .then((r) => r.json())
      .then(setHealth)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(checkHealth, [])

  return (
    <div className="page">
      <header className="nav">
        <span className="logo">TestPortal</span>
        <nav>
          <a href="#">Tests</a>
          <a href="#">Results</a>
          <button className="btn-outline">Login</button>
        </nav>
      </header>

      <main className="hero">
        <h1>Take tests. Track progress.</h1>
        <p>Create exams, invite students, and see results instantly.</p>
        <div className="actions">
          <button className="btn">Start a Test</button>
          <button className="btn-outline">Create a Test</button>
        </div>
      </main>

      <section className="status">
        <h3>System status</h3>
        {loading && <p>Checking… (first load can take ~30s while the server wakes up)</p>}
        {error && <p className="down">Backend unreachable: {error}</p>}
        {health && !loading && (
          <ul>
            <li>Backend: <b className={health.backend === 'UP' ? 'up' : 'down'}>{health.backend}</b></li>
            <li>Database: <b className={health.database === 'UP' ? 'up' : 'down'}>{health.database}</b></li>
            {health.dbTime && <li className="muted">DB time: {health.dbTime}</li>}
            {health.error && <li className="down">{health.error}</li>}
          </ul>
        )}
        <button className="btn-small" onClick={checkHealth}>Re-check</button>
        <p className="muted">API: {API_URL}</p>
      </section>
    </div>
  )
}
