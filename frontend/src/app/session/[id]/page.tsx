"use client"

// Required for `output: 'export'` — session IDs are not known at build time,
// so we export an empty list and rely on client-side useParams() at runtime.
export function generateStaticParams() {
  return []
}

import { useEffect, useMemo, useState } from "react"
import { useParams } from "next/navigation"
import { SessionView } from "@/components/blocks/SessionView"
import { FONTS } from "@/lib/constants"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import type { Session } from "@/types/block"
import { ThemeProvider, useThemeColors } from "@/context/ThemeContext"

function SessionRouteContent() {
  const COLORS = useThemeColors()
  const params = useParams<{ id: string | string[] }>()

  const sessionId = useMemo(() => {
    const rawId = params?.id
    if (Array.isArray(rawId)) return rawId[0] || ""
    return rawId || ""
  }, [params])

  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)

  const missingSessionId = !sessionId

  useEffect(() => {
    if (!sessionId) return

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
  }, [sessionId])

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

export default function SessionRoutePage() {
  return (
    <ThemeProvider>
      <SessionRouteContent />
    </ThemeProvider>
  )
}
