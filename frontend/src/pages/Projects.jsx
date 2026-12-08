import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, refresh, useApi } from '../api.js'
import { useAuth, useCrumbs } from '../App.jsx'
import { Empty, ErrorBox, Field, Icon, Modal, Segmented, Skeleton, useToast } from '../ui/ui.jsx'
import { ProjectCard } from './Dashboard.jsx'

export default function Projects() {
  const { isAdmin, isManager } = useAuth()
  const { data, error, loading, reload } = useApi('/api/projects')
  const [params, setParams] = useSearchParams()
  const [show, setShow] = useState('active')
  const [q, setQ] = useState('')
  const creating = params.get('new') === '1' && isManager
  useCrumbs([{ label: 'Projects' }])
  const archivedCount = (data || []).filter((p) => p.archived).length

  const list = (data || [])
    .filter((p) => (show === 'active' ? !p.archived : p.archived))
    .filter((p) => !q || `${p.key} ${p.name}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p>{data ? `${data.length - archivedCount} active${archivedCount ? ` · ${archivedCount} archived` : ''} · ` : ''}{isAdmin ? 'every project in the workspace' : 'projects you are a member of'}</p>
        </div>
        {isManager && <button className="btn" onClick={() => setParams({ new: '1' })}><Icon name="plus" size={15} /> New project</button>}
      </div>
      <div className="row row-wrap" style={{ marginBottom: 16 }}>
        <div className="search" style={{ width: 280 }}><input placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Segmented value={show} onChange={setShow} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: `Archived${archivedCount ? ` ${archivedCount}` : ''}` }]} />
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <div className="card"><Skeleton rows={6} /></div> : list.length ? (
        <div className="grid-cards">{list.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      ) : (
        <div className="card">
          <Empty icon="▦" title={q ? 'No matching projects' : show === 'archived' ? 'No archived projects' : 'No projects yet'}
                 action={isManager && !q && show === 'active' && <button className="btn" onClick={() => setParams({ new: '1' })}>Create a project</button>}>
            {!isManager && !q && show === 'active' ? 'Ask a Test Manager to add you to a project.' : null}
          </Empty>
        </div>
      )}
      {creating && <NewProject onClose={() => setParams({})} />}
    </>
  )
}

function NewProject({ onClose }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', key: '', description: '' })
  const [keyTouched, setKeyTouched] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  // Suggest a key from the name until the user edits it: "Shop app" -> SHOP
  const suggestKey = (name) => {
    const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean)
    if (!words.length) return ''
    const k = words.length === 1 ? words[0].slice(0, 4) : words.map((w) => w[0]).join('').slice(0, 5)
    return /^[A-Z]/.test(k) ? k : ''
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(form.key)) { setError('The key needs 2–10 letters or digits and must start with a letter'); return }
    setBusy(true)
    setError(null)
    try {
      const p = await api('/api/projects', { method: 'POST', body: { ...form, name: form.name.trim() } })
      refresh('/api/projects')
      toast(`Project ${p.key} created`)
      navigate(`/projects/${p.id}`)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title="New project" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" form="np" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button>
      </>
    }>
      <form id="np" className="stack" onSubmit={submit}>
        <Field label="Name">
          <input autoFocus required value={form.name} placeholder="Shop app"
                 onChange={(e) => setForm({ ...form, name: e.target.value, key: keyTouched ? form.key : suggestKey(e.target.value) })} />
        </Field>
        <Field label="Key" hint="used in case IDs like SHOP-42">
          <input required value={form.key} maxLength={10} placeholder="SHOP" style={{ textTransform: 'uppercase' }}
                 onChange={(e) => { setKeyTouched(true); setForm({ ...form, key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }) }} />
        </Field>
        <Field label="Description" hint="optional">
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        {error && <div className="error-box">{error}</div>}
      </form>
    </Modal>
  )
}
