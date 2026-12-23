import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, prefetch, refresh, useApi, CASE_TYPES, PRIORITIES, PRIORITY_LABELS, envText, fmtDate, fmtDateTime } from '../api.js'
import {
  Avatar, Drawer, Empty, ErrorBox, Field, Icon, Menu, Modal, Pager, PriorityTag, ResultPill, Segmented, Skeleton, SortTh, Spinner, TagChip, TagInput,
  useConfirm, useTable, useToast,
} from '../ui/ui.jsx'
import { ImportCases } from './ImportCsv.jsx'

export const NO_MODULE = 'No module'

/** Builds [{...module, children, depth, total}] from the flat list; total counts cases in sub-modules too. */
export function buildTree(modules) {
  const byId = new Map(modules.map((m) => [m.id, { ...m, children: [] }]))
  const roots = []
  for (const m of byId.values()) (m.parentId && byId.has(m.parentId) ? byId.get(m.parentId).children : roots).push(m)
  const walk = (n, depth) => { n.depth = depth; n.total = n.caseCount + n.children.reduce((s, c) => s + walk(c, depth + 1), 0); return n.total }
  roots.forEach((r) => walk(r, 1))
  return { roots, byId }
}

/** "Checkout › Payment" */
export function modulePath(byId, id) {
  const parts = []
  let cur = byId.get(id)
  while (cur) { parts.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : null }
  return parts.join(' › ')
}

export function subtreeIds(byId, id) {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const m of byId.values()) if (m.parentId && out.has(m.parentId) && !out.has(m.id)) { out.add(m.id); grew = true }
  }
  return out
}

