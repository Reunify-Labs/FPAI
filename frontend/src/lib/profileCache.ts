/**
 * Cache profile (displayName, email, photoURL) so the profile page shows
 * immediately when navigating from app—no placeholder flash. Same as New Block / Blocks.
 * Only changes when user refreshes or auth changes.
 */

const PROFILE_CACHE_KEY = "fpai:profile"

export interface CachedProfile {
  displayName: string
  email: string
  photoURL: string
}

export function readProfileCache(): CachedProfile | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(PROFILE_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedProfile
    if (!parsed || typeof parsed !== "object") return null
    return {
      displayName: String(parsed.displayName ?? ""),
      email: String(parsed.email ?? ""),
      photoURL: String(parsed.photoURL ?? ""),
    }
  } catch {
    return null
  }
}

export function writeProfileCache(profile: CachedProfile): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile))
  } catch {
    // ignore
  }
}
