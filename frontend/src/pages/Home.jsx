import { useEffect, useState } from 'react'
import { API_URL } from '../api.js'

export default function Home({ onStart }) {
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
    <>
      <main className="hero">
        <h1>Take tests. Track progress.</h1>
        <p>Create exams, invite students, and see results instantly.</p>
        <div className="actions">
          <button className="btn" onClick={onStart}>Start a Test</button>
          <button className="btn-outline" onClick={onStart}>Create a Test</button>
        </div>
      </main>

      <section className="card">
        <h3>System status</h3>
        {loading && <p>Checking… (first load can take ~30s while the server wakes up)</p>}
        {error && <p className="down">Backend unreachable: {error}</p>}
        {health && !loading && (
          <ul className="plain">
            <li>Backend: <b className={health.backend === 'UP' ? 'up' : 'down'}>{health.backend}</b></li>
            <li>Database: <b className={health.database === 'UP' ? 'up' : 'down'}>{health.database}</b></li>
            {health.dbTime && <li className="muted">DB time: {health.dbTime}</li>}
            {health.error && <li className="down">{health.error}</li>}
          </ul>
        )}
        <button className="btn-small" onClick={checkHealth}>Re-check</button>
        <p className="muted">API: {API_URL}</p>
      </section>
    </>
  )
}
