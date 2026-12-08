import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  api, cachedEntries, clearCache, getToken, prefetch, setToken, useApi, usePending, AUTH_EXPIRED, ROLE_LABELS,
} from './api.js'
import { Avatar, ErrorBox, Icon, Menu, Spinner, useEscape } from './ui/ui.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Projects from './pages/Projects.jsx'
import Project from './pages/Project.jsx'
import RunBuilder from './pages/RunBuilder.jsx'
import Run from './pages/Run.jsx'
import Users from './pages/Users.jsx'
import Account from './pages/Account.jsx'
import DefectsPage, { DefectDetail, needsMe } from './pages/Defects.jsx'
import Bell from './Notifications.jsx'

const AuthCtx = createContext(null)
/** { user, isAdmin (Super Admin), isManager (can create projects), logout } */
export const useAuth = () => useContext(AuthCtx)

const CrumbsCtx = createContext(() => {})
/** Sets the top bar's breadcrumbs: [{ label, to? }]; the last one is the current page. */
export function useCrumbs(items) {
  const set = useContext(CrumbsCtx)
  const key = JSON.stringify(items)
  useEffect(() => { set(JSON.parse(key)) }, [key, set])
}

export default function App() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(!!getToken())
  const [bootError, setBootError] = useState(null)

  // Restore the session from a saved token. Only a 401 means the token is bad; anything else
  // (server waking up, 502) keeps it so the user can retry without logging in again.
  const restore = useCallback(() => {
    setBootError(null)
    setChecking(true)
    api('/api/auth/me').then(setUser)
      .catch((e) => (e.status === 401 ? setToken(null) : setBootError(e)))
      .finally(() => setChecking(false))
  }, [])
  useEffect(() => { if (getToken()) restore() }, [restore])

  // Any 401 from the API logs us out.
  useEffect(() => {
    const h = () => { clearCache(); setUser(null) }
    window.addEventListener(AUTH_EXPIRED, h)
    return () => window.removeEventListener(AUTH_EXPIRED, h)
  }, [])

  const logout = () => { clearCache(); setToken(null); setUser(null) }

  if (checking) return <div className="boot"><Spinner label="Loading…" /></div>
  if (bootError) {
    return (
      <div className="boot">
        <div className="stack" style={{ alignItems: 'center' }}>
          <ErrorBox error={bootError} onRetry={restore} />
          <button className="link-btn" onClick={() => { setToken(null); setBootError(null) }}>Log in again</button>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Login onLogin={({ token, user: u }) => { clearCache(); setToken(token); setUser(u) }} />
  }

  return (
    <AuthCtx.Provider value={{ user, setUser, isAdmin: user.role === 'SUPER_ADMIN', isDeveloper: user.role === 'DEVELOPER', isManager: user.role === 'SUPER_ADMIN' || user.role === 'TEST_MANAGER', logout }}>
      <Shell>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:pid/runs/new" element={<RunBuilder />} />
          <Route path="/projects/:pid/*" element={<Project />} />
          <Route path="/runs/:rid" element={<Run />} />
          <Route path="/defects" element={<DefectsPage />} />
          <Route path="/defects/:id" element={<DefectDetail />} />
          <Route path="/users" element={user.role === 'SUPER_ADMIN' ? <Users /> : <Navigate to="/" />} />
          <Route path="/account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </AuthCtx.Provider>
  )
}

