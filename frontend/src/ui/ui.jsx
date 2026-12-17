import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PRIORITY_LABELS, RESULT_LABELS, RUN_STATUS_LABELS, pct } from '../api.js'
import { sortRows } from '../sort.js'

/* ---------- toasts ---------- */

const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  /** toast(message, 'ok' | 'error', { label, onClick }) — the optional action shows as a button. */
  const push = useCallback((message, kind = 'ok', action = null) => {
    const id = Math.random()
    setToasts((t) => [...t.slice(-3), { id, message, kind, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : action ? 6000 : 2800)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span className="toast-ic">{t.kind === 'error' ? '!' : '✓'}</span>
            <span>{t.message}</span>
            {t.action && (
              <button onClick={() => { setToasts((x) => x.filter((y) => y.id !== t.id)); t.action.onClick() }}>{t.action.label}</button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------- overlays ---------- */

// Escape closes only the top-most overlay (a confirm over a drawer closes the confirm).
const overlayStack = []
export function useEscape(onClose) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    const me = {}
    overlayStack.push(me)
    const h = (e) => {
      if (e.key !== 'Escape' || overlayStack[overlayStack.length - 1] !== me) return
      e.preventDefault()
      ref.current?.()
    }
    window.addEventListener('keydown', h)
    return () => { window.removeEventListener('keydown', h); overlayStack.splice(overlayStack.indexOf(me), 1) }
  }, [])
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEscape(onClose)
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ title, subtitle, onClose, children, footer, width = 620 }) {
  useEscape(onClose)
  return createPortal(
    <div className="overlay overlay-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" style={{ width }} role="dialog" aria-modal="true" aria-label={title}>
        <header className="drawer-head">
          <div>
            {subtitle && <div className="eyebrow">{subtitle}</div>}
            <h3>{title}</h3>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  )
}

/** const confirm = useConfirm(); if (await confirm('Delete?', 'This cannot be undone')) ... */
const ConfirmCtx = createContext(null)
export const useConfirm = () => useContext(ConfirmCtx)

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null)
  const confirm = useCallback((title, body, { danger = false, ok = 'Confirm' } = {}) =>
    new Promise((resolve) => setState({ title, body, danger, ok, resolve })), [])
  const close = (v) => { state?.resolve(v); setState(null) }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal title={state.title} onClose={() => close(false)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => close(false)}>Cancel</button>
            <button className={`btn ${state.danger ? 'btn-danger' : ''}`} autoFocus onClick={() => close(true)}>{state.ok}</button>
          </>
        }>
          <p className="muted">{state.body}</p>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  )
}

/* ---------- small pieces ---------- */

export const Spinner = ({ label }) => (
  <div className="spinner-wrap"><span className="spinner" />{label && <span className="muted">{label}</span>}</div>
)

export function Skeleton({ rows = 4 }) {
  return <div className="skeleton">{Array.from({ length: rows }, (_, i) => <div key={i} className="sk-row" />)}</div>
}

export function Empty({ icon = '○', title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h4>{title}</h4>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="error-box">
      <span>{error.message}</span>
      {onRetry && <button className="btn btn-sm btn-ghost" onClick={onRetry}>Retry</button>}
    </div>
  )
}

