import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, getToken, setToken, useApi, AUTH_EXPIRED, ROLE_LABELS } from './api.js'
import { Avatar, Menu, Spinner } from './ui/ui.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Projects from './pages/Projects.jsx'
import Project from './pages/Project.jsx'
import RunBuilder from './pages/RunBuilder.jsx'
import Run from './pages/Run.jsx'
import Users from './pages/Users.jsx'
import Account from './pages/Account.jsx'

const AuthCtx = createContext(null)
/** { user, isManager, logout } */
export const useAuth = () => useContext(AuthCtx)

export default function App() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(!!getToken())

  // Restore the session from a saved token.
  useEffect(() => {
    if (!getToken()) return
    api('/api/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setChecking(false))
  }, [])

  // Any 401 from the API logs us out.
  useEffect(() => {
    const h = () => setUser(null)
    window.addEventListener(AUTH_EXPIRED, h)
    return () => window.removeEventListener(AUTH_EXPIRED, h)
  }, [])

  const logout = () => { setToken(null); setUser(null) }

  if (checking) return <div className="boot"><Spinner label="Loading…" /></div>

  if (!user) {
    return <Login onLogin={({ token, user }) => { setToken(token); setUser(user) }} />
  }

  return (
    <AuthCtx.Provider value={{ user, setUser, isManager: user.role === 'TEST_MANAGER', logout }}>
      <Shell>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:pid/runs/new" element={<RunBuilder />} />
          <Route path="/projects/:pid/*" element={<Project />} />
          <Route path="/runs/:rid" element={<Run />} />
          <Route path="/users" element={user.role === 'TEST_MANAGER' ? <Users /> : <Navigate to="/" />} />
          <Route path="/account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </AuthCtx.Provider>
  )
}

function Shell({ children }) {
  const { user, isManager, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { data: projects, reload } = useApi('/api/projects')
  const [navOpen, setNavOpen] = useState(false)

  // Keep the sidebar's project list fresh as the user moves around.
  useEffect(() => { reload(); setNavOpen(false) }, [location.pathname, reload])

  return (
    <div className="shell">
      <aside className={`sidebar ${navOpen ? 'open' : ''}`}>
        <div className="brand" onClick={() => navigate('/')}>
          <span className="brand-mark">✓</span> TestPortal
        </div>
        <nav className="side-nav">
          <NavLink to="/" end><span className="ni">⌂</span>Dashboard</NavLink>
          <NavLink to="/projects" end><span className="ni">▦</span>Projects</NavLink>
          {isManager && <NavLink to="/users"><span className="ni">☺</span>People</NavLink>}
        </nav>
        <div className="side-section">
          <div className="side-title">Your projects</div>
          {projects?.filter((p) => !p.archived).map((p) => (
            <NavLink key={p.id} to={`/projects/${p.id}`} className="side-project">
              <span className="pkey">{p.key}</span>
              <span className="pname">{p.name}</span>
              {p.myOpen > 0 && <span className="count">{p.myOpen}</span>}
            </NavLink>
          ))}
          {projects?.length === 0 && <p className="side-empty">{isManager ? 'Create your first project.' : 'You are not on any project yet.'}</p>}
        </div>
        <div className="side-user">
          <Avatar name={user.name} size={32} />
          <div className="side-user-info">
            <b>{user.name}</b>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
          <Menu label="⋯" align="up" items={[
            { label: 'Account & password', onClick: () => navigate('/account') },
            { label: 'Log out', onClick: logout, danger: true },
          ]} />
        </div>
      </aside>
      <div className="main">
        <button className="nav-toggle" onClick={() => setNavOpen(!navOpen)} aria-label="Menu">☰</button>
        {children}
      </div>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
    </div>
  )
}