export default function CasesTab({ project, onChange }) {
  const pid = project.id
  const isPM = project.myRole === 'TEST_MANAGER'
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const mods = useApi(`/api/projects/${pid}/modules`)
  const casesApi = useApi(`/api/projects/${pid}/cases?status=ALL`)
  const tagsApi = useApi(`/api/projects/${pid}/tags`)

  // A module id, 'none' for cases without a module, or null for all cases.
  const moduleParam = params.get('module')
  const moduleId = moduleParam === 'none' ? 'none' : moduleParam ? Number(moduleParam) : null
  const tag = params.get('tag')
  const openCase = params.get('case')
  const creating = params.get('new') === '1' && !!mods.data
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('ACTIVE')
  const [prio, setPrio] = useState('')
  const [selected, setSelected] = useState(new Set())

  const setParam = (k, v) => setParams((p) => { const n = new URLSearchParams(p); v == null || v === '' ? n.delete(k) : n.set(k, v); return n })

  const { roots, byId } = useMemo(() => buildTree(mods.data || []), [mods.data])
  const inModules = useMemo(() => (moduleId === 'none' ? new Set([null]) : moduleId && byId.size ? subtreeIds(byId, moduleId) : null), [moduleId, byId])

  const list = useMemo(() => (casesApi.data || []).filter((c) =>
    c.status === status
    && (!inModules || inModules.has(c.moduleId))
    && (!tag || c.tags.includes(tag))
    && (!prio || c.priority === prio)
    && (!q || `${c.key} ${c.title}`.toLowerCase().includes(q.toLowerCase()))), [casesApi.data, status, inModules, tag, prio, q])

  const table = useTable(list, {
    key: (c) => c.key,
    title: (c) => c.title,
    module: (c) => modulePath(byId, c.moduleId) || null,
    priority: (c) => PRIORITIES.indexOf(c.priority),
    updated: (c) => new Date(c.updatedAt),
  })
  const { setPage } = table

  useEffect(() => { setSelected(new Set()); setPage(0) }, [moduleId, tag, status, prio, q, setPage])
  // Cases archived or deleted elsewhere (e.g. from the drawer) must drop out of the bulk selection.
  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(list.map((c) => c.id))
      const kept = [...s].filter((id) => ids.has(id))
      return kept.length === s.size ? s : new Set(kept)
    })
  }, [list])

  const reloadAll = () => { mods.reload(); casesApi.reload(); tagsApi.reload(); onChange?.(); refresh('/api/projects') }
  const readOnly = project.archived

  // The header checkbox covers the page on screen; the bulk bar offers the rest.
  const allSelected = table.rows.every((c) => selected.has(c.id))
  const toggleAll = () => setSelected((s) => { const n = new Set(s); table.rows.forEach((c) => (allSelected ? n.delete(c.id) : n.add(c.id))); return n })
  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  const bulk = async (body, msg) => {
    try {
      await api(`/api/projects/${pid}/cases/bulk`, { method: 'POST', body: { caseIds: [...selected], ...body } })
      toast(msg)
      setSelected(new Set())
      reloadAll()
    } catch (e) { toast(e.message, 'error') }
  }

  const [tagModal, setTagModal] = useState(null) // 'add' | 'remove'
  const [importing, setImporting] = useState(false)

  return (
    <div className="workspace">
      <ModuleTree project={project} roots={roots} byId={byId} loading={!mods.data} selected={moduleId}
                  looseCases={(casesApi.data || []).filter((c) => c.status === 'ACTIVE' && c.moduleId == null).length}
                  totalCases={(casesApi.data || []).filter((c) => c.status === 'ACTIVE').length}
                  onSelect={(id) => setParam('module', id)} onChanged={reloadAll} />

      <div>
        <section className="card">
          <div className="toolbar">
            <div className="search"><input placeholder="Search by title or ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select value={prio} onChange={(e) => setPrio(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Any priority</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </select>
            <Segmented size="sm" value={status} onChange={setStatus} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'ARCHIVED', label: 'Archived' }]} />
            {!readOnly && <button className="btn btn-ghost" onClick={() => setImporting(true)}>Import CSV</button>}
            {!readOnly && (
              <button className="btn" onClick={() => setParam('new', '1')}><Icon name="plus" size={15} /> New case</button>
            )}
          </div>
          {tagsApi.data?.length > 0 && (
            <div className="tag-filter">
              {tagsApi.data.filter((t) => t.caseCount > 0).map((t) => (
                <TagChip key={t.id} name={`${t.name} ${t.caseCount}`} active={tag === t.name} onClick={() => setParam('tag', tag === t.name ? null : t.name)} />
              ))}
            </div>
          )}
          <div style={{ padding: '10px 14px 4px' }} className="row between small muted">
            <span>
              {moduleId && byId.get(moduleId) ? <b style={{ color: 'var(--ink)' }}>{modulePath(byId, moduleId)}</b> : moduleId === 'none' ? <b style={{ color: 'var(--ink)' }}>{NO_MODULE}</b> : 'All modules'}
              {tag && <> · #{tag}</>} · {list.length} case{list.length === 1 ? '' : 's'}
            </span>
            {(moduleId || tag || q || prio) && <button className="link-btn" onClick={() => { setParams({}); setQ(''); setPrio('') }}>Clear filters</button>}
          </div>
          <ErrorBox error={casesApi.error} onRetry={casesApi.reload} />
          {casesApi.loading || !mods.data ? <Skeleton rows={6} /> : list.length ? (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    {!readOnly && <th className="w-check"><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all on this page" /></th>}
                    <SortTh table={table} col="key">ID</SortTh>
                    <SortTh table={table} col="title">Title</SortTh>
                    <SortTh table={table} col="module" className="hide-sm">Module</SortTh>
                    <SortTh table={table} col="priority">Priority</SortTh>
                    <SortTh table={table} col="updated" className="hide-sm">Updated</SortTh>
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((c) => (
                    <tr key={c.id} className={`click ${selected.has(c.id) ? 'sel' : ''} ${String(c.id) === openCase ? 'current' : ''}`} onClick={() => setParam('case', c.id)}
                        onMouseEnter={() => prefetch(`/api/cases/${c.id}`)}>
                      {!readOnly && <td className="w-check" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.key}`} /></td>}
                      <td className="case-key">{c.key}</td>
                      <td>
                        <div className="case-title">{c.title}</div>
                        {c.tags.length > 0 && <div className="case-meta">{c.tags.map((t) => <TagChip key={t} name={t} />)}</div>}
                      </td>
                      <td className="hide-sm muted">{modulePath(byId, c.moduleId) || '–'}</td>
                      <td><PriorityTag p={c.priority} /></td>
                      <td className="hide-sm muted small">{fmtDate(c.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager table={table} />
            </div>
          ) : (
            <Empty icon="✎" title={q || tag || prio ? 'No matching cases' : status === 'ARCHIVED' ? 'No archived cases' : 'No test cases here yet'}
                   action={!q && !tag && !prio && status === 'ACTIVE' && !readOnly && <button className="btn" onClick={() => setParam('new', '1')}>Write the first case</button>} />
          )}
        </section>

        {selected.size > 0 && !readOnly && (
          <div className="bulkbar">
            <b>{selected.size} selected</b>
            {selected.size < list.length && <button className="btn btn-sm btn-ghost" onClick={() => setSelected(new Set(list.map((c) => c.id)))}>Select all {list.length}</button>}
            <button className="btn btn-sm btn-ghost" onClick={() => setTagModal('add')}>+ Tag</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setTagModal('remove')}>− Tag</button>
            <select value="" onChange={(e) => e.target.value && bulk({ priority: e.target.value }, `Priority set to ${PRIORITY_LABELS[e.target.value]}`)}>
              <option value="">Priority…</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </select>
            <select value="" onChange={(e) => e.target.value && bulk({ moduleId: Number(e.target.value) }, `Moved to ${byId.get(Number(e.target.value))?.name}`)}>
              <option value="">Move to…</option>
              {[...byId.values()].map((m) => <option key={m.id} value={m.id}>{modulePath(byId, m.id)}</option>)}
            </select>
            {isPM && (status === 'ACTIVE'
              ? <button className="btn btn-sm btn-ghost" onClick={() => bulk({ status: 'ARCHIVED' }, `${selected.size} archived`)}>Archive</button>
              : <button className="btn btn-sm btn-ghost" onClick={() => bulk({ status: 'ACTIVE' }, `${selected.size} restored`)}>Restore</button>)}
            {isPM && (
              <button className="btn btn-sm btn-danger" onClick={async () => {
                if (!(await confirm(`Delete ${selected.size} case${selected.size === 1 ? '' : 's'}?`, 'This cannot be undone. Cases that are used in runs are skipped; archive those instead.', { danger: true, ok: 'Delete' }))) return
                const res = await Promise.allSettled([...selected].map((id) => api(`/api/cases/${id}`, { method: 'DELETE' })))
                const ok = res.filter((r) => r.status === 'fulfilled').length
                // Only a 409 means "used in runs"; anything else is a real error worth showing.
                const failed = res.filter((r) => r.status === 'rejected').map((r) => r.reason)
                const inUse = failed.filter((e) => e.status === 409).length
                const other = failed.filter((e) => e.status !== 409)
                const parts = [`${ok} deleted`]
                if (inUse) parts.push(`${inUse} skipped (used in runs: archive those instead)`)
                if (other.length) parts.push(`${other.length} failed: ${other[0].message}`)
                toast(parts.join(', '), other.length || (failed.length && !ok) ? 'error' : 'ok')
                setSelected(new Set())
                reloadAll()
              }}>Delete</button>
            )}
            <button className="icon-btn" style={{ color: '#fff' }} onClick={() => setSelected(new Set())} aria-label="Clear selection">✕</button>
          </div>
        )}
      </div>

      {importing && <ImportCases project={project} onClose={() => setImporting(false)} onDone={() => { setImporting(false); reloadAll() }} />}
      {tagModal && (
        <BulkTags mode={tagModal} count={selected.size} suggestions={(tagsApi.data || []).map((t) => t.name)} onClose={() => setTagModal(null)}
                  onApply={(tags) => { setTagModal(null); bulk(tagModal === 'add' ? { addTags: tags } : { removeTags: tags }, `Tags ${tagModal === 'add' ? 'added' : 'removed'}`) }} />
      )}

      {(creating || openCase) && (
        <CaseDrawer key={openCase || 'new'} project={project} caseId={openCase ? Number(openCase) : null} byId={byId}
                    defaultModule={moduleId === 'none' ? null : moduleId} tagSuggestions={(tagsApi.data || []).map((t) => t.name)} readOnly={readOnly}
                    onClose={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('case'); n.delete('new'); return n })}
                    onSaved={(c) => {
                      reloadAll()
                      setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); n.set('case', c.id); return n })
                    }}
                    onDeleted={() => { reloadAll(); setParam('case', null) }} />
      )}
    </div>
  )
}

/* ---------------- module tree ---------------- */

function ModuleTree({ project, roots, byId, loading, selected, totalCases, looseCases, onSelect, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const isPM = project.myRole === 'TEST_MANAGER'
  const [collapsed, setCollapsed] = useState(new Set())
  const [adding, setAdding] = useState(null) // 'root' | parentId
  const [renaming, setRenaming] = useState(null)

  const [busy, setBusy] = useState(false)
  const create = async (name, parentId) => {
    if (busy) return
    setBusy(true)
    try {
      const m = await api(`/api/projects/${project.id}/modules`, { method: 'POST', body: { name, parentId } })
      toast(`Module ${name} added`)
      setAdding(null)
      onChanged()
      onSelect(m.id)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  const rename = async (m, name) => {
    if (name === m.name) { setRenaming(null); return }
    try {
      await api(`/api/modules/${m.id}`, { method: 'PUT', body: { name, description: m.description, parentId: m.parentId } })
      setRenaming(null)
      onChanged()
    } catch (e) { toast(e.message, 'error') }
  }
  const remove = async (m) => {
    if (!(await confirm(`Delete module ${m.name}?`, 'Only empty modules can be deleted.', { danger: true, ok: 'Delete' }))) return
    try {
      await api(`/api/modules/${m.id}`, { method: 'DELETE' })
      toast(`Module ${m.name} deleted`)
      if (selected === m.id) onSelect(null)
      onChanged()
    } catch (e) { toast(e.message, 'error') }
  }

  const renderNode = (m) => {
    const open = !collapsed.has(m.id)
    return (
      <div key={m.id}>
        {renaming === m.id ? (
          <InlineInput initial={m.name} indent={m.depth} onSubmit={(v) => rename(m, v)} onCancel={() => setRenaming(null)} />
        ) : (
          <div className={`tree-node ${selected === m.id ? 'active' : ''}`} style={{ paddingLeft: 6 + (m.depth - 1) * 14 }} onClick={() => onSelect(m.id)}>
            <span className="tw" onClick={(e) => { e.stopPropagation(); setCollapsed((s) => { const n = new Set(s); n.has(m.id) ? n.delete(m.id) : n.add(m.id); return n }) }}>
              {m.children.length ? (open ? '▾' : '▸') : '•'}
            </span>
            <span className="tn">{m.name}</span>
            <span className="tc">{m.total}</span>
            {!project.archived && <Menu items={[
              m.depth < 3 && { label: 'Add sub-module', onClick: () => { setAdding(m.id); setCollapsed((s) => { const n = new Set(s); n.delete(m.id); return n }) } },
              { label: 'Rename', onClick: () => setRenaming(m.id) },
              isPM && { label: 'Delete', danger: true, onClick: () => remove(m) },
            ]} />}
          </div>
        )}
        {open && m.children.map(renderNode)}
        {adding === m.id && <InlineInput placeholder="Sub-module name" indent={m.depth + 1} onSubmit={(v) => create(v, m.id)} onCancel={() => setAdding(null)} />}
      </div>
    )
  }

  return (
    <aside className="card tree">
      <div className="tree-head">
        <b>Modules</b>
        {!project.archived && <button className="btn btn-sm btn-soft" onClick={() => setAdding('root')}>+ Add</button>}
      </div>
      <div className={`tree-node ${!selected ? 'active' : ''}`} onClick={() => onSelect(null)}>
        <span className="tw">◎</span><span className="tn">All cases</span><span className="tc">{totalCases}</span>
      </div>
      {loading ? <Spinner /> : roots.map(renderNode)}
      {(looseCases > 0 || selected === 'none') && (
        <div className={`tree-node ${selected === 'none' ? 'active' : ''}`} onClick={() => onSelect('none')}>
          <span className="tw">•</span><span className="tn">{NO_MODULE}</span><span className="tc">{looseCases}</span>
        </div>
      )}
      {adding === 'root' && <InlineInput placeholder="Module name, e.g. Login" indent={1} onSubmit={(v) => create(v, null)} onCancel={() => setAdding(null)} />}
      {!loading && !roots.length && adding !== 'root' && (
        <p className="muted small" style={{ padding: '8px 6px' }}>
          No modules yet.{!project.archived && <> <button className="link-btn" onClick={() => setAdding('root')}>Add the first one</button>, e.g. Login or Checkout.</>}
        </p>
      )}
    </aside>
  )
}

function InlineInput({ initial = '', placeholder, indent, onSubmit, onCancel }) {
  const [v, setV] = useState(initial)
  return (
    <form className="tree-add" style={{ marginLeft: 6 + (indent - 1) * 14 }} onSubmit={(e) => { e.preventDefault(); v.trim() && onSubmit(v.trim()) }}>
      <input autoFocus value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
             onKeyDown={(e) => e.key === 'Escape' && onCancel()} onBlur={() => !v.trim() && onCancel()} />
    </form>
  )
}

function BulkTags({ mode, count, suggestions, onClose, onApply }) {
  const [tags, setTags] = useState([])
  return (
    <Modal title={`${mode === 'add' ? 'Add tags to' : 'Remove tags from'} ${count} case${count === 1 ? '' : 's'}`} onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={!tags.length} onClick={() => onApply(tags)}>{mode === 'add' ? 'Add' : 'Remove'}</button>
      </>
    }>
      <TagInput value={tags} onChange={setTags} suggestions={suggestions} placeholder="Type a tag and press Enter" />
    </Modal>
  )
}

/* ---------------- case drawer: view + edit ---------------- */

const emptyCase = (moduleId) => ({ moduleId, title: '', preconditions: '', steps: [{ action: '', expected: '' }], priority: 'MEDIUM', type: '', tags: [], customFields: {} })

function CaseDrawer({ project, caseId, byId, defaultModule, tagSuggestions, readOnly, onClose, onSaved, onDeleted }) {
  const toast = useToast()
  const confirm = useConfirm()
  const isPM = project.myRole === 'TEST_MANAGER'
  const { data: c, error, setData } = useApi(caseId ? `/api/cases/${caseId}` : null)
  const [editing, setEditing] = useState(!caseId)
  const [form, setForm] = useState(caseId ? null : emptyCase(defaultModule))
  const [tab, setTab] = useState('details')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const titleRef = useRef(null)
  const original = useRef(JSON.stringify(form))

  const dirty = editing && form && JSON.stringify(form) !== original.current
  const confirmLeave = async () => !dirty || confirm('Discard your changes?', 'What you typed in this case will be lost.', { danger: true, ok: 'Discard' })
  const close = async () => { if (await confirmLeave()) onClose() }

  const startEdit = () => {
    const f = { moduleId: c.moduleId, title: c.title, preconditions: c.preconditions || '', steps: c.steps.length ? c.steps : [{ action: '', expected: '' }], priority: c.priority, type: c.type || '', tags: c.tags, customFields: c.customFields }
    original.current = JSON.stringify(f)
    setForm(f)
    setEditing(true)
  }

  const save = async () => {
    if (busy) return
    if (!form.title.trim()) { setErr('Give the case a title'); titleRef.current?.focus(); return }
    setBusy(true)
    setErr(null)
    try {
      const saved = caseId
        ? await api(`/api/cases/${caseId}`, { method: 'PUT', body: form })
        : await api(`/api/projects/${project.id}/cases`, { method: 'POST', body: form })
      toast(caseId ? `${saved.key} saved${saved.version > c.version ? ` as version ${saved.version}` : ''}` : `${saved.key} created`)
      if (caseId) { setData(saved); setEditing(false) }
      onSaved(saved)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  // Ctrl/Cmd+Enter saves; E edits while viewing
  useEffect(() => {
    const h = (e) => {
      if (editing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save() }
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      if (!editing && !readOnly && c && !typing && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'e' && !document.querySelector('.modal')) { e.preventDefault(); startEdit() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const act = async (path, msg) => {
    try { setData(await api(path, { method: 'POST' })); toast(msg); onSaved(c) } catch (e) { toast(e.message, 'error') }
  }

  if (caseId && !c) {
    return <Drawer title="Loading…" onClose={onClose}>{error ? <ErrorBox error={error} /> : <Spinner />}</Drawer>
  }

  if (editing) {
    const setStep = (i, k, v) => setForm({ ...form, steps: form.steps.map((s, j) => (j === i ? { ...s, [k]: v } : s)) })
    const move = (i, d) => { const s = [...form.steps]; [s[i], s[i + d]] = [s[i + d], s[i]]; setForm({ ...form, steps: s }) }
    return (
      <Drawer title={caseId ? `Edit ${c.key}` : 'New test case'} subtitle={project.key} onClose={close} width={720} footer={
        <>
          <span className="kbd-hint"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to save</span>
          <div className="row">
            <button className="btn btn-ghost" onClick={async () => { if (!(await confirmLeave())) return; if (caseId) { setEditing(false); setErr(null) } else onClose() }}>Cancel</button>
            <button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : caseId ? 'Save' : 'Create case'}</button>
          </div>
        </>
      }>
        <div className="stack">
          {caseId && c.usedInRuns && <div className="banner">This case is used in runs. Changing its content saves a new version; past runs keep showing the version they tested.</div>}
          <Field label="Title"><input ref={titleRef} autoFocus value={form.title} placeholder="Login with valid email and password" onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <div className="grid-2">
            <Field label="Module" hint="optional">
              <select value={form.moduleId || ''} onChange={(e) => setForm({ ...form, moduleId: Number(e.target.value) || null })}>
                <option value="">{NO_MODULE}</option>
                {[...byId.values()].map((m) => <option key={m.id} value={m.id}>{modulePath(byId, m.id)}</option>)}
              </select>
            </Field>
            <Field label="Type" hint="optional">
              <input list="case-types" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
              <datalist id="case-types">{CASE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
          </div>
          <Field label="Priority">
            <Segmented value={form.priority} onChange={(p) => setForm({ ...form, priority: p })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} />
          </Field>
          <Field label="Tags" hint="Enter to add, shared across the project">
            <TagInput value={form.tags} onChange={(t) => setForm({ ...form, tags: t })} suggestions={tagSuggestions} />
          </Field>
          <Field label="Preconditions" hint="optional"><textarea value={form.preconditions} placeholder="User account exists" onChange={(e) => setForm({ ...form, preconditions: e.target.value })} /></Field>
          {project.customFields.length > 0 ? (
            <div className="grid-2">
              {project.customFields.map((f) => (
                <Field key={f} label={f} hint="optional">
                  <textarea rows={1} className="one-line" maxLength={2000} value={form.customFields[f] || ''} onChange={(e) => setForm({ ...form, customFields: { ...form.customFields, [f]: e.target.value } })} />
                </Field>
              ))}
            </div>
          ) : isPM && <p className="muted small" style={{ margin: 0 }}>Need another field, such as a Jira ID? Add custom fields in the project Settings.</p>}
          <div className="field">
            <span className="field-label">Steps <em>action and expected result</em></span>
            <div className="steps">
              {form.steps.map((s, i) => (
                <div key={i} className="step">
                  <span className="step-n">{i + 1}</span>
                  <textarea rows={2} placeholder="Action" value={s.action} onChange={(e) => setStep(i, 'action', e.target.value)} />
                  <textarea rows={2} placeholder="Expected result" value={s.expected} onChange={(e) => setStep(i, 'expected', e.target.value)} />
                  <div className="step-actions">
                    <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">▲</button>
                    <button type="button" className="icon-btn" disabled={i === form.steps.length - 1} onClick={() => move(i, 1)} aria-label="Move down">▼</button>
                    <button type="button" className="icon-btn" disabled={form.steps.length === 1 && !s.action && !s.expected} onClick={() => setForm({ ...form, steps: form.steps.length === 1 ? [{ action: '', expected: '' }] : form.steps.filter((_, j) => j !== i) })} aria-label="Remove step">✕</button>
                  </div>
                </div>
              ))}
              <div><button type="button" className="btn btn-sm btn-soft" onClick={() => setForm({ ...form, steps: [...form.steps, { action: '', expected: '' }] })}>+ Add step</button></div>
            </div>
          </div>
          {err && <div className="error-box">{err}</div>}
        </div>
      </Drawer>
    )
  }

  return (
    <Drawer title={c.title} subtitle={`${c.key} · v${c.version}`} onClose={onClose} width={680} footer={
      <>
        <span className="muted small">Created by {c.createdBy?.name} · {fmtDateTime(c.createdAt)}</span>
        {!readOnly && <div className="row">
          {isPM && <Menu label="⋯" align="up-right" items={[
            (c.status === 'ACTIVE'
              ? { label: 'Archive', onClick: () => act(`/api/cases/${c.id}/archive`, `${c.key} archived`) }
              : { label: 'Restore', onClick: () => act(`/api/cases/${c.id}/restore`, `${c.key} restored`) }),
            { label: c.usedInRuns ? 'Delete (used in runs: archive instead)' : 'Delete', danger: true, disabled: c.usedInRuns, onClick: async () => {
              if (!(await confirm(`Delete ${c.key}?`, 'This cannot be undone.', { danger: true, ok: 'Delete' }))) return
              try { await api(`/api/cases/${c.id}`, { method: 'DELETE' }); toast(`${c.key} deleted`); onDeleted() } catch (e) { toast(e.message, 'error') }
            } },
          ]} />}
          <button className="btn" onClick={startEdit} title="Shortcut: E">Edit <kbd style={{ background: 'rgba(255,255,255,.15)', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>E</kbd></button>
        </div>}
      </>
    }>
      <div className="stack">
        {c.status === 'ARCHIVED' && <div className="banner">Archived: hidden from new runs, still visible in past runs.</div>}
        <div><Segmented value={tab} onChange={setTab} options={[{ value: 'details', label: 'Details' }, { value: 'results', label: 'Test results' }, { value: 'edits', label: 'Edit history' }]} /></div>
        {tab !== 'details' ? <CaseHistory caseId={c.id} tab={tab} /> : <>
        <dl className="kv">
          <dt>Module</dt><dd>{modulePath(byId, c.moduleId) || '–'}</dd>
          <dt>Priority</dt><dd><PriorityTag p={c.priority} /></dd>
          <dt>Type</dt><dd>{c.type || '–'}</dd>
          <dt>Tags</dt><dd className="chips">{c.tags.length ? c.tags.map((t) => <TagChip key={t} name={t} />) : '–'}</dd>
          {project.customFields.map((f) => <CustomField key={f} name={f} value={c.customFields[f]} />)}
        </dl>
        {c.preconditions && <div><div className="eyebrow" style={{ marginBottom: 6 }}>Preconditions</div><div className="note">{c.preconditions}</div></div>}
        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Steps</div>
          <StepsView steps={c.steps} />
        </div>
        </>}
      </div>
    </Drawer>
  )
}

/** Results recorded for this case in every run, or every edit made to it. */
function CaseHistory({ caseId, tab }) {
  const { data, error, reload } = useApi(`/api/cases/${caseId}/history`)
  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (!data) return <Spinner />

  if (tab === 'results') {
    if (!data.results.length) return <p className="muted">This case has not been executed yet.</p>
    return (
      <div className="history">
        {data.results.map((h, i) => (
          <div key={i} className="h-item">
            <Avatar name={h.executedBy?.name || '?'} size={26} />
            <div className="h-body">
              <div className="row row-wrap"><b>{h.executedBy?.name}</b><ResultPill r={h.result} /><span className="muted small">{fmtDateTime(h.executedAt)}</span>{envText(h) && <span className="muted small">{envText(h)}</span>}</div>
              <div className="small"><Link to={`/runs/${h.runId}?item=${h.itemId}`}>{h.runName}</Link>{h.build && <span className="muted"> · build {h.build}</span>}</div>
              {h.comment && <div style={{ marginTop: 2 }}>{h.comment}</div>}
              {h.bugLink && (/^https?:/i.test(h.bugLink) ? <a href={h.bugLink} target="_blank" rel="noreferrer noopener" className="small">{h.bugLink}</a> : <span className="small">{h.bugLink}</span>)}
              {h.videoLink && <div><a href={h.videoLink} target="_blank" rel="noreferrer noopener" className="small">Video ↗</a></div>}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const versions = data.versions.map((v) => ({ customFields: {}, ...v }))
  const edits = [...versions.map((v, i) => ({ ...v, old: versions[i + 1] })), ...data.changes]
    .sort((a, b) => new Date(b.editedAt) - new Date(a.editedAt))
  return (
    <div className="history">
      {edits.map((v, i) => {
        const old = v.old
        const changed = old && ['title', 'preconditions', 'steps', 'priority', 'type']
          .filter((k) => JSON.stringify(v[k]) !== JSON.stringify(old[k]))
          .concat(Object.keys({ ...old.customFields, ...v.customFields }).filter((f) => v.customFields[f] !== old.customFields[f]))
        return (
          <div key={i} className="h-item">
            <Avatar name={v.editedBy?.name || '?'} size={26} />
            <div className="h-body">
              <div className="row row-wrap"><b>{v.editedBy?.name}</b>{v.version && <span>v{v.version}</span>}<span className="muted small">{fmtDateTime(v.editedAt)}</span></div>
              <div style={{ whiteSpace: 'pre-line' }}>{v.note || (!changed ? 'Created' : changed.length ? `Changed ${changed.join(', ')}` : 'Changed a custom field that was since removed')}</div>
              {v.version && <details style={{ marginTop: 4 }}>
                <summary className="small muted" style={{ cursor: 'pointer' }}>Show this version</summary>
                <div className="stack" style={{ marginTop: 8 }}>
                  <dl className="kv">
                    <dt>Title</dt><dd>{v.title}</dd>
                    <dt>Priority</dt><dd><PriorityTag p={v.priority} /></dd>
                    <dt>Type</dt><dd>{v.type || '–'}</dd>
                    {Object.entries(v.customFields).map(([f, value]) => <CustomField key={f} name={f} value={value} />)}
                  </dl>
                  {v.preconditions && <div className="note">{v.preconditions}</div>}
                  <StepsView steps={v.steps} />
                </div>
              </details>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** One custom field in a dl.kv list; web addresses become links. */
export function CustomField({ name, value }) {
  return (
    <>
      <dt>{name}</dt>
      <dd style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{/^https?:\/\/\S+$/i.test(value) ? <a href={value} target="_blank" rel="noreferrer noopener">{value}</a> : value || '–'}</dd>
    </>
  )
}

export function StepsView({ steps }) {
  if (!steps?.length) return <p className="muted">No steps written.</p>
  return (
    <div className="steps-view">
      <div className="sv"><div className="sv-n sv-h">#</div><div className="sv-h">Action</div><div className="sv-h sv-exp">Expected result</div></div>
      {steps.map((s, i) => (
        <div key={i} className="sv"><div className="sv-n">{i + 1}</div><div>{s.action}</div><div className="sv-exp">{s.expected}</div></div>
      ))}
    </div>
  )
}
