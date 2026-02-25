"use client"

import { lazy, Suspense, useEffect, useMemo, useRef, useState, useCallback } from "react"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import ChatInput from "@/components/app/ChatInput"
import MessageList from "@/components/app/MessageList"
import { RouteStatusSurface } from "@/components/app/RouteStatusSurface"
import { InlineSessionSkeleton, SessionLoadingShell } from "@/components/app/RouteLoadingSkeleton"
import { SessionView } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { FONTS } from "@/lib/constants"
import { ThemeProvider, useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { DUMMY_BLOCK_SESSION } from "@/data/dummy-block-session"
import type { Session } from "@/types/block"
import { useAuth } from "@/context/AuthContext"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { user, loading, openLoginModal, isConfigured } = useAuth()

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access the app.")
    }
  }, [loading, user, openLoginModal])

  const gateShellStyle: React.CSSProperties = {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: COLORS.bg,
    padding: "24px",
  }

  if (loading) {
    return <SessionLoadingShell />
  }

  if (!user) {
    return (
      <RouteStatusSurface
        colors={COLORS}
        title="Sign in required"
        message="Please sign in to access your sessions and chats."
        detail={!isConfigured ? "Firebase auth is not configured in this environment." : null}
        actionLabel="Open Login"
        onAction={() => openLoginModal("Sign in to access the app.")}
        tone="neutral"
        shellStyle={gateShellStyle}
      />
    )
  }

  return <>{children}</>
}

function ChatSessionView({ chatId }: { chatId: string }) {
  const COLORS = useThemeColors()
  const { state } = useChat()
  const conversation = useMemo(
    () => state.conversations.find((c) => c.id === chatId),
    [state.conversations, chatId],
  )

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%" }}>
      <MessageList messages={conversation?.messages ?? []} />

      {(!conversation || conversation.messages.length === 0) && (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ color: COLORS.textTertiary, fontSize: "14px", fontFamily: FONTS.sans }}>
            Start a conversation.
          </p>
        </div>
      )}

      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div style={{ pointerEvents: "auto" }}>
          <ChatInput />
        </div>
      </div>
    </div>
  )
}

