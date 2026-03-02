"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { clearAuth, getStoredIdToken, handleLoginCallback, isTokenExpired, startLogin } from "@/lib/auth"
import { ADMIN_API_URL } from "@/lib/config"

async function hasAdminAccess(token) {
  if (!ADMIN_API_URL || !token) return false
  try {
    const res = await fetch(`${ADMIN_API_URL}/admin/overview?window=15m`, {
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

  useEffect(() => {
    let mounted = true
    const run = async () => {
      try {
        const token = getStoredIdToken()
        if (token && !isTokenExpired(token)) {
          if (await hasAdminAccess(token)) {
            router.replace("/")
            return
          }
          clearAuth()
          setError("Signed-in account is not authorized for this admin panel. Please use an allowlisted admin email.")
        }
        await handleLoginCallback()
        const fresh = getStoredIdToken()
        if (fresh && !isTokenExpired(fresh)) {
          if (await hasAdminAccess(fresh)) {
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
  }, [router])

  return (
    <div className="login-wrap">
      <div className="login-box">
        <h1>Admin Sign In</h1>
        <p>Use Cognito Hosted UI to continue.</p>
        {error ? <div className="login-error">{error}</div> : null}
        <button type="button" className="button" disabled={loading} onClick={() => void startLogin()}>
          {loading ? "Checking session..." : "Sign in with Cognito"}
        </button>
      </div>
    </div>
  )
}
