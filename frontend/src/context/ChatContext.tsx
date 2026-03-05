"use client"

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
} from "react"
import type {
  ChatState,
  ChatAction,
  Conversation,
  Message,
  SidebarView,
  InputFeatures,
} from "@/types/chat"
import { generateId, SIDEBAR_WIDTH_EXPANDED, SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_ICON_ONLY_THRESHOLD } from "@/lib/constants"
import {
  ApiError,
  requestAssistantReply,
  fetchUserSessions,
  fetchBackendSession,
  fetchSessionTitle,
  updateBackendSessionTitle,
  deleteBackendSession,
  getPresignedUrl,
} from "@/lib/api"
import { normalizeSessionFacingText } from "@/lib/sessionText"
import { useAuth } from "@/context/AuthContext"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"
import { trackFrontendEvent } from "@/lib/frontendAnalytics"

/* ═══════════════════════════════════════════════════════════
 *  Chat Reducer — pure function, easy to test, no side effects.
 *  All state transitions are explicit and traceable.
 * ═══════════════════════════════════════════════════════════ */

const SIDEBAR_SESSIONS_CACHE_KEY = "fpai:sidebar-sessions:v1"
const SIDEBAR_SESSIONS_CACHE_MAX = 100
const SIDEBAR_UI_CACHE_KEY = "fpai:sidebar-ui:v1"

interface SidebarUiCache {
  sidebarExpanded: boolean
  sidebarWidth: number | null
}

/** Minimal conversation for cache (no messages) */
interface CachedConversation {
  id: string
  kind?: "chat" | "block"
  backendSessionId?: string
  title: string
  createdAt: string
  updatedAt: string
}

interface SidebarSessionsCache {
  conversations: CachedConversation[]
  nextCursor: string | null
  fetchedAt: number
}

function toCachedConversation(c: Conversation): CachedConversation {
  return {
    id: c.id,
    kind: c.kind,
    backendSessionId: c.backendSessionId,
    title: c.title,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }
}

function fromCachedConversation(c: CachedConversation): Conversation {
  return {
    ...c,
    messages: [],
  }
}

function readSidebarSessionsCache(): SidebarSessionsCache | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(SIDEBAR_SESSIONS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SidebarSessionsCache
    if (!Array.isArray(parsed.conversations)) return null
    const list = parsed.conversations.slice(0, SIDEBAR_SESSIONS_CACHE_MAX).map((c) => ({
      ...c,
      id: String(c.id),
      title: String(c.title ?? ""),
      createdAt: String(c.createdAt ?? ""),
      updatedAt: String(c.updatedAt ?? ""),
    }))
    return {
      conversations: list,
      nextCursor: typeof parsed.nextCursor === "string" ? parsed.nextCursor : null,
      fetchedAt: Number(parsed.fetchedAt) || 0,
    }
  } catch {
    return null
  }
}

function writeSidebarSessionsCache(conversations: Conversation[], nextCursor: string | null): void {
  if (typeof window === "undefined") return
  try {
    const list = conversations
      .slice(0, SIDEBAR_SESSIONS_CACHE_MAX)
      .map(toCachedConversation)
    sessionStorage.setItem(
      SIDEBAR_SESSIONS_CACHE_KEY,
      JSON.stringify({
        conversations: list,
        nextCursor,
        fetchedAt: Date.now(),
      } as SidebarSessionsCache),
    )
  } catch {
    // ignore
  }
}

function readSidebarUiCache(): SidebarUiCache | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(SIDEBAR_UI_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SidebarUiCache>
    const width = Number(parsed.sidebarWidth)
    return {
      sidebarExpanded: parsed.sidebarExpanded !== false,
      sidebarWidth: Number.isFinite(width) ? width : null,
    }
  } catch {
    return null
  }
}

function writeSidebarUiCache(state: Pick<ChatState, "sidebarExpanded" | "sidebarWidth">): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(
      SIDEBAR_UI_CACHE_KEY,
      JSON.stringify({
        sidebarExpanded: state.sidebarExpanded,
        sidebarWidth: state.sidebarWidth,
      } satisfies SidebarUiCache),
    )
  } catch {
    // ignore cache write failures
  }
}

const initialState: ChatState = {
  conversations: [],
  activeView: "new",
  sidebarExpanded: true,
  sidebarWidth: null,
  guideOpen: false,
  searchOpen: false,
  inputValue: "",
  inputFeatures: { webSearch: true, lengthPreset: "medium" as const },
  isSending: false,
  sessionsNextCursor: null,
  sessionsLoading: false,
  sessionsLoadingMore: false,
  sessionsError: null,
}

