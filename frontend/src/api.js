import { useCallback, useEffect, useReducer, useState } from 'react'

// Set VITE_API_URL in Vercel, e.g. https://testing-portal-api.onrender.com
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

const TOKEN_KEY = 'tp_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export const ROLE_LABELS = { SUPER_ADMIN: 'Super Admin', TEST_MANAGER: 'Test Manager', TESTER: 'Tester', DEVELOPER: 'Developer' }
/** Short role names for badges inside a project. */
export const PROJECT_ROLE_LABELS = { TEST_MANAGER: 'Manager', TESTER: 'Tester', DEVELOPER: 'Developer' }

export const DEFECT_STATUS_LABELS = {
  OPEN: 'Open', IN_PROGRESS: 'In progress', FIXED: 'Ready for retest', REOPENED: 'Reopened', CLOSED: 'Closed',
}
export const RUN_KIND_LABELS = { ROUTINE: 'Routine', RETEST: 'Retest' }

export const PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
export const PRIORITY_LABELS = { CRITICAL: 'Critical', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }

export const CASE_TYPES = ['Functional', 'UI', 'API', 'Regression', 'Performance', 'Security', 'Usability']

export const OS_OPTIONS = ['Windows 11', 'Windows 10', 'macOS', 'Linux', 'Android', 'iOS']
export const BROWSER_OPTIONS = ['Chrome', 'Edge', 'Firefox', 'Safari', 'Samsung Internet']
/** "Windows 11 · Chrome", or '' when neither was recorded. */
export const envText = (r) => [r.os, r.browser].filter(Boolean).join(' · ')

export const RESULTS = ['PASSED', 'FAILED', 'BLOCKED', 'SKIPPED', 'RETEST']
export const RESULT_LABELS = {
  UNTESTED: 'Untested', PASSED: 'Passed', FAILED: 'Failed', BLOCKED: 'Blocked', SKIPPED: 'Skipped', RETEST: 'Retest',
}
/** Keyboard shortcut for each result while executing a case. */
export const RESULT_KEYS = { PASSED: 'p', FAILED: 'f', BLOCKED: 'b', SKIPPED: 's', RETEST: 'r' }

export const RUN_STATUS_LABELS = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETED: 'Completed' }

// Fired when the server says the login is no longer valid, so the app can show the login page.
export const AUTH_EXPIRED = 'tp-auth-expired'

/* ---------- activity indicator: how many requests are in flight ---------- */

let pending = 0
const pendingListeners = new Set()
const setPending = (d) => { pending += d; pendingListeners.forEach((f) => f(pending)) }

/** Number of API requests currently running (drives the top progress bar). */
export function usePending() {
  const [n, setN] = useState(pending)
  useEffect(() => { pendingListeners.add(setN); return () => pendingListeners.delete(setN) }, [])
  return n
}

/** fetch() against the backend with the login token attached; throws Error(message) on failure. */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  setPending(1)
  try {
    let res
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new Error('Cannot reach the server. It may be waking up: try again in a few seconds.')
    }

    const data = res.status === 204 ? null : await res.json().catch(() => null)
    if (!res.ok) {
      // A late 401 for an old token must not log out a newer session.
      if (res.status === 401 && path !== '/api/auth/login' && token && getToken() === token) {
        setToken(null)
        window.dispatchEvent(new Event(AUTH_EXPIRED))
      }
      const err = new Error(data?.error || `Request failed (${res.status})`)
      err.status = res.status
      throw err
    }
    return data
  } finally {
    setPending(-1)
  }
}

/* ---------- shared cache ----------
 * Last response per GET path. Every component showing a path reads the same entry, so a change
 * made in one place (sidebar, dashboard, page) shows everywhere at once. Pages render cached data
 * instantly and refresh in the background (stale-while-revalidate).
 */
const cache = new Map()
const inflight = new Map()
const listeners = new Map() // path -> Set(callback)

function notify(path) { listeners.get(path)?.forEach((f) => f()) }

/** Replaces a cached response and updates every component showing it. */
export function setCached(path, data) {
  cache.set(path, data)
  notify(path)
}

export const peek = (path) => cache.get(path)

/** Every cached [path, data] pair (used by the search palette). */
export const cachedEntries = () => [...cache.entries()]

// Bumped on logout/login so requests started for the previous session can't write into the cache.
let generation = 0

export const clearCache = () => { generation++; cache.clear(); inflight.clear(); listeners.forEach((_, p) => notify(p)) }

/**
 * One shared GET per path. `fresh` means the caller just changed data: a request already in flight
 * may have been answered before the change, so queue another one after it (several fresh calls
 * while one is queued share that queued request).
 */
function fetchShared(path, fresh = false) {
  const cur = inflight.get(path)
  if (cur && (!fresh || cur.queued)) return cur
  const gen = generation
  const p = (cur ? cur.catch(() => {}) : Promise.resolve())
    .then(() => { p.queued = false; return gen === generation ? api(path) : undefined })
    .then((d) => { if (gen === generation) setCached(path, d); return d })
    .finally(() => { if (inflight.get(path) === p) inflight.delete(path) })
  p.queued = true
  inflight.set(path, p)
  return p
}

/** Warms the cache for a page the user is likely to open next (e.g. on hover). */
export function prefetch(path) {
  if (!cache.has(path) && !inflight.has(path) && getToken()) fetchShared(path).catch(() => {})
}

/** Re-fetches cached paths that start with `prefix` and are on screen; others refresh when next opened. */
export function refresh(prefix) {
  for (const path of [...cache.keys()]) {
    if (!path.startsWith(prefix)) continue
    if (listeners.get(path)?.size) fetchShared(path, true).catch(() => {})
    else cache.delete(path)
  }
}

/**
 * Loads `path` and keeps it fresh: { data, error, loading, reload, setData }. Pass null to skip.
 * `loading` is true only while there is nothing to show yet.
 */
export function useApi(path) {
  const [, rerender] = useReducer((x) => x + 1, 0)
  const [err, setErr] = useState(null) // { path, error }

  useEffect(() => {
    if (!path) return undefined
    if (!listeners.has(path)) listeners.set(path, new Set())
    const set = listeners.get(path)
    set.add(rerender)
    return () => set.delete(rerender)
  }, [path])

  const load = useCallback((fresh) => {
    if (!path) return Promise.resolve()
    return fetchShared(path, fresh)
      .then(() => setErr((e) => (e?.path === path ? null : e)))
      .catch((error) => setErr({ path, error }))
  }, [path])

  // Mounting shares any request already running; an explicit reload (usually after a change) doesn't.
  useEffect(() => { load(false) }, [load])
  const reload = useCallback(() => load(true), [load])

  const setData = useCallback((v) => {
    if (!path) return
    setCached(path, typeof v === 'function' ? v(cache.get(path) ?? null) : v)
  }, [path])

  const data = path ? cache.get(path) ?? null : null
  const error = err?.path === path ? err.error : null
  return { data, error, loading: !!path && data == null && !error, reload, setData }
}

export const pct = (n, total) => (total ? Math.round((n * 100) / total) : 0)

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