function BackendBlockSessionView({ sessionId }: { sessionId: string }) {
  const COLORS = useThemeColors()
  const { state, renameConversation, deleteConversation, upsertConversation } = useChat()
  const conversation = useMemo(
    () => state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId),
    [state.conversations, sessionId],
  )

  const [session, setSession] = useState<Session | null>(() => conversation?.cachedSession ?? null)
  const [error, setError] = useState<string | null>(null)

  const hydrateSession = useCallback(async (id: string) => {
    try {
      let nextSession: Session | null = null
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const backend = await fetchBackendSession(id)
        nextSession = toUiSession(backend, {
          questionFallback: conversation?.title,
        })
        if (nextSession.blocks.length > 0 || attempt === 4) break
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      if (nextSession) setSession(nextSession)
      setError(null)
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown error"
      setError(message)
    }
  }, [conversation?.title])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const backend = await fetchBackendSession(sessionId)
        if (cancelled) return
        const nextSession = toUiSession(backend, {
          questionFallback: conversation?.title,
        })
        setSession(nextSession)

        if (conversation) {
          upsertConversation({
            ...conversation,
            cachedSession: nextSession,
            updatedAt: backend.updated_at || new Date().toISOString(),
          })
        }
      } catch (e) {
        if (cancelled) return
        if (!conversation?.cachedSession) {
          const message = e instanceof Error ? e.message : "Unknown error"
          setError(message)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [sessionId])

  if (error) {
    return (
      <RouteStatusSurface
        colors={COLORS}
        title="Failed to load session"
        message="We couldn't load this session right now."
        detail={error}
        tone="error"
        insetMode="inline"
      />
    )
  }

  if (!session) {
    return <InlineSessionSkeleton />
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

  if (sessionWithPreBlock.blocks.length === 0) {
    return (
      <GuidedSessionView
        key={`guided-resume-${sessionId}`}
        resumeSessionId={sessionId}
        resumePreBlockConversation={sessionWithPreBlock.preBlockConversation}
        resumeTopic={conversation?.title || sessionWithPreBlock.question}
        onSessionHydrated={hydrateSession}
      />
    )
  }

  const conversationId = conversation?.id ?? sessionId
  return (
    <SessionView
      key={sessionId}
      initialSession={sessionWithPreBlock}
      backendSessionId={sessionId}
      conversationId={conversationId}
      sidebarTitle={conversation?.title}
      onRenameToSidebar={renameConversation}
      onDeleteToSidebar={deleteConversation}
      onSessionRefreshed={(refreshedSession, meta) => {
        upsertConversation({
          id: conversationId,
          kind: "block",
          backendSessionId: sessionId,
          title: meta.title ?? conversation?.title ?? "Untitled session",
          createdAt: meta.created_at ?? conversation?.createdAt ?? new Date().toISOString(),
          updatedAt: meta.updated_at ?? new Date().toISOString(),
          messages: [],
          cachedSession: refreshedSession,
        })
      }}
    />
  )
}

/* ═══════════ Content router ═══════════ */

function AppContent() {
  const COLORS = useThemeColors()
  const { state, renameConversation, deleteConversation, upsertConversation, setActiveView } = useChat()
  const { activeView, guideOpen, searchOpen } = state
  const searchParams = useSearchParams()
  const router = useRouter()

  const [initialPrompt, setInitialPrompt] = useState<string | null>(null)
  const consumedRef = useRef(false)

  const [sharedSession, setSharedSession] = useState<Session | null>(null)

  useEffect(() => {
    if (consumedRef.current) return
    const q = searchParams.get("q")
    const v = searchParams.get("view")

    if (!q && !v) return

    consumedRef.current = true

    if (q) {
      setInitialPrompt(q)
    }

    if (v) {
      const validInAppViews = ["new", "guide", "block-session-demo"]
      if (
        validInAppViews.includes(v) ||
        v.startsWith("block-demo-") ||
        v.startsWith("chat-") ||
        v.startsWith("block-")
      ) {
        setActiveView(v as any)
      }
    }

    const newParams = new URLSearchParams(searchParams.toString())
    newParams.delete("q")
    newParams.delete("view")
    const qs = newParams.toString()
    router.replace(qs ? `/app?${qs}` : "/app", { scroll: false })
  }, [searchParams, router, setActiveView])

  const clearInitialPrompt = useCallback(() => {
    setInitialPrompt(null)
  }, [])

  const resetKeyRef = useRef(0)
  const prevViewRef = useRef(activeView)
  const [resetKey, setResetKey] = useState(0)

  const [demoSessions, setDemoSessions] = useState<Record<string, Session>>({})

  useEffect(() => {
    const sessionParam = searchParams.get("session")
    if (!sessionParam || sharedSession) return
    try {
      const base64 = decodeURIComponent(sessionParam)
      const decoded = JSON.parse(decodeURIComponent(escape(atob(base64)))) as Session
      if (decoded?.blocks && Array.isArray(decoded.blocks)) {
        setSharedSession(decoded)
        setDemoSessions((prev) => ({ ...prev, [decoded.id]: decoded }))
        upsertConversation(
          { id: decoded.id, kind: "block", title: decoded.question, createdAt: decoded.createdAt, updatedAt: decoded.createdAt ?? new Date().toISOString(), messages: [] },
          `block-demo-${decoded.id}`,
        )
        setActiveView(`block-demo-${decoded.id}`)
        router.replace("/app", { scroll: false })
      }
    } catch {
      /* Ignore invalid session param */
    }
  }, [searchParams, router, sharedSession, upsertConversation, setActiveView])

  useEffect(() => {
    if (activeView === "new") {
      resetKeyRef.current += 1
      setResetKey(resetKeyRef.current)
    }
    prevViewRef.current = activeView
  }, [activeView])

  const handleSessionComplete = useCallback((session: Session) => {
    setDemoSessions((prev) => ({ ...prev, [session.id]: session }))
  }, [])

  const content = useMemo(() => {
    if (activeView === "new") return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} onSessionComplete={handleSessionComplete} />
    if (activeView.startsWith("block-demo-")) {
      const demoId = activeView.replace("block-demo-", "")
      const demoSession = demoSessions[demoId] ?? (demoId === "demo-structure" ? DUMMY_BLOCK_SESSION : undefined)
      if (demoSession) return <SessionView initialSession={demoSession} conversationId={demoSession.id} onRenameToSidebar={renameConversation} onDeleteToSidebar={deleteConversation} />
    }
    if (activeView.startsWith("block-")) return <BackendBlockSessionView key={activeView} sessionId={activeView.replace("block-", "")} />
    if (activeView.startsWith("chat-")) return <ChatSessionView chatId={activeView.replace("chat-", "")} />
    return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} />
  }, [activeView, resetKey, initialPrompt, clearInitialPrompt, handleSessionComplete, demoSessions])

  const appShell = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        background: COLORS.bg,
      }}
    >
      <Suspense fallback={null}>
        {guideOpen && <GoldenGuideModal COLORS={COLORS} />}
        {searchOpen && <SearchModal COLORS={COLORS} />}
        <DeleteConfirmModal COLORS={COLORS} />
      </Suspense>

      <Sidebar />

      <main
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: COLORS.bg,
        }}
      >
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <ErrorBoundary>{content}</ErrorBoundary>
        </div>
      </main>
    </div>
  )

  return <AuthGate>{appShell}</AuthGate>
}

export default function AppPage() {
  return (
    <ThemeProvider>
      <ChatProvider>
        <Suspense fallback={null}>
          <AppContent />
        </Suspense>
      </ChatProvider>
    </ThemeProvider>
  )
}
