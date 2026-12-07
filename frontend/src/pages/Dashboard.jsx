import { Link, useNavigate } from 'react-router-dom'
import { useApi, fmtDate, pct } from '../api.js'
import { useAuth } from '../App.jsx'
import { AvatarStack, Empty, ErrorBox, PriorityTag, ProgressBar, ResultPill, RunStatus, Skeleton } from '../ui/ui.jsx'

export default function Dashboard() {
  const { user, isManager } = useAuth()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi('/api/me/dashboard')
  const { data: projects } = useApi('/api/projects')

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const t = data?.myTotals
  const done = t ? t.total - t.untested - t.retest : 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greet}, {user.name.split(' ')[0]}</h1>
          <p>{data?.queue?.length ? `You have ${data.queue.length} case${data.queue.length === 1 ? '' : 's'} waiting.` : 'Here is what is happening across your projects.'}</p>
        </div>
        {isManager && <button className="btn" onClick={() => navigate('/projects?new=1')}>+ New project</button>}
      </div>

      <ErrorBox error={error} onRetry={reload} />

      <div className="stats">
        <div className="card stat"><b>{data?.projectCount ?? '–'}</b><span>Projects</span></div>
        <div className="card stat"><b>{data?.myRuns?.length ?? '–'}</b><span>My active runs</span></div>
        <div className="card stat"><b>{data?.queue?.length ?? '–'}</b><span>Cases waiting for me</span></div>
        <div className="card stat"><b>{t ? `${pct(done, t.total)}%` : '–'}</b><span>My cases done</span></div>
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head"><h3>My queue</h3><span className="muted small">Critical first</span></div>
          {loading && !data ? <Skeleton rows={5} /> : data?.queue?.length ? (
            <div className="list">
              {data.queue.map((q) => (
                <Link key={q.itemId} to={`/runs/${q.runId}?item=${q.itemId}`} className="list-item">
                  <span className="case-key">{q.caseKey}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="case-title">{q.title}</div>
                    <div className="muted small">{q.runName}{q.dueDate && ` · due ${fmtDate(q.dueDate)}`}</div>
                  </div>
                  <PriorityTag p={q.priority} />
                  {q.result === 'RETEST' && <ResultPill r="RETEST" />}
                </Link>
              ))}
            </div>
          ) : (
            <Empty icon="✓" title="All caught up">Cases assigned to you in active runs show up here.</Empty>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>My active runs</h3></div>
          {loading && !data ? <Skeleton rows={4} /> : data?.myRuns?.length ? (
            data.myRuns.map((r) => (
              <Link key={r.id} to={`/runs/${r.id}`} className="run-card">
                <div className="run-card-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="muted small">{r.projectKey} · {r.projectName}</div>
                    <b>{r.name}</b>
                  </div>
                  <RunStatus s={r.status} />
                </div>
                <ProgressBar counts={r.counts} />
                <div className="row between small muted">
                  <span>{r.counts.total - r.counts.untested}/{r.counts.total} done · mine {r.mine.total - r.mine.untested}/{r.mine.total}</span>
                  <AvatarStack people={r.team} />
                </div>
              </Link>
            ))
          ) : (
            <Empty icon="▶" title="No active runs">When someone adds you to a run's team, it appears here.</Empty>
          )}
        </section>
      </div>

      {projects?.length > 0 && (
        <section className="section" style={{ marginTop: 24 }}>
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2>Projects</h2>
            <Link to="/projects" className="small">See all →</Link>
          </div>
          <div className="grid-cards">
            {projects.filter((p) => !p.archived).slice(0, 6).map((p) => <ProjectCard key={p.id} p={p} />)}
          </div>
        </section>
      )}
    </>
  )
}

export function ProjectCard({ p }) {
  return (
    <Link to={`/projects/${p.id}`} className="card project-card">
      <div className="row between">
        <span className="pkey">{p.key}</span>
        <span className={`badge-role ${p.myRole === 'TEST_MANAGER' ? 'mgr' : ''}`}>{p.myRole === 'TEST_MANAGER' ? 'Manager' : 'Tester'}</span>
      </div>
      <div>
        <h3 style={{ fontSize: 16 }}>{p.name}{p.archived && <span className="muted small"> · archived</span>}</h3>
        <p>{p.description || 'No description'}</p>
      </div>
      <div className="mini-stats">
        <span><b>{p.moduleCount}</b> modules</span>
        <span><b>{p.caseCount}</b> cases</span>
        <span><b>{p.activeRuns}</b> active runs</span>
      </div>
      {p.myOpen > 0 && <span className="small" style={{ color: 'var(--brand)', fontWeight: 600 }}>{p.myOpen} waiting for you →</span>}
    </Link>
  )
}