function Shell({ children }) {
  const { user, isAdmin, isManager, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { data: projects, reload } = useApi('/api/projects')
  const { data: myDefects } = useApi('/api/me/defects')
  const defectTodo = (myDefects || []).filter((d) => needsMe(d, user)).length
  const [navOpen, setNavOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const [crumbs, setCrumbs] = useState([])
  const [scrolled, setScrolled] = useState(false)
  const pending = usePending()

  // Keep the sidebar's project list fresh as the user moves around, at most every 20 s.
  const lastLoad = useRef(Date.now())
  useEffect(() => {
    setNavOpen(false)
    window.scrollTo(0, 0)
    if (Date.now() - lastLoad.current > 20000) { lastLoad.current = Date.now(); reload() }
  }, [location.pathname, reload])

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 4)
    window.addEventListener('scroll', h, { passive: true })
    return () => window.removeEventListener('scroll', h)
  }, [])

  // Ctrl/Cmd+K (or "/" outside a text field) opens search.
  useEffect(() => {
    const h = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !document.querySelector('.overlay'))) {
        e.preventDefault()
        setPalette((p) => !p)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  // Project pages share one key so switching tabs inside a project doesn't replay the page animation.
  const pageKey = location.pathname.split('/').slice(0, 3).join('/')
  const active = (projects || []).filter((p) => !p.archived)

  return (
    <CrumbsCtx.Provider value={setCrumbs}>
      <div className={`topload ${pending ? 'on' : ''}`} />
      <div className="shell">
        <aside className={`sidebar ${navOpen ? 'open' : ''}`}>
          <div className="brand" onClick={() => navigate('/')}>
            <span className="brand-mark">✓</span> TestPortal
          </div>
          <nav className="side-nav">
            <NavLink to="/" end><span className="ni"><Icon name="home" /></span>Dashboard</NavLink>
            <NavLink to="/projects" end><span className="ni"><Icon name="grid" /></span>Projects</NavLink>
            <NavLink to="/defects"><span className="ni"><Icon name="bug" /></span>Defects{defectTodo > 0 && <span className="count" title={`${defectTodo} need you`}>{defectTodo}</span>}</NavLink>
            {isAdmin && <NavLink to="/users"><span className="ni"><Icon name="users" /></span>People</NavLink>}
          </nav>
          <div className="side-section">
            <div className="side-title">
              Projects
              {isManager && <button title="New project" onClick={() => navigate('/projects?new=1')}>+</button>}
            </div>
            {active.map((p) => (
              <NavLink key={p.id} to={`/projects/${p.id}`} className="side-project"
                       onMouseEnter={() => { prefetch(`/api/projects/${p.id}`); prefetch(`/api/projects/${p.id}/cases?status=ALL`); prefetch(`/api/projects/${p.id}/modules`) }}>
                <span className="pkey">{p.key}</span>
                <span className="pname">{p.name}</span>
                {p.myOpen > 0 && <span className="count" title={`${p.myOpen} waiting for you`}>{p.myOpen}</span>}
              </NavLink>
            ))}
            {projects && active.length === 0 && (
              <p className="side-empty">{isManager ? 'No projects yet.' : 'You are not on any project yet.'}</p>
            )}
          </div>
          <div className="side-user">
            <Avatar name={user.name} size={32} />
            <div className="side-user-info">
              <b>{user.name}</b>
              <span>{ROLE_LABELS[user.role]}</span>
            </div>
            <Menu label="⋯" align="up-right" items={[
              { label: 'Account & password', onClick: () => navigate('/account') },
              '-',
              { label: 'Log out', onClick: logout, danger: true },
            ]} />
          </div>
        </aside>
        <div className="main">
          <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
            <button className="nav-toggle" onClick={() => setNavOpen(!navOpen)} aria-label="Menu"><Icon name="menu" /></button>
            <nav className="crumbs" aria-label="Breadcrumb">
              {crumbs.map((c, i) => (
                <span key={i} className="row" style={{ gap: 6, minWidth: 0 }}>
                  {i > 0 && <span className="sep">/</span>}
                  {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <b>{c.label}</b>}
                </span>
              ))}
            </nav>
            {/* The only search button (the sidebar one was a duplicate); icon-only on small screens. */}
            <button className="btn btn-ghost btn-sm" onClick={() => setPalette(true)} aria-label="Search">
              <Icon name="search" size={14} /><span className="hide-sm"> Jump to… <kbd>Ctrl K</kbd></span>
            </button>
            <Bell />
          </header>
          <main className="content" key={pageKey}>{children}</main>
        </div>
        {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
      </div>
      {palette && <Palette projects={projects || []} onClose={() => setPalette(false)} />}
    </CrumbsCtx.Provider>
  )
}

/* ---------------- search / command palette ---------------- */

function Palette({ projects, onClose }) {
  const { isAdmin, isManager, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [version, tick] = useState(0)
  const listRef = useRef(null)

  // Make runs and cases searchable: load them for each project (cached after the first time).
  useEffect(() => {
    const visible = projects.filter((p) => !p.archived).slice(0, 12)
    const loads = visible.flatMap((p) => [`/api/projects/${p.id}/runs`, `/api/projects/${p.id}/cases?status=ALL`])
    loads.forEach((path) => prefetch(path))
    const t = setInterval(() => tick((x) => x + 1), 400)
    const stop = setTimeout(() => clearInterval(t), 4000)
    return () => { clearInterval(t); clearTimeout(stop) }
  }, [projects])

  const items = useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p]))
    const out = []
    const go = (to) => () => navigate(to)
    out.push({ group: 'Go to', icon: 'home', label: 'Dashboard', run: go('/') })
    out.push({ group: 'Go to', icon: 'grid', label: 'Projects', run: go('/projects') })
    out.push({ group: 'Go to', icon: 'bug', label: 'Defects', run: go('/defects') })
    if (isAdmin) out.push({ group: 'Go to', icon: 'users', label: 'People', run: go('/users') })
    out.push({ group: 'Go to', icon: 'user', label: 'Account & password', run: go('/account') })
    if (isManager) out.push({ group: 'Actions', icon: 'plus', label: 'New project', run: go('/projects?new=1') })
    for (const p of projects.filter((x) => !x.archived && x.myRole !== 'DEVELOPER')) {
      out.push({ group: 'Actions', icon: 'play', label: `New test run in ${p.name}`, sub: p.key, run: go(`/projects/${p.id}/runs/new`) })
      out.push({ group: 'Actions', icon: 'plus', label: `New test case in ${p.name}`, sub: p.key, run: go(`/projects/${p.id}?new=1`) })
    }
    for (const p of projects) {
      out.push({ group: 'Projects', icon: 'folder', label: p.name, sub: p.key + (p.archived ? ' · archived' : ''), run: go(`/projects/${p.id}`) })
    }
    const seenRuns = new Set()
    for (const [path, d] of cachedEntries()) {
      let m = path.match(/^\/api\/projects\/(\d+)\/runs$/)
      if (m && Array.isArray(d)) {
        for (const r of d) {
          if (seenRuns.has(r.id)) continue
          seenRuns.add(r.id)
          out.push({ group: 'Runs', icon: 'play', label: r.name, sub: `${r.projectKey} · ${r.status === 'COMPLETED' ? 'completed' : `${r.counts.total - r.counts.untested}/${r.counts.total} done`}`, run: go(`/runs/${r.id}`), weak: r.status === 'COMPLETED' })
        }
      }
      m = path.match(/^\/api\/projects\/(\d+)\/cases\?status=ALL$/)
      if (m && Array.isArray(d)) {
        const p = byId.get(Number(m[1]))
        for (const c of d) {
          out.push({ group: 'Test cases', icon: 'list', label: c.title, sub: c.key + (c.status === 'ARCHIVED' ? ' · archived' : ''), run: go(`/projects/${m[1]}?case=${c.id}`), search: `${c.key} ${c.title} ${c.tags.join(' ')} ${p?.name || ''}`, weak: true })
        }
      }
    }
    out.push({ group: 'Actions', icon: 'logout', label: 'Log out', run: logout })
    const order = ['Go to', 'Projects', 'Runs', 'Test cases', 'Actions']
    return out.sort((x, y) => order.indexOf(x.group) - order.indexOf(y.group))
  }, [projects, isAdmin, isManager, navigate, logout, version]) // eslint-disable-line react-hooks/exhaustive-deps

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const filtered = useMemo(() => {
    if (!words.length) return items.filter((i) => i.group === 'Go to' || i.group === 'Projects' || (i.group === 'Runs' && !i.weak) || i.label === 'New project').slice(0, 30)
    const caps = {}
    return items.filter((i) => {
      const hay = (i.search || `${i.label} ${i.sub || ''}`).toLowerCase()
      if (!words.every((w) => hay.includes(w))) return false
      caps[i.group] = (caps[i.group] || 0) + 1
      return caps[i.group] <= 8
    })
  }, [items, q]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setSel(0) }, [q])
  useEffect(() => { listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }, [sel])

  const choose = (i) => { onClose(); i.run() }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(filtered.length - 1, s + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
    else if (e.key === 'Enter' && filtered[sel]) { e.preventDefault(); choose(filtered[sel]) }
  }
  // Join the overlay stack so Esc closes only the palette, not a drawer open underneath.
  useEscape(onClose)

  // Close when the route changes underneath (e.g. browser back).
  const first = useRef(location.key)
  useEffect(() => { if (location.key !== first.current) onClose() }, [location.key, onClose])

  let lastGroup = null
  return (
    <div className="overlay palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Search">
        <div className="palette-input">
          <Icon name="search" />
          <input autoFocus placeholder="Search projects, runs, cases, or type a command…" value={q}
                 onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {filtered.length === 0 && <p className="muted" style={{ padding: 18, textAlign: 'center' }}>No results for “{q}”</p>}
          {filtered.map((i, k) => {
            const head = i.group !== lastGroup
            lastGroup = i.group
            return (
              <div key={`${i.group}-${i.label}-${i.sub}-${k}`}>
                {head && <div className="palette-group">{i.group}</div>}
                <button className={`palette-item ${k === sel ? 'on' : ''}`} onMouseMove={() => setSel(k)} onClick={() => choose(i)}>
                  <span className="pi-icon"><Icon name={i.icon} /></span>
                  <span className="pi-text">{i.label}</span>
                  {i.sub && <span className="pi-sub">{i.sub}</span>}
                </button>
              </div>
            )
          })}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  )
}
