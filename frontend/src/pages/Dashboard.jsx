import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { prefetch, useApi, fmtDate, pct, PROJECT_ROLE_LABELS } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import {
  AvatarStack, DefectPill, Empty, ErrorBox, Icon, PriorityTag, ProgressBar, ResultPill, Ring, RunKind, RunStatus, Skeleton,
} from '../ui/ui.jsx'
import { needsMe } from './Defects.jsx'

export default function Dashboard() {
  const { user, isManager } = useAuth()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi('/api/me/dashboard')
  const { data: projects } = useApi('/api/projects')
  const { data: defects } = useApi('/api/me/defects')
  const myDefects = (defects || []).filter((d) => needsMe(d, user))
  const isDev = user.role === 'DEVELOPER'
  const [showAll, setShowAll] = useState(false)
  useCrumbs([{ label: 'Dashboard' }])

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const t = data?.myTotals
  const done = t ? t.total - t.untested - t.retest : 0
  const queue = data?.queue || []
  const next = queue[0]

  // Group the queue by run, keeping the server's order (critical first).
  const groups = []
  for (const q of showAll ? queue : queue.slice(0, 10)) {
    let g = groups.find((x) => x.runId === q.runId)
    if (!g) groups.push((g = { runId: q.runId, runName: q.runName, dueDate: q.dueDate, kind: q.runKind, items: [] }))
    g.items.push(q)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greet}, {user.name.split(' ')[0]}</h1>
          <p>{isDev
            ? (defects ? (myDefects.length ? `${myDefects.length} defect${myDefects.length === 1 ? ' needs' : 's need'} your attention.` : 'No defects waiting for you.') : 'Loading your work…')
            : loading ? 'Loading your work…' : queue.length ? `${queue.length} case${queue.length === 1 ? ' is' : 's are'} waiting for you.` : 'You are all caught up.'}</p>
        </div>
        {isManager && <button className="btn" onClick={() => navigate('/projects?new=1')}><Icon name="plus" size={15} /> New project</button>}
      </div>

      <ErrorBox error={error} onRetry={reload} />

      {next && (
        <section className="card continue">
          <Ring value={t?.total ? done / t.total : 0} size={74} stroke={8} color="#fff" label={`${pct(done, t?.total)}%`} sub="done" />
          <div className="grow" style={{ minWidth: 220 }}>
            <h2>Continue testing</h2>
            <p>Next up: <b style={{ color: '#fff' }}>{next.caseKey} · {next.title}</b> in {next.runName}</p>
          </div>
          <Link to={`/runs/${next.runId}?item=${next.itemId}`} className="btn btn-lg" onMouseEnter={() => { prefetch(`/api/runs/${next.runId}`); prefetch(`/api/run-items/${next.itemId}`) }}>
            Start <Icon name="arrow" size={16} />
          </Link>
        </section>
      )}

      {myDefects.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <h3>{isDev ? 'Defects to fix' : 'Fixes waiting for your retest'}</h3>
            <Link to="/defects" className="small">All defects →</Link>
          </div>
          <div className="list">
            {myDefects.slice(0, 8).map((d) => (
              <Link key={d.id} to={d.status === 'FIXED' && d.retestRunId && !isDev ? `/runs/${d.retestRunId}?item=${d.retestItemId}` : `/defects/${d.id}`} className="list-item"
                    onMouseEnter={() => prefetch(`/api/defects/${d.id}`)}>
                <span className="case-key">{d.key}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="case-title">{d.title}</div>
                  <div className="muted small">{d.projectKey} · {d.caseKey}{isDev ? ` · from ${d.reportedBy?.name}` : d.assignee ? ` · fixed by ${d.assignee.name}` : ''}</div>
                </div>
                <PriorityTag p={d.severity} />
                <DefectPill s={d.status} />
                <span className="go"><Icon name="arrow" size={15} /></span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {isDev && defects && !myDefects.length && (
        <section className="card" style={{ marginBottom: 16 }}>
          <Empty icon="✓" title="No defects waiting for you">When a tester assigns you a defect, it shows up here and in your notifications.</Empty>
        </section>
      )}

      {!isDev && <>
      <div className="stats">
        <Stat icon="folder" value={data?.projectCount} label="Projects" />
        <Stat icon="play" tone="info" value={data?.myRuns?.length} label="My active runs" />
        <Stat icon="clock" tone="warn" value={data ? queue.length : null} label="Waiting for me" />
        <Stat icon="check" tone="ok" value={t ? `${pct(done, t.total)}%` : null} label={t ? `My cases done · ${done}/${t.total}` : 'My cases done'} />
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head"><h3>My queue</h3><span className="muted small">Critical first</span></div>
          {loading ? <Skeleton rows={5} /> : groups.length ? (
            <>
              {groups.map((g) => (
                <div key={g.runId}>
                  <div className="mod-group" style={{ position: 'static' }}>
                    <span className="row" style={{ gap: 6 }}><Link to={`/runs/${g.runId}`} style={{ color: 'inherit' }}>{g.runName}</Link>{g.kind === 'RETEST' && <RunKind k="RETEST" />}</span>
                    <span>{g.dueDate ? `due ${fmtDate(g.dueDate)}` : ''}</span>
                  </div>
                  <div className="list">
                    {g.items.map((q) => (
                      <Link key={q.itemId} to={`/runs/${q.runId}?item=${q.itemId}`} className="list-item"
                            onMouseEnter={() => { prefetch(`/api/runs/${q.runId}`); prefetch(`/api/run-items/${q.itemId}`) }}>
                        <span className="case-key">{q.caseKey}</span>
                        <div className="grow" style={{ minWidth: 0 }}><div className="case-title">{q.title}</div></div>
                        {q.result === 'RETEST' && <ResultPill r="RETEST" />}
                        <PriorityTag p={q.priority} />
                        <span className="go"><Icon name="arrow" size={15} /></span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
              {queue.length > 10 && (
                <div style={{ padding: 12, textAlign: 'center', borderTop: '1px solid var(--line-2)' }}>
                  <button className="link-btn" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${queue.length}`}</button>
                </div>
              )}
            </>
          ) : (
            <Empty icon="✓" title="All caught up">Cases assigned to you in active runs show up here.</Empty>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>My active runs</h3></div>
          {loading ? <Skeleton rows={4} /> : data?.myRuns?.length ? (
            data.myRuns.map((r) => (
              <Link key={r.id} to={`/runs/${r.id}`} className="run-card" onMouseEnter={() => prefetch(`/api/runs/${r.id}`)}>
                <div className="run-card-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="muted small">{r.projectKey} · {r.projectName}</div>
                    <b>{r.name}</b>
                  </div>
                  <span className="row" style={{ gap: 6 }}>{r.kind === 'RETEST' && <RunKind k="RETEST" />}<RunStatus s={r.status} /></span>
                </div>
                <ProgressBar counts={r.counts} />
                <div className="row between small muted">
                  <span>{r.counts.total - r.counts.untested}/{r.counts.total} done{r.mine.total > 0 && ` · mine ${r.mine.total - r.mine.untested}/${r.mine.total}`}</span>
                  <AvatarStack people={r.team} />
                </div>
              </Link>
            ))
          ) : (
            <Empty icon="▶" title="No active runs">When someone adds you to a run's team, it appears here.</Empty>
          )}
        </section>
      </div>
      </>}

      {projects && (
        <section className="section" style={{ marginTop: 26 }}>
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2>Projects</h2>
            <Link to="/projects" className="small">See all →</Link>
          </div>
          {projects.filter((p) => !p.archived).length ? (
            <div className="grid-cards">
              {projects.filter((p) => !p.archived).slice(0, 6).map((p) => <ProjectCard key={p.id} p={p} />)}
            </div>
          ) : (
            <div className="card">
              <Empty icon="▦" title={isManager ? 'Create your first project' : 'No projects yet'}
                     action={isManager && <button className="btn" onClick={() => navigate('/projects?new=1')}>New project</button>}>
                {isManager ? 'A project holds modules, test cases and runs, for example one per app.' : 'Ask a Test Manager to add you to a project.'}
              </Empty>
            </div>
          )}
        </section>
      )}
    </>
  )
}

function Stat({ icon, tone = '', value, label }) {
  return (
    <div className="card stat">
      <span className={`stat-icon ${tone}`}><Icon name={icon} /></span>
      <div className="stat-text"><b>{value ?? '–'}</b><span>{label}</span></div>
    </div>
  )
}

export function ProjectCard({ p }) {
  return (
    <Link to={`/projects/${p.id}`} className="card project-card"
          onMouseEnter={() => { prefetch(`/api/projects/${p.id}`); prefetch(`/api/projects/${p.id}/cases?status=ALL`); prefetch(`/api/projects/${p.id}/modules`) }}>
      <div className="row between">
        <span className="pkey">{p.key}</span>
        <span className={`badge-role ${p.myRole === 'TEST_MANAGER' ? 'mgr' : p.myRole === 'DEVELOPER' ? 'dev' : ''}`}>{PROJECT_ROLE_LABELS[p.myRole] || 'Tester'}</span>
      </div>
      <div>
        <h3 style={{ fontSize: 16 }}>{p.name}{p.archived && <span className="muted small"> · archived</span>}</h3>
        <p>{p.description || 'No description'}</p>
      </div>
      <div className="mini-stats">
        <span><b>{p.moduleCount}</b> modules</span>
        <span><b>{p.caseCount}</b> cases</span>
        <span><b>{p.activeRuns}</b> active runs</span>
        {p.openDefects > 0 && <span style={{ color: 'var(--bad)' }}><b>{p.openDefects}</b> open defects</span>}
        {p.myOpen > 0 && <span style={{ color: 'var(--brand)', fontWeight: 600, marginLeft: 'auto' }}>{p.myOpen} for you →</span>}
      </div>
    </Link>
  )
}
