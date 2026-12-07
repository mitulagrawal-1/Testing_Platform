import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PRIORITY_LABELS, RESULT_LABELS, RUN_STATUS_LABELS, pct } from '../api.js'

/* ---------- toasts ---------- */

const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random()
    setToasts((t) => [...t, { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 2800)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span>{t.kind === 'error' ? '⚠' : '✓'}</span>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------- overlays ---------- */

function useEscape(onClose) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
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
export function Segmented({ value, onChange, options, size }) {
  return (
    <div className={`seg ${size === 'sm' ? 'seg-sm' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button type="button" key={o.value} role="radio" aria-checked={value === o.value}
                className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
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

/** Small dropdown menu: <Menu label="…" items={[{label, onClick, danger}]} /> */
export function Menu({ label = '⋯', items, align = 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => !ref.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); setOpen(!open) }} aria-haspopup="menu">{label}</button>
      {open && (
        <div className={`menu-list menu-${align}`} role="menu">
          {items.filter(Boolean).map((it) => (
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
