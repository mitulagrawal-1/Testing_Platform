import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, refresh, useApi, PRIORITIES, PRIORITY_LABELS } from '../api.js'
import { useCrumbs } from '../App.jsx'
import { Avatar, Empty, ErrorBox, Field, PriorityTag, Segmented, Skeleton, Spinner, TagChip, useToast } from '../ui/ui.jsx'

const StepTitle = ({ n, done, children }) => (
  <h3 className="step-title"><span className={`num ${done ? 'done' : ''}`}>{done ? '✓' : n}</span>{children}</h3>
)
import { buildTree, modulePath, NO_MODULE } from './CasesTab.jsx'

/** Workflow 3: pick cases by module, tag and by hand, filter, preview, then create the run. */
export default function RunBuilder() {
  const { pid } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data: project } = useApi(`/api/projects/${pid}`)
  const { data: mods } = useApi(`/api/projects/${pid}/modules`)
  const { data: tags } = useApi(`/api/projects/${pid}/tags`)
  const { data: allCases } = useApi(`/api/projects/${pid}/cases`)
  const { data: members } = useApi(`/api/projects/${pid}/members`)

  const [details, setDetails] = useState({ name: '', description: '', build: '', dueDate: '' })
  const [sel, setSel] = useState({ moduleIds: [], tags: [], tagMatch: 'ANY', caseIds: [], priorities: [], excludeTags: [] })
  const [team, setTeam] = useState([])
  const [preview, setPreview] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [unticked, setUnticked] = useState(new Set())
  const [manualQ, setManualQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const nameRef = useRef(null)

  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project?.name || '…', to: `/projects/${pid}/runs` }, { label: 'New run' }])
  const { roots, byId } = useMemo(() => buildTree(mods || []), [mods])
  const looseCount = (allCases || []).filter((c) => c.moduleId == null).length
  const hasPick = sel.moduleIds.length || sel.tags.length || sel.caseIds.length

  // Live preview: re-ask the server shortly after the selection changes.
  useEffect(() => {
    if (!hasPick) { setPreview([]); setLoadingPreview(false); return undefined }
    let current = true
    setLoadingPreview(true)
    const t = setTimeout(() => {
      api(`/api/projects/${pid}/runs/preview`, { method: 'POST', body: sel })
        .then((d) => current && setPreview(d))
        .catch((e) => current && toast(e.message, 'error'))
        .finally(() => current && setLoadingPreview(false))
    }, 200)
    return () => { current = false; clearTimeout(t) }
  }, [sel, pid, hasPick, toast])

  const toggleIn = (key, v) => setSel((s) => ({ ...s, [key]: s[key].includes(v) ? s[key].filter((x) => x !== v) : [...s[key], v] }))

  const finalCases = (preview || []).filter((c) => !unticked.has(c.id))
  const perModule = useMemo(() => {
    const m = new Map()
    for (const c of preview || []) {
      const k = c.moduleId
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(c)
    }
    return [...m.entries()]
  }, [preview])

  const manualMatches = manualQ.trim()
    ? (allCases || []).filter((c) => `${c.key} ${c.title}`.toLowerCase().includes(manualQ.toLowerCase())).slice(0, 8)
    : []

  const create = async () => {
    if (!details.name.trim()) { setError('Give the run a name'); nameRef.current?.focus(); return }
    setBusy(true)
    setError(null)
    try {
      const run = await api(`/api/projects/${pid}/runs`, {
        method: 'POST',
        body: { ...details, name: details.name.trim(), dueDate: details.dueDate || null, caseIds: finalCases.map((c) => c.id), teamIds: team },
      })
      toast(`Run created with ${finalCases.length} cases`)
      refresh(`/api/projects/${pid}/runs`)
      refresh('/api/projects')
      refresh('/api/me/dashboard')
      navigate(`/runs/${run.id}${team.length ? '?assign=1' : ''}`)
    } catch (e) { setError(e.message); setBusy(false) }
  }

  if (!project || !mods || !tags) return <div className="card"><Skeleton rows={8} /></div>

  return (
    <>
      <div className="page-head">
        <div><h1>New test run</h1></div>
      </div>
      {project.archived && <div className="banner" style={{ marginBottom: 14 }}>This project is archived, so no new runs can be created.</div>}
      {!project.caseCount && (
        <div className="banner" style={{ marginBottom: 14 }}>This project has no active test cases yet. <Link to={`/projects/${pid}?new=1`}>Write the first one</Link>.</div>
      )}

      <div className="builder">
        <div className="builder-left">
          <section className="card card-pad stack">
            <StepTitle n={1} done={!!details.name.trim()}>Details</StepTitle>
            <Field label="Name"><input ref={nameRef} autoFocus maxLength={200} placeholder="Release 2.3 – Smoke" value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} /></Field>
            <div className="grid-2">
              <Field label="Build / version" hint="optional"><input placeholder="2.3.0" value={details.build} onChange={(e) => setDetails({ ...details, build: e.target.value })} /></Field>
              <Field label="Due date" hint="optional"><input type="date" value={details.dueDate} onChange={(e) => setDetails({ ...details, dueDate: e.target.value })} /></Field>
            </div>
            <Field label="Description" hint="optional"><textarea rows={2} value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} /></Field>
          </section>

          <section className="card card-pad stack">
            <StepTitle n={2} done={finalCases.length > 0}>Pick cases</StepTitle>
            <div className="pick-group">
              <h4>By module</h4>
              {roots.length || looseCount ? (
                <div className="check-tree">
                  {[...byId.values()].sort((a, b) => modulePath(byId, a.id).localeCompare(modulePath(byId, b.id))).map((m) => (
                    <label key={m.id} className="check-row" style={{ paddingLeft: 6 + (m.depth - 1) * 16 }}>
                      <input type="checkbox" checked={sel.moduleIds.includes(m.id)} onChange={() => toggleIn('moduleIds', m.id)} />
                      {m.name}<span className="tc">{m.total}</span>
                    </label>
                  ))}
                  {looseCount > 0 && (
                    <label className="check-row">
                      <input type="checkbox" checked={sel.moduleIds.includes(null)} onChange={() => toggleIn('moduleIds', null)} />
                      {NO_MODULE}<span className="tc">{looseCount}</span>
                    </label>
                  )}
                </div>
              ) : <p className="muted small">No modules yet.</p>}
            </div>
            <div className="pick-group">
              <h4>
                By tag
                <Segmented size="sm" value={sel.tagMatch} onChange={(v) => setSel({ ...sel, tagMatch: v })} options={[{ value: 'ANY', label: 'Any' }, { value: 'ALL', label: 'All' }]} />
              </h4>
              <div className="chips">
                {tags.length ? tags.map((t) => <TagChip key={t.id} name={`${t.name} ${t.caseCount}`} active={sel.tags.includes(t.name)} onClick={() => toggleIn('tags', t.name)} />)
                  : <span className="muted small">No tags yet.</span>}
              </div>
              {sel.tags.length > 1 && <p className="muted small" style={{ marginTop: 6 }}>{sel.tagMatch === 'ANY' ? `Cases with ${sel.tags.map((t) => `#${t}`).join(' OR ')}` : `Cases with ${sel.tags.map((t) => `#${t}`).join(' AND ')}`}</p>}
            </div>
            <div className="pick-group">
              <h4>One by one</h4>
              <div className="search"><input placeholder="Search a case by title or ID" value={manualQ} onChange={(e) => setManualQ(e.target.value)} /></div>
              {manualMatches.length > 0 && (
                <div className="check-tree" style={{ marginTop: 6 }}>
                  {manualMatches.map((c) => (
                    <label key={c.id} className="check-row">
                      <input type="checkbox" checked={sel.caseIds.includes(c.id)} onChange={() => toggleIn('caseIds', c.id)} />
                      <span className="case-key">{c.key}</span>{c.title}
                    </label>
                  ))}
                </div>
              )}
              {sel.caseIds.length > 0 && <p className="muted small" style={{ marginTop: 6 }}>{sel.caseIds.length} picked by hand · <button className="link-btn" onClick={() => setSel({ ...sel, caseIds: [] })}>clear</button></p>}
            </div>
          </section>

          <section className="card card-pad stack">
            <StepTitle n={3} done={sel.priorities.length > 0 || sel.excludeTags.length > 0}>Filters <span className="muted small" style={{ fontWeight: 400 }}>optional</span></StepTitle>
            <div className="pick-group">
              <h4>Only these priorities</h4>
              <div className="chips">
                {PRIORITIES.map((p) => <span key={p} className={`chip chip-click ${sel.priorities.includes(p) ? 'chip-active' : ''}`} onClick={() => toggleIn('priorities', p)}>{PRIORITY_LABELS[p]}</span>)}
              </div>
            </div>
            <div className="pick-group">
              <h4>Leave out tags</h4>
              <div className="chips">
                {tags.map((t) => <span key={t.id} className={`chip chip-click ${sel.excludeTags.includes(t.name) ? 'chip-active' : ''}`} onClick={() => toggleIn('excludeTags', t.name)}>not #{t.name}</span>)}
              </div>
            </div>
          </section>

          <section className="card card-pad stack">
            <StepTitle n={4} done={team.length > 0}>Team <span className="muted small" style={{ fontWeight: 400 }}>optional, you can assign later</span></StepTitle>
            <div className="people-pick">
              {/* Developers can't be on a run's team (the server rejects them). */}
              {(members || []).filter((m) => m.role !== 'DEVELOPER').map((m) => (
                <button type="button" key={m.userId} className={`person ${team.includes(m.userId) ? 'on' : ''}`}
                        onClick={() => setTeam((t) => (t.includes(m.userId) ? t.filter((x) => x !== m.userId) : [...t, m.userId]))}>
                  <Avatar name={m.name} size={24} />{m.name}
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="card preview">
          <div className="preview-head">
            <div className="row between">
              <div>
                <div className="eyebrow">Preview</div>
                <div className="preview-count">{finalCases.length} <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>cases</span></div>
              </div>
              {loadingPreview && <Spinner />}
            </div>
            {perModule.length > 0 && (
              <div className="chips">
                {perModule.map(([mid, list]) => <span key={mid} className="chip">{byId.get(mid)?.name || NO_MODULE} · {list.filter((c) => !unticked.has(c.id)).length}</span>)}
              </div>
            )}
            {error && <div className="error-box">{error}</div>}
            <button className="btn btn-lg btn-block" disabled={busy || !finalCases.length || project.archived} onClick={create}>
              {busy ? 'Creating…' : `Create run with ${finalCases.length} case${finalCases.length === 1 ? '' : 's'}`}
            </button>
          </div>
          <div className="preview-body">
            {!hasPick ? (
              <Empty icon="☰" title="Nothing picked yet">Tick modules, choose tags, or search for single cases on the left.</Empty>
            ) : preview && preview.length === 0 && !loadingPreview ? (
              <Empty icon="∅" title="No cases match">Try another tag rule or loosen the filters.</Empty>
            ) : perModule.map(([mid, list]) => (
              <div key={mid}>
                <div className="mod-group"><span>{modulePath(byId, mid) || NO_MODULE}</span><span>{list.length}</span></div>
                {list.map((c) => (
                  <label key={c.id} className={`pv-row ${unticked.has(c.id) ? 'off' : ''}`}>
                    <input type="checkbox" checked={!unticked.has(c.id)}
                           onChange={() => setUnticked((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })} />
                    <span className="case-key">{c.key}</span>
                    <span className="case-title grow">{c.title}</span>
                    <PriorityTag p={c.priority} />
                  </label>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
