"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { RouteStatusSurface } from "@/components/app/RouteStatusSurface"
import { SessionMainSkeleton } from "@/components/app/RouteLoadingSkeleton"
import { SessionView, TopBar } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { readSessionCache, writeSessionCache } from "@/lib/sessionCache"
import { normalizeSessionFacingText } from "@/lib/sessionText"
import type { Session } from "@/types/block"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { useChat } from "@/context/ChatContext"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"

function getSessionFingerprint(session: Session | null): string {
  if (!session) return "null"
  const lastBlock = session.blocks[session.blocks.length - 1]
  return [
    session.id,
    session.question,
    session.activeBlockId,
    String(session.blocks.length),
    lastBlock?.id || "",
    String(lastBlock?.content?.length ?? 0),
    String(session.preBlockConversation?.length ?? 0),
  ].join("|")
}

function SessionRouteContent() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const router = useRouter()
  const { state, setActiveView, upsertConversation, renameConversation, openDeleteConfirm } = useChat()
  const { user, loading } = useAuth()
  const searchParams = useSearchParams()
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
  const [lastStableSessions, setLastStableSessions] = useState<Record<string, Session>>({})
  const [error, setError] = useState<string | null>(null)
  const rememberSession = useCallback((nextSession: Session | null) => {
    setSession((prev) => {
      if (getSessionFingerprint(prev) === getSessionFingerprint(nextSession)) return prev
      return nextSession
    })
    if (nextSession?.id) {
      setLastStableSessions((prev) => {
        const existing = prev[nextSession.id] || null
        if (getSessionFingerprint(existing) === getSessionFingerprint(nextSession)) return prev
        return { ...prev, [nextSession.id]: nextSession }
      })
    }
  }, [])
  /* Use cached session from context on first paint so we never show load animation when already on page / refresh */
  const cachedForSession = sessionId
    ? state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)?.cachedSession
    : null
  /* Per-session storage cache: open any recents item (not just the first) without blackout */
  const sessionFromStorage = useMemo(
    () => (sessionId ? readSessionCache(sessionId) : null),
    [sessionId],
  )
  const sessionForRender: Session | null = useMemo(() => {
    if (!sessionId) return null
    const candidates: Session[] = [
      session,
      cachedForSession,
      sessionFromStorage,
      lastStableSessions[sessionId] || null,
    ].filter((candidate): candidate is Session => Boolean(candidate && candidate.id === sessionId))

    if (candidates.length === 0) return null

    let best = candidates[0]
    for (let i = 1; i < candidates.length; i += 1) {
      const candidate = candidates[i]
      if ((candidate.blocks?.length ?? 0) > (best.blocks?.length ?? 0)) {
        best = candidate
      }
    }
    return best
  }, [sessionId, session, cachedForSession, sessionFromStorage, lastStableSessions])

  /* Navigate away when current session is deleted (e.g. from modal).
     Only run after we've loaded this session — otherwise we'd redirect on initial load
     before upsertSidebarSession adds it to conversations. */
  const hasLoadedSessionRef = useRef(false)
  useEffect(() => {
    hasLoadedSessionRef.current = false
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
        rememberSession(nextSession)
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
      const mapped = toUserFacingError(e, {
        context: "session_load",
        fallback: "We could not load this session right now. Please try again shortly.",
      })
      logHiddenError("session_page.hydrate", e, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
        session_id: id,
      })
      setError(mapped.message)
    }
  }, [session?.question, upsertSidebarSession, rememberSession])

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
      documents: "/documents",
      blocks: "/blocks",
      feedback: "/feedback",
      settings: "/settings",
      profile: "/profile",
      "block-lab": "/block-lab",
    }
    if (STATIC_ROUTES[view]) {
      router.push(STATIC_ROUTES[view], { scroll: false })
      return
    }
    if (view === "new") {
      router.push("/app", { scroll: false })
      return
    }
    if (view === "guide" || view.startsWith("block-demo-") || view.startsWith("chat-")) {
      router.push(`/app?view=${view}`, { scroll: false })
      return
    }
    if (view.startsWith("block-")) {
      const nextId = view.replace("block-", "")
      if (nextId && nextId !== sessionId) {
        router.push(`/session?id=${encodeURIComponent(nextId)}`, { scroll: false })
      }
    }
  }, [state.activeView, sessionId, router, setActiveView])

  useEffect(() => {
    if (!loading && !user) {
      try { sessionStorage.setItem("fp-auth-redirect", window.location.href) } catch { }
      window.location.href = "/"
    }
  }, [loading, user])

  const inFlightFetchSessionIdRef = useRef<string | null>(null)
  const lastFetchAttemptAtRef = useRef<Record<string, number>>({})
  const MIN_SESSION_FETCH_INTERVAL_MS = 3_000
  const latestSessionIdRef = useRef(sessionId)
  const hasConversationCacheRef = useRef(false)

  useEffect(() => {
    latestSessionIdRef.current = sessionId
  }, [sessionId])

  const conversationEntry = useMemo(
    () => (sessionId ? state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId) ?? null : null),
    [sessionId, state.conversations],
  )

  useEffect(() => {
    hasConversationCacheRef.current = Boolean(conversationEntry?.cachedSession)
  }, [conversationEntry?.cachedSession])

  useEffect(() => {
    if (!sessionId) return
    if (!user) return

    const currentSession = sessionForRender
    if (!conversationEntry) {
      /* Sidebar list can be transient while route changes; don't clear local session state here. */
      queueMicrotask(() => setError(null))
      return
    }

    if (conversationEntry.cachedSession) {
      const fromCache = {
        ...conversationEntry.cachedSession,
        id: sessionId,
        question: conversationEntry.title ?? conversationEntry.cachedSession.question,
      }
      /* Don't overwrite with stale cache when local session has more blocks (streaming in progress).
         Also avoid same-shape cache re-applies that can trigger render loops while switching sessions. */
      const cacheNewer =
        !currentSession
        || currentSession.id !== sessionId
        || (
          getSessionFingerprint(fromCache) !== getSessionFingerprint(currentSession)
          && fromCache.blocks.length >= currentSession.blocks.length
        )
      if (cacheNewer) {
        queueMicrotask(() => rememberSession(fromCache))
        writeSessionCache(sessionId, fromCache)
      }
      queueMicrotask(() => setError(null))
      return
    }

    /* No cached session yet for this conversation: keep existing render state until fetch effect resolves. */
    queueMicrotask(() => setError(null))
  }, [sessionId, user, conversationEntry, sessionForRender, rememberSession])

  useEffect(() => {
    if (!sessionId) return
    if (!user) return

    const now = Date.now()
    const lastAttempt = lastFetchAttemptAtRef.current[sessionId] ?? 0
    if (inFlightFetchSessionIdRef.current === sessionId) return
    if (now - lastAttempt < MIN_SESSION_FETCH_INTERVAL_MS) return

    inFlightFetchSessionIdRef.current = sessionId
    lastFetchAttemptAtRef.current[sessionId] = now
    const requestedSessionId = sessionId
    let cancelled = false

    // Silent background fetch with in-flight dedupe and retry throttling.
    void (async () => {
      try {
        const backend = await fetchBackendSession(requestedSessionId)
        if (cancelled || latestSessionIdRef.current !== requestedSessionId) return
        const uiSession = toUiSession(backend)
        rememberSession(uiSession)
        writeSessionCache(requestedSessionId, uiSession)
        upsertSidebarSession(requestedSessionId, uiSession, {
          title: backend.title,
          created_at: backend.created_at,
          updated_at: backend.updated_at,
        })
      } catch (e) {
        if (cancelled || latestSessionIdRef.current !== requestedSessionId) return
        if (!hasConversationCacheRef.current) {
          const mapped = toUserFacingError(e, {
            context: "session_load",
            fallback: "We could not load this session right now. Please try again shortly.",
          })
          logHiddenError("session_page.load", e, {
            template_id: mapped.templateId,
            raw_message: mapped.rawMessage,
            session_id: requestedSessionId,
          })
          setError(mapped.message)
        }
      } finally {
        if (inFlightFetchSessionIdRef.current === requestedSessionId) {
          inFlightFetchSessionIdRef.current = null
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [sessionId, user, upsertSidebarSession, rememberSession])

  const conversationTitleFromCache = sessionId
    ? state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId)?.title ?? "Untitled session"
    : "Untitled session"

  /* sessionInList: avoid skeleton/blackout when this session is in sidebar (ChatGPT-style). */
  const sessionInList = Boolean(sessionId && state.conversations.some((c) => c.id === sessionId || c.backendSessionId === sessionId))

  const shellOnly = sessionId && sessionInList && !sessionForRender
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
    if (sessionId) {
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
    return <SessionMainSkeleton insetMode="overlay" />
  }

  if (!user && !sessionForRender) {
    if (shellOnly) return shellOnlyContent
    if (sessionId) {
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
    return <SessionMainSkeleton insetMode="overlay" />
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
    return <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{surface}</div>
  }

  if (error) {
    const surface = (
      <RouteStatusSurface
        colors={COLORS}
        title="Failed to load session"
        message="We couldn't load this session right now."
        tone="error"
        shellStyle={gateShellStyle}
      />
    )
    return <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{surface}</div>
  }

  /* When session isn't loaded yet: if we have it in the sidebar list, show shell only (no skeleton) to avoid blackout (ChatGPT-style). */
  if (!sessionForRender) {
    if (shellOnly) return shellOnlyContent
    if (sessionId) {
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
    return <SessionMainSkeleton insetMode="overlay" />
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

  return <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", padding: 0 }}>{mainContent}</div>
}

export default function SessionPageClient() {
  return <SessionRouteContent />
}
