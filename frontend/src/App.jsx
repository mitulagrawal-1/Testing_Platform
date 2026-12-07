import { useEffect, useState } from 'react'
import { api, getToken, setToken, ROLE_LABELS } from './api.js'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import ManagerDashboard from './pages/ManagerDashboard.jsx'
import TesterDashboard from './pages/TesterDashboard.jsx'

export default function App() {
  const [user, setUser] = useState(null)
  const [view, setView] = useState('home') // 'home' | 'login' (only when logged out)
  const [checking, setChecking] = useState(!!getToken())

  // Restore the session from a saved token.
  useEffect(() => {
    if (!getToken()) return
    api('/api/auth/me')
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setChecking(false))
  }, [])

  const onLogin = ({ token, user }) => {
    setToken(token)
    setUser(user)
  }

  const logout = () => {
    setToken(null)
    setUser(null)
    setView('home')
  }

  let page
  if (checking) page = <p className="center muted">Loading…</p>
  else if (user?.role === 'TEST_MANAGER') page = <ManagerDashboard user={user} />
  else if (user?.role === 'TESTER') page = <TesterDashboard user={user} />
  else if (view === 'login') page = <Login onLogin={onLogin} />
  else page = <Home onStart={() => setView('login')} />

  return (
    <div className="page">
      <header className="nav">
        <span className="logo" onClick={() => !user && setView('home')}>TestPortal</span>
        <nav>
          {user ? (
            <>
              <span className="who">
                {user.name} <span className={`badge ${user.role === 'TEST_MANAGER' ? 'badge-mgr' : ''}`}>{ROLE_LABELS[user.role]}</span>
              </span>
              <button className="btn-outline" onClick={logout}>Log out</button>
            </>
          ) : (
            view !== 'login' && !checking && (
              <button className="btn-outline" onClick={() => setView('login')}>Login</button>
            )
          )}
        </nav>
      </header>
      {page}
    </div>
  )
}
