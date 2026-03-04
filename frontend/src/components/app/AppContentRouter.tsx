"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import { useChat } from "@/context/ChatContext"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import ChatInput from "@/components/app/ChatInput"
import MessageList from "@/components/app/MessageList"
import { RouteStatusSurface } from "@/components/app/RouteStatusSurface"
import { InlineSessionSkeleton } from "@/components/app/RouteLoadingSkeleton"
import { SessionView } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { FONTS } from "@/lib/constants"
import { useThemeColors } from "@/context/ThemeContext"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { DUMMY_BLOCK_SESSION } from "@/data/dummy-block-session"
import type { Session } from "@/types/block"
import type { SidebarView } from "@/types/chat"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"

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
      const mapped = toUserFacingError(e, {
        context: "session_load",
        fallback: "We could not load this session right now. Please try again shortly.",
      })
      logHiddenError("app.session.hydrate", e, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
        session_id: id,
      })
      setError(mapped.message)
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
          const mapped = toUserFacingError(e, {
            context: "session_load",
            fallback: "We could not load this session right now. Please try again shortly.",
          })
          logHiddenError("app.session.initial_load", e, {
            template_id: mapped.templateId,
            raw_message: mapped.rawMessage,
            session_id: sessionId,
          })
          setError(mapped.message)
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

/**
 * Content router for /app (New Block and in-app views).
 * Renders only the main content; must be used inside AppShell (dashboard layout).
 */
export function AppContentRouter() {
  const { state, renameConversation, deleteConversation, upsertConversation, setActiveView } = useChat()
  const { activeView } = state
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const effectiveView = (pathname === "/app" && !searchParams.get("view")) ? "new" : activeView

  useLayoutEffect(() => {
    if (pathname === "/app" && !searchParams.get("view") && activeView !== "new") setActiveView("new")
  }, [pathname, searchParams, activeView, setActiveView])

  const [initialPrompt, setInitialPrompt] = useState<string | null>(() => searchParams.get("q"))
  const consumedRef = useRef(false)

  useEffect(() => {
    if (consumedRef.current) return
    const q = searchParams.get("q")
    const v = searchParams.get("view")
    if (!q && !v) return
    consumedRef.current = true
    if (v) {
      const validInAppViews = ["new", "guide", "block-session-demo"]
      if (
        validInAppViews.includes(v) ||
        v.startsWith("block-demo-") ||
        v.startsWith("chat-") ||
        v.startsWith("block-")
      ) {
        setActiveView(v as SidebarView)
      }
    }
    const newParams = new URLSearchParams(searchParams.toString())
    newParams.delete("view")
    if (!q) newParams.delete("q")
    const qs = newParams.toString()
    router.replace(qs ? `/app?${qs}` : "/app", { scroll: false })
  }, [searchParams, router, setActiveView])

  const clearInitialPrompt = useCallback(() => {
    setInitialPrompt(null)
    router.replace("/app", { scroll: false })
  }, [router])
  const [resetKey, setResetKey] = useState(0)
  const [demoSessions, setDemoSessions] = useState<Record<string, Session>>({})

  useEffect(() => {
    const sessionParam = searchParams.get("session")
    if (!sessionParam) return
    try {
      const base64 = decodeURIComponent(sessionParam)
      const decoded = JSON.parse(decodeURIComponent(escape(atob(base64)))) as Session
      if (decoded?.blocks && Array.isArray(decoded.blocks)) {
        queueMicrotask(() => {
          setDemoSessions((prev) => ({ ...prev, [decoded.id]: decoded }))
        })
        upsertConversation(
          { id: decoded.id, kind: "block", title: decoded.question, createdAt: decoded.createdAt, updatedAt: decoded.createdAt ?? new Date().toISOString(), messages: [] },
          `block-demo-${decoded.id}`,
        )
        setActiveView(`block-demo-${decoded.id}`)
        router.replace("/app", { scroll: false })
      }
    } catch {
      /* Ignore */
    }
  }, [searchParams, router, upsertConversation, setActiveView])

  useEffect(() => {
    if (activeView === "new" && !initialPrompt) {
      queueMicrotask(() => setResetKey((k) => k + 1))
    }
  }, [activeView, initialPrompt])

  const handleSessionComplete = useCallback((session: Session) => {
    setDemoSessions((prev) => ({ ...prev, [session.id]: session }))
  }, [])

  const content = useMemo(() => {
    if (effectiveView === "new") return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} onSessionComplete={handleSessionComplete} />
    if (effectiveView.startsWith("block-demo-")) {
      const demoId = effectiveView.replace("block-demo-", "")
      const demoSession = demoSessions[demoId] ?? (demoId === "demo-structure" ? DUMMY_BLOCK_SESSION : undefined)
      if (demoSession) return <SessionView initialSession={demoSession} conversationId={demoSession.id} onRenameToSidebar={renameConversation} onDeleteToSidebar={deleteConversation} />
    }
    if (effectiveView.startsWith("block-") && effectiveView !== "block-lab") return <BackendBlockSessionView key={effectiveView} sessionId={effectiveView.replace("block-", "")} />
    if (effectiveView.startsWith("chat-")) return <ChatSessionView chatId={effectiveView.replace("chat-", "")} />
    return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} />
  }, [effectiveView, resetKey, initialPrompt, clearInitialPrompt, handleSessionComplete, demoSessions, renameConversation, deleteConversation])

  return <ErrorBoundary>{content}</ErrorBoundary>
}
