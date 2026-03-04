import {
  AUTH_STORAGE_KEY,
  AUTH_VERIFIER_KEY,
  AUTH_VERIFIER_FALLBACK_KEY,
  COGNITO_CLIENT_ID,
  COGNITO_DOMAIN,
  COGNITO_LOGOUT_URI,
  COGNITO_REDIRECT_URI,
  COGNITO_SCOPE,
} from "@/lib/config"

let inMemoryIdToken = ""

function b64url(input) {
  return btoa(String.fromCharCode(...new Uint8Array(input)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

function randomString(length = 64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
  const arr = new Uint8Array(length)
  crypto.getRandomValues(arr)
  let out = ""
  for (let i = 0; i < arr.length; i += 1) out += chars[arr[i] % chars.length]
  return out
}

async function sha256(verifier) {
  const data = new TextEncoder().encode(verifier)
  return crypto.subtle.digest("SHA-256", data)
}

export function getStoredIdToken() {
  if (typeof window === "undefined") return ""
  return inMemoryIdToken || sessionStorage.getItem(AUTH_STORAGE_KEY) || ""
}

function persistIdToken(idToken) {
  if (typeof window === "undefined") return
  inMemoryIdToken = idToken
  sessionStorage.setItem(AUTH_STORAGE_KEY, idToken)
}

function setPkceVerifier(verifier) {
  if (typeof window === "undefined") return
  sessionStorage.setItem(AUTH_VERIFIER_KEY, verifier)
  localStorage.setItem(AUTH_VERIFIER_FALLBACK_KEY, verifier)
}

function getPkceVerifier() {
  if (typeof window === "undefined") return ""
  return sessionStorage.getItem(AUTH_VERIFIER_KEY) || localStorage.getItem(AUTH_VERIFIER_FALLBACK_KEY) || ""
}

function clearPkceVerifier() {
  if (typeof window === "undefined") return
  sessionStorage.removeItem(AUTH_VERIFIER_KEY)
  localStorage.removeItem(AUTH_VERIFIER_FALLBACK_KEY)
}

function clearAuthCodeFromUrl() {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if (!url.searchParams.get("code") && !url.searchParams.get("error")) return
  url.searchParams.delete("code")
  url.searchParams.delete("error")
  url.searchParams.delete("error_description")
  const query = url.searchParams.toString()
  const nextUrl = `${url.pathname}${query ? `?${query}` : ""}${url.hash || ""}`
  window.history.replaceState({}, document.title, nextUrl)
}

export function clearAuth() {
  if (typeof window === "undefined") return
  inMemoryIdToken = ""
  sessionStorage.removeItem(AUTH_STORAGE_KEY)
  // Cleanup legacy storage from previous versions.
  localStorage.removeItem(AUTH_STORAGE_KEY)
  clearPkceVerifier()
}

export function parseJwt(token) {
  if (!token) return null
  const parts = token.split(".")
  if (parts.length < 2) return null
  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const json = decodeURIComponent(
      atob(payload)
        .split("")
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(""),
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

export function isTokenExpired(token, skewSec = 45) {
  const claims = parseJwt(token)
  if (!claims || !claims.exp) return true
  return Date.now() >= (Number(claims.exp) - skewSec) * 1000
}

export async function startLogin() {
  if (!COGNITO_DOMAIN || !COGNITO_CLIENT_ID || !COGNITO_REDIRECT_URI) {
    throw new Error("Missing Cognito configuration")
  }
  const verifier = randomString(96)
  setPkceVerifier(verifier)
  const challenge = b64url(await sha256(verifier))

  const params = new URLSearchParams({
    client_id: COGNITO_CLIENT_ID,
    response_type: "code",
    scope: COGNITO_SCOPE,
    redirect_uri: COGNITO_REDIRECT_URI,
    code_challenge_method: "S256",
    code_challenge: challenge,
    prompt: "login",
  })
  window.location.href = `${COGNITO_DOMAIN}/oauth2/authorize?${params.toString()}`
}

export async function handleLoginCallback() {
  const url = new URL(window.location.href)
  const code = url.searchParams.get("code")
  const error = url.searchParams.get("error")
  if (error) {
    clearAuthCodeFromUrl()
    throw new Error(url.searchParams.get("error_description") || error)
  }
  if (!code) return false

  const verifier = getPkceVerifier()
  if (!verifier) {
    clearAuthCodeFromUrl()
    throw new Error("Login session expired during sign-in. Please click Sign in again.")
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: COGNITO_CLIENT_ID,
    code,
    redirect_uri: COGNITO_REDIRECT_URI,
    code_verifier: verifier,
  })

  const res = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  })
  try {
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Token exchange failed (${res.status}): ${text}`)
    }

    const data = await res.json()
    const idToken = data.id_token || ""
    if (!idToken) throw new Error("Missing id_token in token response")

    persistIdToken(idToken)
    clearPkceVerifier()
    window.history.replaceState({}, document.title, "/")
    return true
  } catch (error) {
    clearPkceVerifier()
    clearAuthCodeFromUrl()
    throw error
  }
}

export function getCurrentClaims() {
  return parseJwt(getStoredIdToken())
}

export function logout() {
  clearAuth()
  if (!COGNITO_DOMAIN || !COGNITO_CLIENT_ID || !COGNITO_LOGOUT_URI) {
    window.location.href = "/login"
    return
  }
  const params = new URLSearchParams({
    client_id: COGNITO_CLIENT_ID,
    logout_uri: COGNITO_LOGOUT_URI,
  })
  window.location.href = `${COGNITO_DOMAIN}/logout?${params.toString()}`
}
