"use client"

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/app/Sidebar"
import { RouteStatusSurface } from "@/components/app/RouteStatusSurface"
import { SessionLoadingShell, SessionMainSkeleton } from "@/components/app/RouteLoadingSkeleton"
import { SessionView, TopBar } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { readSessionCache, writeSessionCache } from "@/lib/sessionCache"
import { normalizeSessionFacingText } from "@/lib/sessionText"
import type { Session } from "@/types/block"
import { ThemeProvider, useThemeColors, useIsDark, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { useShellLayout } from "@/context/ShellLayoutContext"

/* ——— Lazy-loaded modals (same pattern as /app/page.tsx) ——— */
const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function SessionRouteContent() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const router = useRouter()
  const { state, setActiveView, upsertConversation, renameConversation, openDeleteConfirm } = useChat()
  const { guideOpen, searchOpen } = state
  const { user, loading } = useAuth()
  const searchParams = useSearchParams()
  const inShell = useShellLayout()?.inShell ?? false
  const sessionShellStyle = {
    position: "fixed" as const,
    inset: 0,
    zIndex: 60,
    display: "flex",
    background: COLORS.bg,
  }
  const gateShellStyle = {
    position: "fixed" as const,
    inset: 0,
    zIndex: 70,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: COLORS.bg,
    padding: "24px",
  }

  const sessionId = useMemo(() => searchParams.get("id")?.trim() || "", [searchParams])
  const sessionViewReadyRef = useRef(false)
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  /* Keep last valid session so we never flash to skeleton during generation / conversation updates */
  const lastSessionRef = useRef<Session | null>(null)
  if (session && session.id === sessionId) lastSessionRef.current = session
  /* Use cached session from context on first paint so we never show load animation when already on page / refresh */
  const cachedForSession = sessionId
    ? state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)?.cachedSession
    : null
  /* Per-session storage cache: open any recents item (not just the first) without blackout */
  const sessionFromStorage = useMemo(
    () => (sessionId ? readSessionCache(sessionId) : null),
    [sessionId],
  )
  const sessionForRender: Session | null =
    session
    ?? (cachedForSession && cachedForSession.id === sessionId ? cachedForSession : null)
    ?? (sessionFromStorage?.id === sessionId ? sessionFromStorage : null)
    ?? (lastSessionRef.current?.id === sessionId ? lastSessionRef.current : null)

  /* Navigate away when current session is deleted (e.g. from modal).
     Only run after we've loaded this session — otherwise we'd redirect on initial load
     before upsertSidebarSession adds it to conversations. */
  const hasLoadedSessionRef = useRef(false)
  useEffect(() => {
    hasLoadedSessionRef.current = false
    lastSessionRef.current = null
  }, [sessionId])
  useEffect(() => {
    if (session && session.id === sessionId) hasLoadedSessionRef.current = true
  }, [session, sessionId])
  useEffect(() => {
    if (!sessionId) return
    if (!hasLoadedSessionRef.current) return
    const exists = state.conversations.some((c) => c.id === sessionId || c.backendSessionId === sessionId)
    if (!exists) router.push("/app")
  }, [sessionId, state.conversations, router])

  const upsertSidebarSession = useCallback(
    (
      id: string,
      uiSession: Session,
      backendMeta?: { title?: string; created_at?: string; updated_at?: string },
    ) => {
      const derivedTitle =
        normalizeSessionFacingText(uiSession.question)
        || normalizeSessionFacingText(backendMeta?.title)
        || "Untitled session"
      /* Use backend updated_at when present; otherwise bump to now so recency moves to top immediately */
      const updatedAt = backendMeta?.updated_at || new Date().toISOString()

      upsertConversation({
        id,
        kind: "block",
        backendSessionId: id,
        title: derivedTitle,
        createdAt: backendMeta?.created_at || uiSession.createdAt || new Date().toISOString(),
        updatedAt,
        messages: [],
        cachedSession: uiSession,
      })
    },
    [upsertConversation],
  )

  const hydrateSession = useCallback(async (id: string) => {
    try {
      let nextSession: Session | null = null
      let latestBackend: Awaited<ReturnType<typeof fetchBackendSession>> | null = null
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const backend = await fetchBackendSession(id)
        latestBackend = backend
        nextSession = toUiSession(backend, { questionFallback: session?.question })
        if (nextSession.blocks.length > 0 || attempt === 4) break
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      if (nextSession) {
        setSession(nextSession)
        upsertSidebarSession(
          id,
          nextSession,
          latestBackend
            ? {
              created_at: latestBackend.created_at,
              updated_at: latestBackend.updated_at,
            }
            : undefined,
        )
      }
      setError(null)
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unknown error"
      setError(message)
    }
  }, [session?.question, upsertSidebarSession])

  const missingSessionId = !sessionId

  /* Set activeView before first paint so sidebar shows this session as selected immediately (no flash). */
  useLayoutEffect(() => {
    if (!sessionId) return
    setActiveView(`block-${sessionId}`)
  }, [sessionId, setActiveView])

  useEffect(() => {
    // Reset bootstrap state before route-sync effect runs, so a session switch
    // doesn't redirect back to the previous block route.
    sessionViewReadyRef.current = false
  }, [sessionId])

  useEffect(() => {
    if (!sessionId) return
    const view = state.activeView
    const targetView = `block-${sessionId}`

    // Bootstrap once: mark ready so we don't keep overwriting; redirect logic still runs from URL/state.
    if (!sessionViewReadyRef.current) {
      sessionViewReadyRef.current = true
      return
    }

    if (view === targetView) return

    const STATIC_ROUTES: Record<string, string> = {
      blocks: "/blocks",
      feedback: "/feedback",
      settings: "/settings",
      profile: "/profile",
    }
    if (STATIC_ROUTES[view]) {
      router.push(STATIC_ROUTES[view])
      return
    }
    if (view === "new" || view === "guide" || view.startsWith("block-demo-") || view.startsWith("chat-")) {
      router.push(`/app?view=${view}`)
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
    if (!loading && !user) {
      try { sessionStorage.setItem("fp-auth-redirect", window.location.href) } catch { }
      window.location.href = "/"
    }
  }, [loading, user])

  useEffect(() => {
    if (!sessionId) return
    if (!user) return

    let cancelled = false

    // 1. Resolve from state (conversation may have been renamed — use its title)
    const existing = state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)
    const currentSession = session ?? (lastSessionRef.current?.id === sessionId ? lastSessionRef.current : null)
    if (!existing) {
      /* Don't clear session when we still have lastSessionRef for this id (avoids black screen when list temporarily doesn't have it or during generation). */
      if (currentSession?.id !== sessionId) setSession(null)
      setError(null)
      return
    }
    if (existing.cachedSession) {
      const fromCache = {
        ...existing.cachedSession,
        question: existing.title ?? existing.cachedSession.question,
      }
      /* Don't overwrite with stale cache when local session has more blocks (streaming in progress). */
      const cacheNewer = !currentSession || fromCache.blocks.length >= currentSession.blocks.length
      if (cacheNewer) {
        setSession(fromCache)
        writeSessionCache(sessionId, fromCache)
      }
      setError(null)
    } else {
      /* Clear only when we have a different session (navigate away). Do not clear when same session has no cachedSession yet (avoids blackout during streaming). */
      if (session && session.id !== sessionId) {
        setSession(null)
      }
      setError(null)
    }

    // 2. Silent background fetch (only when session is in list; if just deleted, we returned above)
    void (async () => {
      try {
        const backend = await fetchBackendSession(sessionId)
        if (cancelled) return
        const uiSession = toUiSession(backend)
        setSession(uiSession)
        writeSessionCache(sessionId, uiSession)
        upsertSidebarSession(sessionId, uiSession, {
          title: backend.title,
          created_at: backend.created_at,
          updated_at: backend.updated_at,
        })
      } catch (e) {
        if (cancelled) return
        if (!existing.cachedSession) {
          const message = e instanceof Error ? e.message : "Unknown error"
          setError(message)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [sessionId, user, upsertSidebarSession, state.conversations])

  const conversationTitleFromCache = sessionId
    ? state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)?.title ?? "Untitled session"
    : "Untitled session"

  /* sessionInList: avoid skeleton/blackout when this session is in sidebar (ChatGPT-style). */
  const sessionInList = Boolean(sessionId && state.conversations.some((c) => c.id === sessionId || c.backendSessionId === sessionId))

  const shellOnly = inShell && sessionId && sessionInList && !sessionForRender
  const shellOnlyContent = (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0, background: COLORS.bg }}>
      <TopBar
        title={conversationTitleFromCache}
        session={undefined}
        backendSessionId={sessionId}
        isMainBlockActive
        onRename={(t) => renameConversation(sessionId, t)}
        onDelete={() => openDeleteConfirm(sessionId, conversationTitleFromCache)}
        onOpenMap={() => {}}
        isSyncing={false}
        COLORS={COLORS}
        isDark={isDark}
      />
      <div style={{ flex: 1, minHeight: 0, background: COLORS.bg }} aria-hidden />
    </div>
  )

  /* Only show auth loading skeleton when we don't have a session to show. Use shell only when session is in list to avoid blackout. */
  if (loading && !sessionForRender) {
    if (shellOnly) return shellOnlyContent
    if (inShell && sessionId) {
      return (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>
          <TopBar
            title={conversationTitleFromCache}
            session={undefined}
            backendSessionId={sessionId}
            isMainBlockActive
            onRename={(t) => renameConversation(sessionId, t)}
            onDelete={() => openDeleteConfirm(sessionId, conversationTitleFromCache)}
            onOpenMap={() => {}}
            isSyncing={false}
            COLORS={COLORS}
            isDark={isDark}
          />
          <SessionMainSkeleton insetMode="overlay" showHeader={false} />
        </div>
      )
    }
    return inShell ? <SessionMainSkeleton insetMode="overlay" /> : <SessionLoadingShell />
  }

  if (!user && !sessionForRender) {
    if (shellOnly) return shellOnlyContent
    if (inShell && sessionId) {
      return (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>
          <TopBar
            title={conversationTitleFromCache}
            session={undefined}
            backendSessionId={sessionId}
            isMainBlockActive
            onRename={(t) => renameConversation(sessionId, t)}
            onDelete={() => openDeleteConfirm(sessionId, conversationTitleFromCache)}
            onOpenMap={() => {}}
            isSyncing={false}
            COLORS={COLORS}
            isDark={isDark}
          />
          <SessionMainSkeleton insetMode="overlay" showHeader={false} />
        </div>
      )
    }
    return inShell ? <SessionMainSkeleton insetMode="overlay" /> : <SessionLoadingShell />
  }

  if (missingSessionId) {
    const surface = (
      <RouteStatusSurface
        colors={COLORS}
        title="Invalid session link"
        message="The session URL is missing an id."
        tone="warning"
        shellStyle={gateShellStyle}
      />
    )
    return inShell ? <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{surface}</div> : surface
  }

  if (error) {
    const surface = (
      <RouteStatusSurface
        colors={COLORS}
        title="Failed to load session"
        message="We couldn't load this session right now."
        detail={error}
        tone="error"
        shellStyle={gateShellStyle}
      />
    )
    return inShell ? <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{surface}</div> : surface
  }

  /* When session isn't loaded yet: if we have it in the sidebar list, show shell only (no skeleton) to avoid blackout (ChatGPT-style). */
  if (!sessionForRender) {
    if (shellOnly) return shellOnlyContent
    if (inShell && sessionId) {
      return (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>
          <TopBar
            title={conversationTitleFromCache}
            session={undefined}
            backendSessionId={sessionId}
            isMainBlockActive
            onRename={(t) => renameConversation(sessionId, t)}
            onDelete={() => openDeleteConfirm(sessionId, conversationTitleFromCache)}
            onOpenMap={() => {}}
            isSyncing={false}
            COLORS={COLORS}
            isDark={isDark}
          />
          <SessionMainSkeleton insetMode="overlay" showHeader={false} />
        </div>
      )
    }
    return inShell ? <SessionMainSkeleton insetMode="overlay" /> : <SessionLoadingShell />
  }

  let sessionWithPreBlock: Session = sessionForRender
  try {
    const stashed = sessionStorage.getItem(`fp-preblock-${sessionId}`)
    if (stashed) {
      const preBlock = JSON.parse(stashed) as Session["preBlockConversation"]
      sessionStorage.removeItem(`fp-preblock-${sessionId}`)
      sessionWithPreBlock = {
        ...sessionForRender,
        preBlockConversation: preBlock && preBlock.length > 0 ? preBlock : sessionForRender.preBlockConversation,
      }
    }
  } catch {
    /* Ignore */
  }

  /* Overwrite title with conversation title from state so renames from sidebar/blocks show immediately */
  const conversationTitle = state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)?.title
  const sessionToPass: Session =
    conversationTitle != null
      ? { ...sessionWithPreBlock, question: conversationTitle }
      : sessionWithPreBlock

  const mainContent = (
    <>
      {sessionToPass.blocks.length === 0 ? (
        <GuidedSessionView
          key={`guided-resume-${sessionId}`}
          resumeSessionId={sessionId}
          resumePreBlockConversation={sessionToPass.preBlockConversation}
          resumeTopic={conversationTitle ?? sessionToPass.question}
          onSessionHydrated={hydrateSession}
        />
      ) : (
        <SessionView
          key={sessionId}
          initialSession={sessionToPass}
          backendSessionId={sessionId}
          conversationId={sessionId}
          sidebarTitle={conversationTitle}
          onRenameToSidebar={renameConversation}
          onDeleteToSidebar={() => { }}
          onSessionRefreshed={(refreshedSession, meta) =>
            upsertSidebarSession(sessionId, refreshedSession, {
              created_at: meta.created_at,
              updated_at: meta.updated_at,
              title: meta.title,
            })
          }
        />
      )}
    </>
  )

  if (inShell) {
    return <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>{mainContent}</div>
  }

  return (
    <div style={sessionShellStyle}>
      <Suspense fallback={null}>
        {guideOpen && <GoldenGuideModal COLORS={COLORS} />}
        {searchOpen && <SearchModal COLORS={COLORS} />}
        <DeleteConfirmModal COLORS={COLORS} />
      </Suspense>

      <Sidebar />
      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>
        {mainContent}
      </main>
    </div>
  )
}

export default function SessionPageClient() {
  const inShell = useShellLayout()?.inShell ?? false
  if (inShell) {
    return <SessionRouteContent />
  }
  return (
    <ThemeProvider>
      <ChatProvider>
        <SessionRouteContent />
      </ChatProvider>
    </ThemeProvider>
  )
}
