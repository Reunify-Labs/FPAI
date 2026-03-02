/**
 * Per-session cache in sessionStorage so opening any recent session (not just the first)
 * shows content immediately without blackout. Pruned to last N sessions.
 */

import type { Session } from "@/types/block"

const SESSION_CACHE_PREFIX = "fpai:session:"
const SESSION_IDS_KEY = "fpai:session-ids"
const MAX_SESSION_CACHE = 15

export function readSessionCache(sessionId: string): Session | null {
  if (typeof window === "undefined" || !sessionId) return null
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_PREFIX + sessionId)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Session
    if (!parsed || typeof parsed.id !== "string" || !Array.isArray(parsed.blocks)) return null
    return parsed
  } catch {
    return null
  }
}

export function writeSessionCache(sessionId: string, session: Session): void {
  if (typeof window === "undefined" || !sessionId) return
  try {
    sessionStorage.setItem(SESSION_CACHE_PREFIX + sessionId, JSON.stringify(session))
    const idsRaw = sessionStorage.getItem(SESSION_IDS_KEY)
    const ids: string[] = idsRaw ? (JSON.parse(idsRaw) as string[]) : []
    const next = [sessionId, ...ids.filter((id) => id !== sessionId)].slice(0, MAX_SESSION_CACHE)
    sessionStorage.setItem(SESSION_IDS_KEY, JSON.stringify(next))
    next.slice(MAX_SESSION_CACHE).forEach((id) => sessionStorage.removeItem(SESSION_CACHE_PREFIX + id))
  } catch {
    // ignore
  }
}
