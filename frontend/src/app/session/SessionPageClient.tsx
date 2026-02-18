"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { SessionView } from "@/components/blocks/SessionView"
import { FONTS } from "@/lib/constants"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import type { Session } from "@/types/block"
import { ThemeProvider, useThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"

function SessionRouteContent() {
  const COLORS = useThemeColors()
  const { user, loading, openLoginModal, isConfigured } = useAuth()
  const searchParams = useSearchParams()

  const sessionId = useMemo(() => searchParams.get("id")?.trim() || "", [searchParams])

  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)

  const missingSessionId = !sessionId

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access this session.")
    }
  }, [loading, user, openLoginModal])

  useEffect(() => {
    if (!sessionId) return
    if (!user) return

    let cancelled = false

    void (async () => {
      setError(null)
      setSession(null)

      try {
        const backend = await fetchBackendSession(sessionId)
        if (cancelled) return
        setSession(toUiSession(backend))
      } catch (e) {
        if (cancelled) return
        const message = e instanceof Error ? e.message : "Unknown error"
        setError(message)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [sessionId, user])

  if (loading) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS.bg,
          padding: "24px",
        }}
      >
        <p
          style={{
            margin: 0,
            fontFamily: FONTS.sans,
            fontSize: "14px",
            color: COLORS.textSecondary,
          }}
        >
          Checking authentication...
        </p>
      </div>
    )
  }

  if (!user) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS.bg,
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: "720px", width: "100%" }}>
          <h1
            style={{
              margin: "0 0 10px",
              fontFamily: FONTS.sans,
              fontSize: "22px",
              fontWeight: 600,
              color: COLORS.textPrimary,
            }}
          >
            Sign in required
          </h1>
          <p
            style={{
              margin: "0 0 14px",
              fontFamily: FONTS.sans,
              fontSize: "14px",
              lineHeight: 1.6,
              color: COLORS.textSecondary,
            }}
          >
            Please sign in to access this session.
          </p>
          <button
            onClick={() => openLoginModal("Sign in to access this session.")}
            style={{
              border: "none",
              borderRadius: "8px",
              background: "#C47500",
              color: "#fff",
              padding: "10px 14px",
              fontFamily: FONTS.sans,
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Open Login
          </button>
          {!isConfigured ? (
            <p style={{ margin: "12px 0 0", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
              Firebase auth is not configured in this environment.
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  if (missingSessionId) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS.bg,
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: "720px", width: "100%" }}>
          <h1
            style={{
              margin: "0 0 10px",
              fontFamily: FONTS.sans,
              fontSize: "22px",
              fontWeight: 600,
              color: COLORS.textPrimary,
            }}
          >
            Invalid session link
          </h1>
          <p
            style={{
              margin: 0,
              fontFamily: FONTS.sans,
              fontSize: "14px",
              lineHeight: 1.6,
              color: COLORS.textSecondary,
            }}
          >
            Missing session id in URL.
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS.bg,
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: "720px", width: "100%" }}>
          <h1
            style={{
              margin: "0 0 10px",
              fontFamily: FONTS.sans,
              fontSize: "22px",
              fontWeight: 600,
              color: COLORS.textPrimary,
            }}
          >
            Failed to load session
          </h1>
          <p
            style={{
              margin: 0,
              fontFamily: FONTS.sans,
              fontSize: "14px",
              lineHeight: 1.6,
              color: COLORS.danger,
            }}
          >
            {error}
          </p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: COLORS.bg,
          padding: "24px",
        }}
      >
        <p
          style={{
            margin: 0,
            fontFamily: FONTS.sans,
            fontSize: "14px",
            color: COLORS.textSecondary,
          }}
        >
          Loading session...
        </p>
      </div>
    )
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        background: COLORS.bg,
      }}
    >
      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <SessionView initialSession={session} backendSessionId={sessionId} />
      </main>
    </div>
  )
}

export default function SessionPageClient() {
  return (
    <ThemeProvider>
      <SessionRouteContent />
    </ThemeProvider>
  )
}
