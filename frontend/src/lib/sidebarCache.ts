/**
 * Read sidebar sessions list from sessionStorage so the Sidebar can show it
 * immediately (no blackout) when switching to a chat session. Same key as ChatContext.
 */

import type { Conversation } from "@/types/chat"

const SIDEBAR_SESSIONS_CACHE_KEY = "fpai:sidebar-sessions:v1"
const SIDEBAR_SESSIONS_CACHE_MAX = 100

export function readSidebarListFromStorage(): Conversation[] {
  if (typeof window === "undefined") return []
  try {
    const raw = sessionStorage.getItem(SIDEBAR_SESSIONS_CACHE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { conversations?: Array<{ id?: string; title?: string; createdAt?: string; updatedAt?: string; kind?: string; backendSessionId?: string }> }
    if (!Array.isArray(parsed.conversations)) return []
    return parsed.conversations.slice(0, SIDEBAR_SESSIONS_CACHE_MAX).map((c) => ({
      id: String(c.id ?? ""),
      kind: (c.kind as "chat" | "block") ?? "block",
      backendSessionId: c.backendSessionId,
      title: String(c.title ?? ""),
      createdAt: String(c.createdAt ?? ""),
      updatedAt: String(c.updatedAt ?? ""),
      messages: [],
    }))
  } catch {
    return []
  }
}
