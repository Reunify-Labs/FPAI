"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/app/Sidebar"
import { SessionView } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { FONTS } from "@/lib/constants"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import type { Session } from "@/types/block"
import { ThemeProvider, useThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ChatProvider, useChat } from "@/context/ChatContext"

function SessionRouteContent() {
  const COLORS = useThemeColors()
  const router = useRouter()
  const { state, setActiveView } = useChat()
  const { user, loading, openLoginModal, isConfigured, betaAccess, betaLoading, betaReason } = useAuth()
  const searchParams = useSearchParams()
  const sessionShellStyle = {
    position: "fixed" as const,
    inset: 0,
    zIndex: 60,
    display: "flex",
    background: COLORS.bg,
  }

  const sessionId = useMemo(() => searchParams.get("id")?.trim() || "", [searchParams])
  const sessionViewReadyRef = useRef(false)

  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)

  const hydrateSession = useCallback(async (id: string) => {
    try {
      let nextSession: Session | null = null
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const backend = await fetchBackendSession(id)
        nextSession = toUiSession(backend, { questionFallback: session?.question })
        if (nextSession.blocks.length > 0 || attempt === 4) break
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      if (nextSession) setSession(nextSession)
      setError(null)
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown error"
      setError(message)
    }
  }, [session?.question])

  const missingSessionId = !sessionId

  useEffect(() => {
    if (!sessionId) return
    const view = state.activeView
    const targetView = `block-${sessionId}`

    // Bootstrap once: force /session into its canonical block view before handling redirects.
    if (!sessionViewReadyRef.current) {
      if (view !== targetView) {
        setActiveView(targetView)
        return
      }
      sessionViewReadyRef.current = true
      return
    }

    if (view === targetView) return

    if (view === "new" || view === "blocks" || view === "feedback" || view === "settings" || view === "guide" || view === "block-session-demo" || view.startsWith("block-demo-") || view.startsWith("chat-")) {
      router.push("/app")
      return
    }
    if (view.startsWith("block-")) {
      const nextId = view.replace("block-", "")
      if (nextId && nextId !== sessionId) {
        router.push(`/session?id=${encodeURIComponent(nextId)}`)
      }
    }
  }, [state.activeView, sessionId, router, setActiveView])

  useEffect(() => {
    sessionViewReadyRef.current = false
  }, [sessionId])

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access this session.")
    }
  }, [loading, user, openLoginModal])

  useEffect(() => {
    if (!sessionId) return
    if (!user || !betaAccess) return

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
  }, [sessionId, user, betaAccess])

  if (loading || (user && betaLoading)) {
    return (
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
        <p
          style={{
            margin: 0,
            fontFamily: FONTS.sans,
            fontSize: "14px",
            color: COLORS.textSecondary,
          }}
        >
          {loading ? "Checking authentication..." : "Checking beta access..."}
        </p>
      </div>
    )
  }

  if (!user) {
    return (
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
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

  if (!betaAccess) {
    return (
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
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
            Invite required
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
            This beta session view is invite-only. Sign in with an invited account or redeem an invite link.
          </p>
          {betaReason ? (
            <p style={{ margin: "0 0 14px", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
              Access status: {betaReason}
            </p>
          ) : null}
          <button
            onClick={() => openLoginModal("Sign in with your invited account to access this session.")}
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
        </div>
      </div>
    )
  }

  if (missingSessionId) {
    return (
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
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
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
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
      <div style={{ ...sessionShellStyle, alignItems: "center", justifyContent: "center", padding: "24px" }}>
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

  let sessionWithPreBlock: Session = session
  try {
    const stashed = sessionStorage.getItem(`fp-preblock-${sessionId}`)
    if (stashed) {
      const preBlock = JSON.parse(stashed) as Session["preBlockConversation"]
      sessionStorage.removeItem(`fp-preblock-${sessionId}`)
      sessionWithPreBlock = {
        ...session,
        preBlockConversation: preBlock && preBlock.length > 0 ? preBlock : session.preBlockConversation,
      }
    }
  } catch {
    /* Ignore */
  }

  return (
    <div style={sessionShellStyle}>
      <Sidebar />
      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>
        {sessionWithPreBlock.blocks.length === 0 ? (
          <GuidedSessionView
            key={`guided-resume-${sessionId}`}
            resumeSessionId={sessionId}
            resumePreBlockConversation={sessionWithPreBlock.preBlockConversation}
            resumeTopic={sessionWithPreBlock.question}
            onSessionHydrated={hydrateSession}
          />
        ) : (
          <SessionView initialSession={sessionWithPreBlock} backendSessionId={sessionId} />
        )}
      </main>
    </div>
  )
}

export default function SessionPageClient() {
  return (
    <ThemeProvider>
      <ChatProvider>
        <SessionRouteContent />
      </ChatProvider>
    </ThemeProvider>
  )
}