function getInitialState(): ChatState {
  const cached = readSidebarSessionsCache()
  const uiCache = readSidebarUiCache()
  const base: ChatState = {
    ...initialState,
    sidebarExpanded: uiCache?.sidebarExpanded ?? initialState.sidebarExpanded,
    sidebarWidth: uiCache?.sidebarWidth ?? initialState.sidebarWidth,
  }
  if (cached?.conversations?.length) {
    return {
      ...base,
      conversations: cached.conversations.map(fromCachedConversation),
      sessionsNextCursor: cached.nextCursor,
      sessionsLoading: false,
    }
  }
  return base
}

function sanitizeTitle(value: string): string {
  const normalized = normalizeSessionFacingText(value)
  return normalized.replace(/\s+/g, " ").trim().slice(0, 200)
}

function isLikelyUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function shouldHydrateTitle(title: string | undefined, sessionId: string): boolean {
  const cleaned = sanitizeTitle(title || "")
  if (!cleaned) return true
  if (cleaned === sessionId) return true
  if (isLikelyUuid(cleaned)) return true
  return false
}

function extractTextFromMessageContent(content: unknown): string {
  if (typeof content === "string") return sanitizeTitle(content)

  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const item of content) {
      if (typeof item === "string") {
        const text = sanitizeTitle(item)
        if (text) parts.push(text)
        continue
      }
      if (!item || typeof item !== "object") continue
      const record = item as Record<string, unknown>
      const textValue = typeof record.text === "string" ? sanitizeTitle(record.text) : ""
      if (textValue) parts.push(textValue)
    }
    return sanitizeTitle(parts.join(" "))
  }

  return ""
}

function extractFirstUserMessageTitle(messages: unknown): string {
  if (!Array.isArray(messages)) return ""

  for (const msg of messages) {
    if (!msg || typeof msg !== "object") continue
    const record = msg as Record<string, unknown>
    if (record.role !== "user") continue
    const text = extractTextFromMessageContent(record.content)
    if (text) return text
  }
  return ""
}

function isBetaAccessRequiredError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  const code = (error.code || error.reasonCode || "").trim().toUpperCase()
  return code === "BETA_ACCESS_REQUIRED"
}

