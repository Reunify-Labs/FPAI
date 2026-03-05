/* ═══════════════════════════════════════════════════════════
 *  Chat Domain Types — single source of truth for the entire
 *  app-side chat interface.
 * ═══════════════════════════════════════════════════════════ */

/** Role of a message sender */
export type MessageRole = "user" | "assistant" | "system"

/** Status of a streaming message */
export type StreamStatus = "idle" | "streaming" | "complete" | "error"

/** A single chat message */
export interface Message {
  id: string
  role: MessageRole
  content: string
  /** Optional model reasoning summary */
  thinking?: string
  /** ISO timestamp */
  createdAt: string
  /** For assistant messages: streaming state */
  streamStatus?: StreamStatus
  /** Attached files */
  attachments?: {
    name: string
    type: string
    url?: string
    size?: number
    file?: File
    s3_key?: string
    s3_bucket?: string
    index_status?: string
    index_error?: string
    file_search_file_id?: string
  }[]
}

import type { Session } from "./block"

/** A conversation (block) — contains an ordered list of messages */
export interface Conversation {
  id: string
  /** Whether this conversation is a classic chat thread or a block-session tree */
  kind?: "chat" | "block"
  /** Backend session id returned by /chat */
  backendSessionId?: string
  title: string
  /** ISO timestamp of creation */
  createdAt: string
  /** ISO timestamp of last activity */
  updatedAt: string
  messages: Message[]
  /** [UI CACHE] Local snapshot of the full block tree session */
  cachedSession?: Session
}

/** Top-level sidebar view identifiers */
export type SidebarView = "new" | "blocks" | "feedback" | string // string for "chat-{id}" or "block-{sessionId}"

/** Chat-level feature toggles per input */
export interface InputFeatures {
  webSearch: boolean
  lengthPreset?: "short" | "medium" | "long"
  selectedModel?: string
  /** Content types requested via @ picker (e.g. ["quiz", "animation"]) */
  requestedContentTypes?: string[]
}

/* ——— Reducer action types ——— */

export type ChatAction =
  | { type: "SET_ACTIVE_VIEW"; view: SidebarView }
  | { type: "TOGGLE_SIDEBAR" }
  | { type: "SET_SIDEBAR_EXPANDED"; expanded: boolean }
  | { type: "SET_SIDEBAR_WIDTH"; width: number }
  | { type: "TOGGLE_GUIDE" }
  | { type: "CLOSE_GUIDE" }
  | { type: "OPEN_SEARCH" }
  | { type: "CLOSE_SEARCH" }
  | { type: "SET_CONVERSATIONS"; conversations: Conversation[] }
  | { type: "APPEND_CONVERSATIONS"; conversations: Conversation[] }
  | { type: "ADD_CONVERSATION"; conversation: Conversation }
  | { type: "UPSERT_CONVERSATION"; conversation: Conversation; makeActiveView?: SidebarView }
  | { type: "DELETE_CONVERSATION"; id: string }
  | { type: "RENAME_CONVERSATION"; id: string; title: string; updatedAt?: string }
  | { type: "SET_CONVERSATION_SESSION_ID"; id: string; sessionId: string }
  | { type: "ADD_MESSAGE"; conversationId: string; message: Message }
  | { type: "UPDATE_MESSAGE"; conversationId: string; messageId: string; content: string; thinking?: string; streamStatus?: StreamStatus }
  | { type: "SET_IS_SENDING"; isSending: boolean }
  | { type: "SET_INPUT_VALUE"; value: string }
  | { type: "SET_INPUT_FEATURES"; features: Partial<InputFeatures> }
  | { type: "SET_SESSIONS_LOADING"; loading: boolean }
  | { type: "SET_SESSIONS_LOADING_MORE"; loading: boolean }
  | { type: "SET_SESSIONS_ERROR"; error: string | null }
  | { type: "SET_SESSIONS_NEXT_CURSOR"; cursor: string | null }
  /** Merge API session list into state (update existing, add new). Used for background refresh to avoid sidebar glitch. */
  | { type: "MERGE_SESSIONS_FROM_API"; conversations: Conversation[]; nextCursor: string | null }

/** Global chat state */
export interface ChatState {
  conversations: Conversation[]
  activeView: SidebarView
  sidebarExpanded: boolean
  /** Sidebar width in px; when set, overrides expanded/collapsed. Clamped 56–260. */
  sidebarWidth: number | null
  guideOpen: boolean
  searchOpen: boolean
  /** Current input value — lifted so it persists across view switches */
  inputValue: string
  inputFeatures: InputFeatures
  /** True while waiting for backend response */
  isSending: boolean
  /** Cursor for fetching the next page of sessions. Null when all pages are loaded. */
  sessionsNextCursor: string | null
  /** True while the initial session list fetch is in flight (no cache). */
  sessionsLoading: boolean
  /** True while the next page of sessions is being fetched (infinite scroll). */
  sessionsLoadingMore: boolean
  /** Non-null if the last session fetch failed. Cleared on a successful re-fetch. */
  sessionsError: string | null
}
