"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { clearAuth, getStoredIdToken, handleLoginCallback, isTokenExpired, startLogin } from "@/lib/auth"
import { getAdminApiUrl, getAdminEnvironment, getAvailableAdminEnvironments, setAdminEnvironment } from "@/lib/adminEnv"

async function hasAdminAccess(token, envKey) {
  const adminApiUrl = getAdminApiUrl(envKey)
  if (!adminApiUrl || !token) return false
  try {
    const res = await fetch(`${adminApiUrl}/admin/overview?window=15m`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })
    return res.ok
  } catch {
    return false
  }
}

export default function LoginPage() {
  const router = useRouter()
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [adminEnv, setAdminEnvState] = useState(() => getAdminEnvironment())
  const [envOptions] = useState(() => getAvailableAdminEnvironments())

  useEffect(() => {
    let mounted = true
    const run = async () => {
      if (mounted) {
        setLoading(true)
        setError("")
      }
      try {
        const token = getStoredIdToken()
        if (token && !isTokenExpired(token)) {
          if (await hasAdminAccess(token, adminEnv)) {
            router.replace("/")
            return
          }
          clearAuth()
          setError("Signed-in account is not authorized for this admin panel. Please use an allowlisted admin email.")
        }
        await handleLoginCallback()
        const fresh = getStoredIdToken()
        if (fresh && !isTokenExpired(fresh)) {
          if (await hasAdminAccess(fresh, adminEnv)) {
            router.replace("/")
            return
          }
          clearAuth()
          setError("Sign-in succeeded but this account is not authorized for admin access.")
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "Login failed")
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void run()
    return () => {
      mounted = false
    }
  }, [router, adminEnv])

  const onSelectEnvironment = (envKey) => {
    const selected = setAdminEnvironment(envKey)
    setAdminEnvState(selected)
  }

  return (
    <div className="login-wrap">
      <div className="login-box">
        <h1>Admin Sign In</h1>
        <p>Use Cognito Hosted UI to continue.</p>
        {envOptions.length > 1 ? (
          <div className="login-env-row">
            <span className="label">Environment</span>
            <div className="env-toggle" role="group" aria-label="Admin environment">
              {envOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={adminEnv === option.key ? "env-btn active" : "env-btn"}
                  onClick={() => onSelectEnvironment(option.key)}
                  disabled={loading}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {error ? <div className="login-error">{error}</div> : null}
        <button type="button" className="button" disabled={loading} onClick={() => void startLogin()}>
          {loading ? "Checking session..." : "Sign in with Cognito"}
        </button>
      </div>
    </div>
  )
}