function getSessionsError(error: unknown, fallback: string): ReturnType<typeof toUserFacingError> {
  return toUserFacingError(error, { context: "sessions_list", fallback })
}

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "SET_ACTIVE_VIEW":
      return { ...state, activeView: action.view }

    case "TOGGLE_SIDEBAR": {
      const w = state.sidebarWidth ?? (state.sidebarExpanded ? SIDEBAR_WIDTH_EXPANDED : SIDEBAR_WIDTH_COLLAPSED)
      const expanded = w >= SIDEBAR_ICON_ONLY_THRESHOLD
      return { ...state, sidebarExpanded: !expanded, sidebarWidth: expanded ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED }
    }

    case "SET_SIDEBAR_EXPANDED":
      return { ...state, sidebarExpanded: action.expanded }

    case "SET_SIDEBAR_WIDTH": {
      const w = Math.max(SIDEBAR_WIDTH_COLLAPSED, Math.min(SIDEBAR_WIDTH_EXPANDED, action.width))
      return { ...state, sidebarWidth: w, sidebarExpanded: w >= SIDEBAR_ICON_ONLY_THRESHOLD }
    }

    case "TOGGLE_GUIDE":
      return { ...state, guideOpen: !state.guideOpen }

    case "CLOSE_GUIDE":
      return { ...state, guideOpen: false }

    case "OPEN_SEARCH":
      return { ...state, searchOpen: true }

    case "CLOSE_SEARCH":
      return { ...state, searchOpen: false }

    case "SET_CONVERSATIONS": {
      const incoming = action.conversations
      const merged = incoming.map((c) => {
        const prev = state.conversations.find((p) => p.id === c.id || p.backendSessionId === c.id)
        if (!prev) return c
        const next = { ...c }
        if (prev.cachedSession) next.cachedSession = prev.cachedSession
        /* Client rename always wins: overwrite with our title/updatedAt so cache/API never overwrite a rename */
        if (prev.title != null && prev.title !== "" && prev.updatedAt) {
          next.title = prev.title
          next.updatedAt = prev.updatedAt
        }
        return next
      })
      merged.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      return { ...state, conversations: merged }
    }

    case "APPEND_CONVERSATIONS": {
      const existingIds = new Set(state.conversations.map((c) => c.id))
      const incoming = action.conversations.filter((c) => !existingIds.has(c.id))
      return { ...state, conversations: [...state.conversations, ...incoming] }
    }

    case "SET_SESSIONS_LOADING":
      return { ...state, sessionsLoading: action.loading }

    case "SET_SESSIONS_LOADING_MORE":
      return { ...state, sessionsLoadingMore: action.loading }

    case "SET_SESSIONS_ERROR":
      return { ...state, sessionsError: action.error }

    case "SET_SESSIONS_NEXT_CURSOR":
      return { ...state, sessionsNextCursor: action.cursor }

    case "MERGE_SESSIONS_FROM_API": {
      const incoming = action.conversations
      const updated = state.conversations.map((prev) => {
        const match = incoming.find((c) => c.id === prev.id || c.backendSessionId === prev.backendSessionId || c.id === prev.backendSessionId || c.backendSessionId === prev.id)
        if (!match) return prev
        return {
          ...prev,
          title: match.title ?? prev.title,
          updatedAt: match.updatedAt ?? prev.updatedAt,
          createdAt: match.createdAt ?? prev.createdAt,
          cachedSession: prev.cachedSession ?? match.cachedSession,
        }
      })
      const added = incoming.filter((c) => !state.conversations.some((p) => p.id === c.id || p.backendSessionId === c.backendSessionId))
      const merged = [...updated, ...added]
      merged.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      return { ...state, conversations: merged, sessionsNextCursor: action.nextCursor }
    }

    case "ADD_CONVERSATION":
      return {
        ...state,
        conversations: [action.conversation, ...state.conversations],
        activeView: `chat-${action.conversation.id}`,
      }

    case "UPSERT_CONVERSATION": {
      const existing = state.conversations.find(
        (c) => c.id === action.conversation.id || c.backendSessionId === action.conversation.id,
      )
      if (existing) {
        /* Use newer of existing.updatedAt and incoming so recency bumps (e.g. on generation start) move session to top */
        const incomingDate = action.conversation.updatedAt ? new Date(action.conversation.updatedAt).getTime() : 0
        const existingDate = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0
        const useIncomingUpdatedAt = incomingDate >= existingDate
        const merged: Conversation = {
          ...action.conversation,
          title: existing.title,
          updatedAt: useIncomingUpdatedAt ? (action.conversation.updatedAt ?? existing.updatedAt) : existing.updatedAt,
          cachedSession: action.conversation.cachedSession ?? existing.cachedSession,
        }
        const filtered = state.conversations.filter(
          (c) => c.id !== action.conversation.id && c.backendSessionId !== action.conversation.id,
        )
        const nextList = [merged, ...filtered]
        nextList.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        return {
          ...state,
          conversations: nextList,
          activeView: action.makeActiveView ?? state.activeView,
        }
      }
      const filtered = state.conversations.filter((c) => c.id !== action.conversation.id)
      const nextList = [action.conversation, ...filtered]
      nextList.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      return {
        ...state,
        conversations: nextList,
        activeView: action.makeActiveView ?? state.activeView,
      }
    }

    case "DELETE_CONVERSATION": {
      const target = state.conversations.find((c) => c.id === action.id || c.backendSessionId === action.id)
      const filtered = state.conversations.filter((c) => c.id !== action.id && c.backendSessionId !== action.id)
      const wasActive =
        state.activeView === `chat-${action.id}` ||
        state.activeView === `block-${action.id}` ||
        (target?.backendSessionId && state.activeView === `block-${target.backendSessionId}`) ||
        (state.activeView.startsWith("block-demo-") && action.id === state.activeView.replace("block-demo-", ""))
      return {
        ...state,
        conversations: filtered,
        activeView: wasActive ? "new" : state.activeView,
      }
    }

    case "RENAME_CONVERSATION": {
      const updated = action.updatedAt ?? new Date().toISOString()
      const next = state.conversations.map((c) => {
        if (c.id !== action.id && c.backendSessionId !== action.id) return c
        return {
          ...c,
          title: action.title,
          updatedAt: updated,
          cachedSession: c.cachedSession
            ? { ...c.cachedSession, question: action.title }
            : c.cachedSession,
        }
      })
      next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      return { ...state, conversations: next }
    }

    case "SET_CONVERSATION_SESSION_ID":
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.id ? { ...c, backendSessionId: action.sessionId, kind: "block" } : c,
        ),
      }

    case "ADD_MESSAGE": {
      const now = new Date().toISOString()
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? { ...c, messages: [...c.messages, action.message], updatedAt: now }
            : c,
        ),
      }
    }

    case "UPDATE_MESSAGE":
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === action.messageId
                  ? {
                    ...m,
                    content: action.content,
                    streamStatus: action.streamStatus ?? m.streamStatus,
                    thinking: action.thinking ?? m.thinking,
                  }
                  : m,
              ),
            }
            : c,
        ),
      }

    case "SET_IS_SENDING":
      return { ...state, isSending: action.isSending }

    case "SET_INPUT_VALUE":
      return { ...state, inputValue: action.value }

    case "SET_INPUT_FEATURES":
      return { ...state, inputFeatures: { ...state.inputFeatures, ...action.features } }

    default:
      return state
  }
}

