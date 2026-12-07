import { useCallback, useEffect, useRef, useState } from 'react'

// Set VITE_API_URL in Vercel, e.g. https://testing-portal-api.onrender.com
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

const TOKEN_KEY = 'tp_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export const ROLE_LABELS = { TEST_MANAGER: 'Test Manager', TESTER: 'Tester' }

export const PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
export const PRIORITY_LABELS = { CRITICAL: 'Critical', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }

export const CASE_TYPES = ['Functional', 'UI', 'API', 'Regression', 'Performance', 'Security', 'Usability']

export const RESULTS = ['PASSED', 'FAILED', 'BLOCKED', 'SKIPPED', 'RETEST']
export const RESULT_LABELS = {
  UNTESTED: 'Untested', PASSED: 'Passed', FAILED: 'Failed', BLOCKED: 'Blocked', SKIPPED: 'Skipped', RETEST: 'Retest',
}
/** Keyboard shortcut for each result while executing a case. */
export const RESULT_KEYS = { PASSED: 'p', FAILED: 'f', BLOCKED: 'b', SKIPPED: 's', RETEST: 'r' }

export const RUN_STATUS_LABELS = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETED: 'Completed' }

// Fired when the server says the login is no longer valid, so the app can show the login page.
export const AUTH_EXPIRED = 'tp-auth-expired'

/** fetch() against the backend with the login token attached; throws Error(message) on failure. */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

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
    if (res.status === 401 && path !== '/api/auth/login') {
      setToken(null)
      window.dispatchEvent(new Event(AUTH_EXPIRED))
    }
    const err = new Error(data?.error || `Request failed (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

/** Loads `path` and keeps it fresh: { data, error, loading, reload, setData }. Pass null to skip. */
export function useApi(path) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(!!path)
  const latest = useRef(path)
  latest.current = path

  const reload = useCallback(() => {
    if (!path) return Promise.resolve()
    setLoading(true)
    return api(path)
      .then((d) => { if (latest.current === path) { setData(d); setError(null) } })
      .catch((e) => { if (latest.current === path) setError(e) })
      .finally(() => { if (latest.current === path) setLoading(false) })
  }, [path])

  useEffect(() => { reload() }, [reload])

  return { data, error, loading, reload, setData }
}

export const pct = (n, total) => (total ? Math.round((n * 100) / total) : 0)

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
