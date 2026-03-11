/**
 * Cache for Settings page (memory + token usage) so transitions to Settings
 * are smooth — show cached data immediately, refresh in background.
 */

const SETTINGS_CACHE_KEY = "fpai:settings-cache:v1"
const MAX_AGE_MS = 5 * 60 * 1000 // 5 minutes

export interface SettingsCacheData {
  memory: Record<string, unknown>
  hasMemory: boolean
  tokenUsage: {
    total_tokens_used: number
    limit: number
    reset_date?: string
  } | null
  storageUsage: {
    used_bytes: number
    reserved_bytes: number
    limit_bytes: number
    available_bytes: number
  } | null
  timestamp: number
}

export function getSettingsCache(): SettingsCacheData | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(SETTINGS_CACHE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as SettingsCacheData
    if (!data || typeof data.timestamp !== "number") return null
    if (Date.now() - data.timestamp > MAX_AGE_MS) return null
    return data
  } catch {
    return null
  }
}

export function setSettingsCache(payload: Partial<Omit<SettingsCacheData, "timestamp">>): void {
  if (typeof window === "undefined") return
  try {
    const existing = getSettingsCache()
    const data: SettingsCacheData = {
      memory: payload.memory ?? existing?.memory ?? {},
      hasMemory: payload.hasMemory ?? existing?.hasMemory ?? false,
      tokenUsage: payload.tokenUsage !== undefined ? payload.tokenUsage : existing?.tokenUsage ?? null,
      storageUsage: payload.storageUsage !== undefined ? payload.storageUsage : existing?.storageUsage ?? null,
      timestamp: Date.now(),
    }
    sessionStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
}