/* ═══════════ Context ═══════════ */

interface ChatContextValue {
  state: ChatState
  dispatch: Dispatch<ChatAction>
  /* Convenience action creators */
  setActiveView: (view: SidebarView) => void
  toggleSidebar: () => void
  setSidebarWidth: (width: number) => void
  openGuide: () => void
  closeGuide: () => void
  openSearch: () => void
  closeSearch: () => void
  addConversation: (title: string) => Conversation
  upsertConversation: (conversation: Conversation, makeActiveView?: SidebarView) => void
  deleteConversation: (id: string) => void
  /** Pending delete target when modal is open. Null when closed. */
  deleteConfirmTarget: { id: string; title: string } | null
  /** Opens the delete confirmation modal. Call this instead of deleteConversation from UI. */
  openDeleteConfirm: (id: string, title: string) => void
  closeDeleteConfirm: () => void
  renameConversation: (id: string, title: string) => void
  sendMessage: (
    conversationId: string,
    content: string,
    attachments?: Message["attachments"],
    options?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ) => Promise<{ started: boolean; sessionId?: string }>
  setInputValue: (value: string) => void
  setInputFeatures: (features: Partial<InputFeatures>) => void
  /** Fetches the next page of sessions and appends them to the sidebar recents list. */
  loadMoreSessions: () => Promise<void>
}