export const Avatar = ({ name = '?', size = 28 }) => {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return (
    <span className="avatar" title={name} style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${h} 55% 92%)`, color: `hsl(${h} 45% 32%)` }}>
      {initials || '?'}
    </span>
  )
}

export const AvatarStack = ({ people = [], max = 4 }) => (
  <span className="avatar-stack">
    {people.slice(0, max).map((p) => <Avatar key={p.id} name={p.name} size={24} />)}
    {people.length > max && <span className="avatar avatar-more">+{people.length - max}</span>}
  </span>
)

export const PriorityTag = ({ p }) => <span className={`prio prio-${p?.toLowerCase()}`}>{PRIORITY_LABELS[p] || p}</span>

export const ResultPill = ({ r }) => <span className={`pill res-${r?.toLowerCase()}`}>{RESULT_LABELS[r] || r}</span>

export const RunStatus = ({ s }) => <span className={`pill run-${s?.toLowerCase()}`}>{RUN_STATUS_LABELS[s] || s}</span>

export const TagChip = ({ name, onRemove, onClick, active }) => (
  <span className={`chip ${active ? 'chip-active' : ''} ${onClick ? 'chip-click' : ''}`} onClick={onClick}>
    #{name}
    {onRemove && <button type="button" className="chip-x" onClick={(e) => { e.stopPropagation(); onRemove() }} aria-label={`Remove ${name}`}>✕</button>}
  </span>
)

/** Stacked bar of results; `counts` is {total, passed, failed, ...}. */
export function ProgressBar({ counts, height = 8, showLegend = false }) {
  const parts = ['passed', 'failed', 'blocked', 'retest', 'skipped']
  const done = counts ? counts.total - counts.untested : 0
  return (
    <div>
      <div className="pbar" style={{ height }}>
        {counts && parts.map((k) => counts[k] > 0 && (
          <span key={k} className={`pbar-seg res-bg-${k}`} style={{ width: `${(counts[k] * 100) / counts.total}%` }} title={`${RESULT_LABELS[k.toUpperCase()]}: ${counts[k]}`} />
        ))}
      </div>
      {showLegend && counts && (
        <div className="legend">
          <span className="legend-main">{pct(done, counts.total)}% done · {done}/{counts.total}</span>
          {parts.map((k) => counts[k] > 0 && <span key={k}><i className={`dot res-bg-${k}`} />{counts[k]} {RESULT_LABELS[k.toUpperCase()].toLowerCase()}</span>)}
          {counts.untested > 0 && <span><i className="dot res-bg-untested" />{counts.untested} untested</span>}
        </div>
      )}
    </div>
  )
}

/** Segmented control: options = [{value, label}] */
export function Segmented({ value, onChange, options, size, disabled }) {
  return (
    <div className={`seg ${size === 'sm' ? 'seg-sm' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button type="button" key={o.value} role="radio" aria-checked={value === o.value}
                className={value === o.value ? 'on' : ''} disabled={disabled} onClick={() => value !== o.value && onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Tag entry with suggestions: Enter or comma adds, Backspace on empty removes the last one. */
export function TagInput({ value, onChange, suggestions = [], placeholder = 'Add tag…' }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const norm = (t) => t.trim().toLowerCase().replace(/\s+/g, '-')
  const add = (t) => {
    const n = norm(t)
    if (n && !value.includes(n)) onChange([...value, n])
    setText('')
  }
  const matches = suggestions.filter((s) => !value.includes(s) && s.includes(norm(text))).slice(0, 8)
  return (
    <div className="tag-input" onClick={() => ref.current?.focus()}>
      {value.map((t) => <TagChip key={t} name={t} onRemove={() => onChange(value.filter((x) => x !== t))} />)}
      <input ref={ref} value={text} placeholder={value.length ? '' : placeholder}
             onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
             onChange={(e) => setText(e.target.value)}
             onKeyDown={(e) => {
               if ((e.key === 'Enter' || e.key === ',') && text.trim()) { e.preventDefault(); add(text) }
               else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
             }} />
      {open && (matches.length > 0 || norm(text)) && (
        <div className="suggest">
          {matches.map((s) => <button type="button" key={s} onMouseDown={(e) => { e.preventDefault(); add(s) }}>#{s}</button>)}
          {norm(text) && !suggestions.includes(norm(text)) && !value.includes(norm(text)) && (
            <button type="button" className="suggest-new" onMouseDown={(e) => { e.preventDefault(); add(text) }}>Create “#{norm(text)}”</button>
          )}
        </div>
      )}
    </div>
  )
}

const PAGE_SIZE = 50

/**
 * Sorting and paging for a table. `columns` maps a column name to the value it sorts by.
 * `sorted` is every row in order; `rows` is the current page. Until a header is clicked, rows keep their given order.
 */
export function useTable(all, columns) {
  const [sort, setSort] = useState({ col: null, dir: 1 })
  const [wanted, setPage] = useState(0)
  const sorted = sort.col ? sortRows(all, columns[sort.col], sort.dir) : all
  // The list can shrink (delete, archive) while its last page is open.
  const page = Math.min(wanted, Math.max(0, Math.ceil(all.length / PAGE_SIZE) - 1))
  // Each click: ascending, descending, back to the original order.
  const sortBy = (col) => {
    setSort(sort.col !== col ? { col, dir: 1 } : sort.dir === 1 ? { col, dir: -1 } : { col: null, dir: 1 })
    setPage(0)
  }
  return { sorted, rows: sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), sort, sortBy, page, setPage }
}

export function SortTh({ table, col, className, children }) {
  const dir = table.sort.col === col ? table.sort.dir : 0
  return (
    <th className={className} aria-sort={dir ? (dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button type="button" className={`th-sort ${dir ? 'on' : ''}`} onClick={() => table.sortBy(col)}>
        {children}<span aria-hidden="true">{dir ? (dir > 0 ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  )
}

export function Pager({ table }) {
  const { page, setPage, sorted: { length: total } } = table
  if (total <= PAGE_SIZE) return null
  const go = (e, p) => { setPage(p); e.currentTarget.closest('.card').scrollIntoView() }
  return (
    <nav className="pager" aria-label="Pages">
      <span className="muted small" role="status">{page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}</span>
      <button className="btn btn-sm btn-ghost" disabled={page === 0} onClick={(e) => go(e, page - 1)}>← Previous</button>
      <button className="btn btn-sm btn-ghost" disabled={(page + 1) * PAGE_SIZE >= total} onClick={(e) => go(e, page + 1)}>Next →</button>
    </nav>
  )
}

/** Small dropdown menu: <Menu label="…" items={[{label, onClick, danger}]} /> */
export function Menu({ label = '⋯', items, align = 'right', button }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const k = (e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))
    document.addEventListener('mousedown', h)
    window.addEventListener('keydown', k, true)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('keydown', k, true) }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={button || 'icon-btn'} onClick={(e) => { e.stopPropagation(); setOpen(!open) }} aria-haspopup="menu" aria-expanded={open} aria-label={typeof label === 'string' && label.length < 3 ? 'More actions' : undefined}>{label}</button>
      {open && (
        <div className={`menu-list menu-${align}`} role="menu">
          {items.filter(Boolean).map((it, i) => it === '-' ? <hr key={`s${i}`} /> : (
            <button type="button" key={it.label} role="menuitem" className={it.danger ? 'danger' : ''} disabled={it.disabled}
                    onClick={(e) => { e.stopPropagation(); setOpen(false); it.onClick() }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Field({ label, hint, children, error }) {
  return (
    <label className="field">
      <span className="field-label">{label}{hint && <em>{hint}</em>}</span>
      {children}
      {error && <span className="field-error">{error}</span>}
    </label>
  )
}

/** Circular progress: value 0..1 */
export function Ring({ value = 0, size = 64, stroke = 7, color = 'var(--brand)', label, sub }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eceef4" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
                strokeDasharray={`${Math.max(0, Math.min(1, value)) * c} ${c}`} />
      </svg>
      {label != null && <div className="ring-label"><b>{label}</b>{sub && <span>{sub}</span>}</div>}
    </div>
  )
}

/* ---------- icons (inline SVG, stroke = currentColor) ---------- */
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.75',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3',
  play: 'M7 4.5v15l12-7.5z',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  user: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  tag: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 12h.01',
}
export function Icon({ name, size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  )
}
