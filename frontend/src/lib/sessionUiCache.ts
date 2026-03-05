export type SessionInputLengthPreset = "short" | "medium" | "long"

export interface SessionUiCacheEntry {
  title: string
  draft: string
  model: string
  lengthPreset: SessionInputLengthPreset
  updatedAt: number
}

const SESSION_UI_PREFIX = "fpai:session-ui:"
const SESSION_UI_IDS_KEY = "fpai:session-ui-ids"
const MAX_SESSION_UI_CACHE = 30

function readSessionUiIds(): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = sessionStorage.getItem(SESSION_UI_IDS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((id) => String(id || "").trim())
      .filter((id) => id.length > 0)
  } catch {
    return []
  }
}

function normalizeLengthPreset(value: unknown): SessionInputLengthPreset {
  if (value === "short" || value === "long") return value
  return "medium"
}

export function readSessionUiCache(sessionId: string): SessionUiCacheEntry | null {
  if (typeof window === "undefined" || !sessionId) return null
  try {
    const raw = sessionStorage.getItem(SESSION_UI_PREFIX + sessionId)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SessionUiCacheEntry>
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      draft: typeof parsed.draft === "string" ? parsed.draft : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
      lengthPreset: normalizeLengthPreset(parsed.lengthPreset),
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    }
  } catch {
    return null
  }
}

export function readLatestSessionUiCache(): { sessionId: string; entry: SessionUiCacheEntry } | null {
  const ids = readSessionUiIds()
  for (const id of ids) {
    const entry = readSessionUiCache(id)
    if (entry) return { sessionId: id, entry }
  }
  return null
}

export function writeSessionUiCache(sessionId: string, patch: Partial<Omit<SessionUiCacheEntry, "updatedAt">>): void {
  if (typeof window === "undefined" || !sessionId) return
  try {
    const existing = readSessionUiCache(sessionId)
    const next: SessionUiCacheEntry = {
      title: patch.title ?? existing?.title ?? "",
      draft: patch.draft ?? existing?.draft ?? "",
      model: patch.model ?? existing?.model ?? "",
      lengthPreset: normalizeLengthPreset(patch.lengthPreset ?? existing?.lengthPreset),
      updatedAt: Date.now(),
    }

    sessionStorage.setItem(SESSION_UI_PREFIX + sessionId, JSON.stringify(next))

    const ids = readSessionUiIds()
    const nextIds = [sessionId, ...ids.filter((id) => id !== sessionId)]
    const prunedIds = nextIds.slice(0, MAX_SESSION_UI_CACHE)
    sessionStorage.setItem(SESSION_UI_IDS_KEY, JSON.stringify(prunedIds))

    for (const staleId of nextIds.slice(MAX_SESSION_UI_CACHE)) {
      sessionStorage.removeItem(SESSION_UI_PREFIX + staleId)
    }
  } catch {
    // ignore cache write failures
  }
}