const ChatContext = createContext<ChatContextValue | null>(null)

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(chatReducer, initialState, (): ChatState => getInitialState())
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{ id: string; title: string } | null>(null)
  const sendingRef = useRef(false)
  const hydratedSessionTitlesRef = useRef<Map<string, string>>(new Map())
  const { user, getIdToken, refreshAccess, openLoginModal } = useAuth()

  const runWithBetaAccessRetry = useCallback(
    async <T,>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
      try {
        return await operation()
      } catch (error) {
        if (!user || !isBetaAccessRequiredError(error) || signal?.aborted) {
          throw error
        }

        try {
          await getIdToken(true)
        } catch {
          // Continue with backend access refresh even if token refresh fails.
        }
        await refreshAccess()

        if (signal?.aborted) {
          throw error
        }

        return operation()
      }
    },
    [getIdToken, refreshAccess, user],
  )

  const buildConversationsFromSessions = useCallback(
    async (
      sessions: Array<{
        id: string
        title?: string
        created_at?: string
        updated_at?: string
      }>,
      signal?: AbortSignal,
    ): Promise<Conversation[]> => {
      const needHydration = sessions.filter((s) => shouldHydrateTitle(s.title, s.id))

      if (needHydration.length > 0) {
        await Promise.all(
          needHydration.map(async (s) => {
            if (hydratedSessionTitlesRef.current.has(s.id)) return
            try {
              const full = await fetchBackendSession(s.id, signal)
              const firstUserMessage = extractFirstUserMessageTitle(full.messages)
              if (firstUserMessage) {
                hydratedSessionTitlesRef.current.set(s.id, firstUserMessage)
              }
            } catch {
              // Best-effort hydration only; keep fallback title when unavailable.
            }
          }),
        )
      }

      return sessions.map((s) => {
        const hydratedTitle = hydratedSessionTitlesRef.current.get(s.id)
        const cleanedTitle = sanitizeTitle(s.title || "")
        const title = shouldHydrateTitle(cleanedTitle, s.id)
          ? (hydratedTitle || "Untitled session")
          : cleanedTitle

        return {
          id: s.id,
          kind: "block" as const,
          backendSessionId: s.id,
          title,
          createdAt: s.created_at ?? new Date().toISOString(),
          updatedAt: s.updated_at ?? new Date().toISOString(),
          messages: [],
        }
      })
    },
    [],
  )

  /* Load sessions: hydrate from cache first (no skeleton on in-app nav), then fetch in background */
  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    const cached = readSidebarSessionsCache()
    const hasCache = cached && cached.conversations.length > 0

    if (hasCache) {
      const hydrated = cached.conversations.map(fromCachedConversation)
      dispatch({ type: "SET_CONVERSATIONS", conversations: hydrated })
      dispatch({ type: "SET_SESSIONS_NEXT_CURSOR", cursor: cached.nextCursor })
      dispatch({ type: "SET_SESSIONS_LOADING", loading: false })
      dispatch({ type: "SET_SESSIONS_ERROR", error: null })
      // Background refresh: don't set loading so sidebar keeps showing cached list
    } else {
      dispatch({ type: "SET_SESSIONS_LOADING", loading: true })
      dispatch({ type: "SET_SESSIONS_ERROR", error: null })
    }

    const hadCache = !!hasCache
    runWithBetaAccessRetry(
      () => fetchUserSessions({ limit: 20, signal: controller.signal }),
      controller.signal,
    )
      .then(async ({ sessions, nextCursor }) => {
        if (controller.signal.aborted) return

        const loaded = await buildConversationsFromSessions(sessions, controller.signal)
        if (controller.signal.aborted) return

        if (hadCache) {
          /* Merge into existing list so sidebar doesn't flash/reorder (ChatGPT-style). Cache is persisted by the effect that runs when state.conversations changes. */
          dispatch({ type: "MERGE_SESSIONS_FROM_API", conversations: loaded, nextCursor })
        } else {
          const toShow = loaded.slice(0, SIDEBAR_SESSIONS_CACHE_MAX)
          dispatch({ type: "SET_CONVERSATIONS", conversations: toShow })
          dispatch({ type: "SET_SESSIONS_NEXT_CURSOR", cursor: nextCursor })
          writeSidebarSessionsCache(toShow, nextCursor)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const mapped = getSessionsError(err, "We could not load your sessions right now. Please refresh and try again.")
        logHiddenError("sessions.load", err, {
          template_id: mapped.templateId,
          raw_message: mapped.rawMessage,
        })
        dispatch({ type: "SET_SESSIONS_ERROR", error: mapped.message })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          dispatch({ type: "SET_SESSIONS_LOADING", loading: false })
        }
      })

    return () => controller.abort()
  }, [user, buildConversationsFromSessions, runWithBetaAccessRetry])

  /* Persist sidebar list when it changes (e.g. after upsert for recency) so reload/nav shows correct order */
  useEffect(() => {
    if (state.conversations.length === 0) return
    writeSidebarSessionsCache(state.conversations, state.sessionsNextCursor)
  }, [state.conversations, state.sessionsNextCursor])

  useEffect(() => {
    writeSidebarUiCache({
      sidebarExpanded: state.sidebarExpanded,
      sidebarWidth: state.sidebarWidth,
    })
  }, [state.sidebarExpanded, state.sidebarWidth])

  const setActiveView = useCallback(
    (view: SidebarView) => {
      if (view === "guide") {
        dispatch({ type: "TOGGLE_GUIDE" })
      } else {
        dispatch({ type: "SET_ACTIVE_VIEW", view })
      }
    },
    [],
  )

  const toggleSidebar = useCallback(() => dispatch({ type: "TOGGLE_SIDEBAR" }), [])
  const setSidebarWidth = useCallback((width: number) => dispatch({ type: "SET_SIDEBAR_WIDTH", width }), [])
  const openGuide = useCallback(() => dispatch({ type: "TOGGLE_GUIDE" }), [])
  const closeGuide = useCallback(() => dispatch({ type: "CLOSE_GUIDE" }), [])
  const openSearch = useCallback(() => dispatch({ type: "OPEN_SEARCH" }), [])
  const closeSearch = useCallback(() => dispatch({ type: "CLOSE_SEARCH" }), [])

  const addConversation = useCallback(
    (title: string): Conversation => {
      const conv: Conversation = {
        id: generateId(),
        kind: "chat",
        title,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
      }
      dispatch({ type: "ADD_CONVERSATION", conversation: conv })
      return conv
    },
    [],
  )

  const upsertConversation = useCallback(
    (conversation: Conversation, makeActiveView?: SidebarView) =>
      dispatch({ type: "UPSERT_CONVERSATION", conversation, makeActiveView }),
    [],
  )

  const openDeleteConfirm = useCallback((id: string, title: string) => {
    setDeleteConfirmTarget({ id, title })
  }, [])
  const closeDeleteConfirm = useCallback(() => setDeleteConfirmTarget(null), [])

  const deleteConversation = useCallback(
    (id: string) => {
      const conversation = state.conversations.find((c) => c.id === id || c.backendSessionId === id)
      if (!conversation) return

      const backendSessionId =
        typeof conversation.backendSessionId === "string" && conversation.backendSessionId.trim()
          ? conversation.backendSessionId
          : conversation.kind === "block"
            ? conversation.id
            : ""

      // Optimistic update: Remove from UI/cache immediately.
      dispatch({ type: "DELETE_CONVERSATION", id: conversation.id })
      const nextList = state.conversations.filter((c) => c.id !== conversation.id && c.backendSessionId !== conversation.id)
      writeSidebarSessionsCache(nextList, state.sessionsNextCursor)
      trackFrontendEvent({
        name: "session.deleted",
        surface: "sidebar",
        sessionId: backendSessionId || conversation.id,
        pagePath: "/app",
        outcome: "success",
      })

      if (!backendSessionId) return

      dispatch({ type: "SET_SESSIONS_ERROR", error: null })
      void deleteBackendSession(backendSessionId)
        .catch((err: unknown) => {
          const mapped = toUserFacingError(err, {
            context: "sessions_list",
            fallback: "Could not delete this session right now. Please try again.",
          })
          logHiddenError("sessions.delete", err, {
            template_id: mapped.templateId,
            raw_message: mapped.rawMessage,
            session_id: backendSessionId,
          })
          dispatch({ type: "SET_SESSIONS_ERROR", error: mapped.message })
        })
    },
    [state.conversations, state.sessionsNextCursor],
  )

  const renameConversation = useCallback(
    (id: string, title: string) => {
      const cleanedTitle = sanitizeTitle(title)
      if (!cleanedTitle) return

      const conversation = state.conversations.find((c) => c.id === id || c.backendSessionId === id)
      if (!conversation) return

      const backendSessionId =
        typeof conversation.backendSessionId === "string" && conversation.backendSessionId.trim()
          ? conversation.backendSessionId
          : conversation.kind === "block"
            ? conversation.id
            : ""

      const originalTitle = conversation.title

      const applyRenameToState = (newTitle: string, updatedAt: string) => {
        dispatch({
          type: "RENAME_CONVERSATION",
          id: conversation.id,
          title: newTitle,
          updatedAt,
        })
        const list = state.conversations.map((c) =>
          c.id === conversation.id || c.backendSessionId === conversation.id
            ? { ...c, title: newTitle, updatedAt }
            : c,
        )
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        writeSidebarSessionsCache(list, state.sessionsNextCursor)
        trackFrontendEvent({
          name: "session.renamed",
          surface: "sidebar",
          sessionId: backendSessionId || conversation.id,
          pagePath: "/app",
          outcome: "success",
        })
      }

      if (!backendSessionId) {
        const updated = new Date().toISOString()
        applyRenameToState(cleanedTitle, updated)
        return
      }

      dispatch({ type: "SET_SESSIONS_ERROR", error: null })
      void updateBackendSessionTitle(backendSessionId, cleanedTitle)
        .then((result) => {
          const newTitle = result.title || cleanedTitle
          const updatedAt = result.updatedAt ?? new Date().toISOString()
          applyRenameToState(newTitle, updatedAt)
        })
        .catch((err: unknown) => {
          const mapped = toUserFacingError(err, {
            context: "sessions_list",
            fallback: "Could not rename this session right now. Please try again.",
          })
          logHiddenError("sessions.rename", err, {
            template_id: mapped.templateId,
            raw_message: mapped.rawMessage,
            session_id: backendSessionId,
          })
          dispatch({ type: "SET_SESSIONS_ERROR", error: mapped.message })
        })
    },
    [state.conversations, state.sessionsNextCursor],
  )

  const sendMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      attachments?: Message["attachments"],
      options?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
    ) => {
      const trimmed = content.trim()
      if (!trimmed || sendingRef.current) return { started: false }

      const existingConversation = state.conversations.find((c) => c.id === conversationId)
      const userMessage: Message = {
        id: generateId(),
        role: "user",
        content: trimmed,
        createdAt: new Date().toISOString(),
        attachments,
      }
      const assistantMessageId = generateId()
      const assistantPlaceholder: Message = {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        streamStatus: "streaming",
      }
      const sendStartedAt = Date.now()

      sendingRef.current = true
      dispatch({ type: "SET_IS_SENDING", isSending: true })
      dispatch({ type: "ADD_MESSAGE", conversationId, message: userMessage })
      dispatch({ type: "ADD_MESSAGE", conversationId, message: assistantPlaceholder })
      trackFrontendEvent({
        name: "chat.send_started",
        surface: "chat_input",
        sessionId: existingConversation?.backendSessionId,
        pagePath: "/app",
      })

      try {
        const preparedUploadIds = (options?.preparedUploadIds || [])
          .map((id) => String(id || "").trim())
          .filter(Boolean)
        const preparedBundleId =
          typeof options?.preparedBundleId === "string" && options.preparedBundleId.trim()
            ? options.preparedBundleId.trim()
            : undefined

        let filesForApi: { name: string; type: string; s3_key: string; s3_bucket: string; size_bytes: number }[] | undefined
        if (preparedUploadIds.length === 0) {
          filesForApi = await Promise.all(
            (attachments || []).map(async (a) => {
              const sourceBlob =
                a.file
                || (a.url ? await fetch(a.url).then((resp) => resp.blob()) : null)
              if (!sourceBlob) {
                throw new Error(`Missing file data for attachment: ${a.name}`)
              }
              const fileType = a.type || sourceBlob.type || "application/octet-stream"
              const sizeBytes = Number(a.size || sourceBlob.size || 0)
              if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
                throw new Error(`Missing file size for attachment: ${a.name}`)
              }

              trackFrontendEvent({
                name: "upload.presign_requested",
                surface: "chat_input",
                sessionId: existingConversation?.backendSessionId,
                pagePath: "/app",
                props: {
                  file_name: a.name,
                  size_bytes: sizeBytes,
                },
              })
              const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(a.name, fileType, sizeBytes)
              const uploadResp = await fetch(upload_url, {
                method: "PUT",
                body: sourceBlob,
                headers: { "Content-Type": fileType },
              })

              if (!uploadResp.ok) {
                trackFrontendEvent({
                  name: "upload.put_failed",
                  surface: "chat_input",
                  sessionId: existingConversation?.backendSessionId,
                  pagePath: "/app",
                  outcome: "failed",
                  props: {
                    file_name: a.name,
                    status: uploadResp.status,
                  },
                })
                throw new Error(`S3 upload failed: ${uploadResp.statusText}`)
              }
              trackFrontendEvent({
                name: "upload.put_succeeded",
                surface: "chat_input",
                sessionId: existingConversation?.backendSessionId,
                pagePath: "/app",
                outcome: "success",
                props: {
                  file_name: a.name,
                  size_bytes: sizeBytes,
                },
              })

              return { name: a.name, type: fileType, s3_key, s3_bucket, size_bytes: sizeBytes }
            }),
          )
        }

        let streamedContent = ""
        let streamedThinking = ""
        const reply = await requestAssistantReply({
          question: trimmed,
          sessionId: existingConversation?.backendSessionId,
          webSearch: state.inputFeatures.webSearch,
          explanationDepth: state.inputFeatures.lengthPreset
            ? (state.inputFeatures.lengthPreset.charAt(0).toUpperCase() + state.inputFeatures.lengthPreset.slice(1)) as "Short" | "Medium" | "Long"
            : undefined,
          files: filesForApi?.length ? filesForApi : undefined,
          preparedUploadIds: preparedUploadIds.length ? preparedUploadIds : undefined,
          preparedBundleId,
          stream: {
            onAnswerDelta: (delta) => {
              if (!delta) return
              streamedContent += delta
              dispatch({
                type: "UPDATE_MESSAGE",
                conversationId,
                messageId: assistantMessageId,
                content: streamedContent,
                thinking: streamedThinking || undefined,
                streamStatus: "streaming",
              })
            },
            onReasoningDelta: (delta) => {
              if (!delta) return
              streamedThinking += delta
              dispatch({
                type: "UPDATE_MESSAGE",
                conversationId,
                messageId: assistantMessageId,
                content: streamedContent,
                thinking: streamedThinking,
                streamStatus: "streaming",
              })
            },
          },
        })

        if (
          reply.sessionId &&
          (reply.sessionId !== existingConversation?.backendSessionId || existingConversation?.kind !== "block")
        ) {
          dispatch({
            type: "SET_CONVERSATION_SESSION_ID",
            id: conversationId,
            sessionId: reply.sessionId,
          })
        }

        dispatch({
          type: "UPDATE_MESSAGE",
          conversationId,
          messageId: assistantMessageId,
          content: reply.content,
          thinking: reply.thinking,
          streamStatus: "complete",
        })
        // Background: fetch the backend-generated title for new sessions (ChatGPT-style)
        if (reply.sessionId && !existingConversation?.backendSessionId) {
          trackFrontendEvent({
            name: "session.created",
            surface: "chat_input",
            sessionId: reply.sessionId,
            pagePath: "/app",
            outcome: "success",
          })
          void fetchSessionTitle(reply.sessionId)
            .then((generatedTitle) => {
              if (generatedTitle) {
                dispatch({
                  type: "RENAME_CONVERSATION",
                  id: conversationId,
                  title: generatedTitle,
                  updatedAt: new Date().toISOString(),
                })
              }
            })
            .catch(() => {
              // Silent — user can always manually rename
            })
        }
        trackFrontendEvent({
          name: "chat.send_succeeded",
          surface: "chat_input",
          sessionId: reply.sessionId || existingConversation?.backendSessionId,
          pagePath: "/app",
          outcome: "success",
          durationMs: Date.now() - sendStartedAt,
        })

        return { started: true, sessionId: reply.sessionId }
      } catch (error) {
        trackFrontendEvent({
          name: "chat.send_failed",
          surface: "chat_input",
          sessionId: existingConversation?.backendSessionId,
          pagePath: "/app",
          outcome: "failed",
          durationMs: Date.now() - sendStartedAt,
          props: {
            error_message: error instanceof Error ? error.message : "unknown_error",
          },
        })
        if (error instanceof ApiError && error.status === 401) {
          openLoginModal("Your session expired. Please sign in again.")
        }
        const mapped = toUserFacingError(error, {
          context: "chat_send",
          fallback: "I ran into a temporary backend issue. Please try again.",
        })
        logHiddenError("chat.send", error, {
          template_id: mapped.templateId,
          raw_message: mapped.rawMessage,
          conversation_id: conversationId,
        })
        dispatch({
          type: "UPDATE_MESSAGE",
          conversationId,
          messageId: assistantMessageId,
          content: mapped.message,
          streamStatus: "error",
        })
        return { started: true }
      } finally {
        sendingRef.current = false
        dispatch({ type: "SET_IS_SENDING", isSending: false })
      }
    },
    [state.conversations, state.inputFeatures.webSearch, state.inputFeatures.lengthPreset, openLoginModal],
  )

  const setInputValue = useCallback(
    (value: string) => dispatch({ type: "SET_INPUT_VALUE", value }),
    [],
  )

  const setInputFeatures = useCallback(
    (features: Partial<InputFeatures>) => dispatch({ type: "SET_INPUT_FEATURES", features }),
    [],
  )

  const loadMoreSessions = useCallback(async () => {
    if (state.sessionsLoading || state.sessionsLoadingMore || !state.sessionsNextCursor || !user) return

    dispatch({ type: "SET_SESSIONS_LOADING_MORE", loading: true })
    dispatch({ type: "SET_SESSIONS_ERROR", error: null })

    try {
      const { sessions, nextCursor } = await runWithBetaAccessRetry(() =>
        fetchUserSessions({
          limit: 20,
          cursor: state.sessionsNextCursor || undefined,
        }),
      )

      const loaded = await buildConversationsFromSessions(sessions)
      const merged = [...state.conversations, ...loaded]

      dispatch({ type: "APPEND_CONVERSATIONS", conversations: loaded })
      dispatch({ type: "SET_SESSIONS_NEXT_CURSOR", cursor: nextCursor })
      writeSidebarSessionsCache(merged, nextCursor)
    } catch (err: unknown) {
      const mapped = getSessionsError(err, "We could not load more sessions right now. Please try again.")
      logHiddenError("sessions.load_more", err, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
      })
      dispatch({ type: "SET_SESSIONS_ERROR", error: mapped.message })
    } finally {
      dispatch({ type: "SET_SESSIONS_LOADING_MORE", loading: false })
    }
  }, [
    state.sessionsLoading,
    state.sessionsLoadingMore,
    state.sessionsNextCursor,
    state.conversations,
    user,
    buildConversationsFromSessions,
    runWithBetaAccessRetry,
  ])

  const contextValue = useMemo(
    () => ({
      state,
      dispatch,
      setActiveView,
      toggleSidebar,
      setSidebarWidth,
      openGuide,
      closeGuide,
      openSearch,
      closeSearch,
      addConversation,
      upsertConversation,
      deleteConversation,
      deleteConfirmTarget,
      openDeleteConfirm,
      closeDeleteConfirm,
      renameConversation,
      sendMessage,
      setInputValue,
      setInputFeatures,
      loadMoreSessions,
    }),
    [
      state,
      dispatch,
      setActiveView,
      toggleSidebar,
      setSidebarWidth,
      openGuide,
      closeGuide,
      openSearch,
      closeSearch,
      addConversation,
      upsertConversation,
      deleteConversation,
      deleteConfirmTarget,
      openDeleteConfirm,
      closeDeleteConfirm,
      renameConversation,
      sendMessage,
      setInputValue,
      setInputFeatures,
      loadMoreSessions,
    ],
  )

  return (
    <ChatContext.Provider value={contextValue}>
      {children}
    </ChatContext.Provider>
  )
}

/** Type-safe hook — throws if used outside provider */
export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error("useChat must be used within <ChatProvider>")
  return ctx
}
