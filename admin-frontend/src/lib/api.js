import { emitAdminAuthExpired } from "@/lib/authEvents"
import { getStoredIdToken, isTokenExpired } from "@/lib/auth"
import { ADMIN_API_URL } from "@/lib/config"

export async function adminFetch(path, init = {}) {
  if (!ADMIN_API_URL) throw new Error("Missing NEXT_PUBLIC_ADMIN_API_URL")

  const token = getStoredIdToken()
  if (!token || isTokenExpired(token)) {
    emitAdminAuthExpired("Session expired, please sign in again.")
    throw new Error("Auth token missing or expired")
  }

  const headers = new Headers(init.headers || {})
  headers.set("Authorization", `Bearer ${token}`)

  const res = await fetch(`${ADMIN_API_URL}${path}`, {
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

  if (res.status === 401 || res.status === 403) {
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
