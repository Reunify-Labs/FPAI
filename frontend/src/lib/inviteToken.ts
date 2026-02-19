const INVITE_TOKEN_KEY = "fpai:invite-token:v1"

function safeSessionStorageGet(key: string): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSessionStorageSet(key: string, value: string): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.setItem(key, value)
  } catch {
    // Ignore storage failures and continue with best-effort behavior.
  }
}

export function getInviteToken(): string | null {
  const raw = safeSessionStorageGet(INVITE_TOKEN_KEY)
  if (!raw) return null
  const token = raw.trim()
  return token || null
}

export function clearInviteToken(): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.removeItem(INVITE_TOKEN_KEY)
  } catch {
    // Ignore storage failures.
  }
}

export function captureInviteFromHash(): string | null {
  if (typeof window === "undefined") return null
  const hash = window.location.hash || ""
  if (!hash || !hash.includes("invite=")) return getInviteToken()

  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash)
  const token = (params.get("invite") || "").trim()
  if (token) {
    safeSessionStorageSet(INVITE_TOKEN_KEY, token)
  }

  const cleanUrl = `${window.location.pathname}${window.location.search}`
  window.history.replaceState(window.history.state, "", cleanUrl)
  return token || getInviteToken()
}
