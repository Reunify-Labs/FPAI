export const ADMIN_API_URL = (process.env.NEXT_PUBLIC_ADMIN_API_URL || "").replace(/\/+$/, "")

export const COGNITO_DOMAIN = (process.env.NEXT_PUBLIC_COGNITO_DOMAIN || "").replace(/\/+$/, "")
export const COGNITO_CLIENT_ID = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || ""

function normalizeLoginUri(value) {
  const raw = (value || "").trim()
  if (!raw) return raw
  if (raw.endsWith("/login")) return `${raw}/`
  return raw
}

export const COGNITO_REDIRECT_URI = normalizeLoginUri(process.env.NEXT_PUBLIC_COGNITO_REDIRECT_URI || "")
export const COGNITO_LOGOUT_URI = normalizeLoginUri(process.env.NEXT_PUBLIC_COGNITO_LOGOUT_URI || "")
export const COGNITO_SCOPE = process.env.NEXT_PUBLIC_COGNITO_SCOPE || "openid email profile"

export const AUTH_STORAGE_KEY = "fpai_admin_id_token"
export const AUTH_VERIFIER_KEY = "fpai_admin_pkce_verifier"
export const AUTH_VERIFIER_FALLBACK_KEY = "fpai_admin_pkce_verifier_fallback"
