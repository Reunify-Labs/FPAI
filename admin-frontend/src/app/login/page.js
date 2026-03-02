"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { getStoredIdToken, handleLoginCallback, isTokenExpired, startLogin } from "@/lib/auth"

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
          router.replace("/")
          return
        }
        await handleLoginCallback()
        const fresh = getStoredIdToken()
        if (fresh && !isTokenExpired(fresh)) {
          router.replace("/")
          return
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
