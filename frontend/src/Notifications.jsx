import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, getToken, refresh, fmtDateTime } from './api.js'
import { Icon, useToast } from './ui/ui.jsx'

const POLL_MS = 30000
const KIND_ICON = {
  DEFECT_ASSIGNED: 'bug', DEFECT_NEW: 'bug', DEFECT_REOPENED: 'bug', DEFECT_COMMENT: 'list',
  DEFECT_STARTED: 'clock', DEFECT_FIXED: 'play', DEFECT_VERIFIED: 'check', DEFECT_CLOSED: 'check',
}

/** Bell in the top bar: polls for new notifications and shows a toast when one arrives. */
export default function Bell() {
  const toast = useToast()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const seen = useRef(null) // newest id already shown, so only fresh ones toast

  useEffect(() => {
    let stop = false
    const load = () => {
      if (!getToken() || document.hidden) return
      api('/api/me/notifications').then((d) => {
        if (stop) return
        const newest = d.items[0]?.id || 0
        if (seen.current != null && newest > seen.current) {
          const fresh = d.items.filter((n) => n.id > seen.current && !n.read)
          if (fresh.length) {
            toast(fresh.length === 1 ? fresh[0].title : `${fresh.length} new notifications`)
            // Something about defects or retests changed: refresh what's on screen.
            refresh('/api/me/defects'); refresh('/api/defects'); refresh('/api/me/dashboard'); refresh('/api/runs'); refresh('/api/projects')
          }
        }
        seen.current = newest
        setData(d)
      }).catch(() => {})
    }
    load()
    const t = setInterval(load, POLL_MS)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => { stop = true; clearInterval(t); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus) }
  }, [toast])

  useEffect(() => {
    if (!open) return undefined
    const h = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const k = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', h)
    window.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('keydown', k) }
  }, [open])

  const markRead = (ids) => api('/api/me/notifications/read', { method: 'POST', body: { ids } }).then(setData).catch(() => {})
  const unread = data?.unread || 0

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn bell-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen(!open)}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="bell-dot">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <b>Notifications</b>
            {unread > 0 && <button className="link-btn small" onClick={() => markRead(null)}>Mark all read</button>}
          </div>
          <div className="bell-list">
            {!data?.items.length && <p className="muted small" style={{ padding: '18px 16px', textAlign: 'center' }}>Nothing yet. You'll hear about defects assigned to you, fixes ready to retest and replies here.</p>}
            {data?.items.map((n) => (
              <button key={n.id} className={`bell-item ${n.read ? '' : 'unread'}`} onClick={() => {
                if (!n.read) markRead([n.id])
                setOpen(false)
                if (n.link) navigate(n.link)
              }}>
                <span className="bell-ic"><Icon name={KIND_ICON[n.kind] || 'bell'} size={15} /></span>
                <span className="bell-text">
                  <b>{n.title}</b>
                  {n.body && <span className="bell-body">{n.body}</span>}
                  <span className="muted small">{fmtDateTime(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
