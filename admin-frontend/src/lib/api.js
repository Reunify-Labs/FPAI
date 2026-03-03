import { emitAdminAuthExpired } from "@/lib/authEvents"
import { clearAuth, getStoredIdToken, isTokenExpired } from "@/lib/auth"
import { getAdminApiUrl } from "@/lib/adminEnv"

export async function adminFetch(path, init = {}) {
  const adminApiUrl = getAdminApiUrl()
  if (!adminApiUrl) throw new Error("Missing admin API URL configuration")

  const token = getStoredIdToken()
  if (!token || isTokenExpired(token)) {
    clearAuth()
    emitAdminAuthExpired("Session expired, please sign in again.")
    throw new Error("Auth token missing or expired")
  }

  const headers = new Headers(init.headers || {})
  headers.set("Authorization", `Bearer ${token}`)

  const res = await fetch(`${adminApiUrl}${path}`, {
    ...init,
    headers,
  })

  const text = await res.text()
  let payload = {}
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = {}
    }
  }

  if (res.status === 401) {
    clearAuth()
    emitAdminAuthExpired("Session expired, please sign in again.")
  }

  if (!res.ok) {
    const msg = typeof payload.error === "string" ? payload.error : `Request failed (${res.status})`
    throw new Error(msg)
  }

  return payload
}

export const getOverview = (window = "15m") => adminFetch(`/admin/overview?window=${encodeURIComponent(window)}`)
export const getJobs = (query = "") => adminFetch(`/admin/jobs${query ? `?${query}` : ""}`)
export const getDb = (window = "1h") => adminFetch(`/admin/db?window=${encodeURIComponent(window)}`)
export const getActivity = (window = "24h", limit = 100) =>
  adminFetch(`/admin/activity?window=${encodeURIComponent(window)}&limit=${encodeURIComponent(String(limit))}`)
export const getErrors = (window = "24h", limit = 100) =>
  adminFetch(`/admin/errors?window=${encodeURIComponent(window)}&limit=${encodeURIComponent(String(limit))}`)
export const getRecentChats = (query = "") => adminFetch(`/admin/chats/recent${query ? `?${query}` : ""}`)
export const getChatDetail = (jobId) => adminFetch(`/admin/chats/${encodeURIComponent(jobId)}`)
