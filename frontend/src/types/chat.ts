/* ═══════════════════════════════════════════════════════════
 *  Chat Domain Types — single source of truth for the entire
 *  app-side chat interface.
 * ═══════════════════════════════════════════════════════════ */

/** Role of a message sender */
export type MessageRole = "user" | "assistant" | "system"

/** Status of a streaming message */
export type StreamStatus = "idle" | "streaming" | "complete" | "error"

export interface MessageAttachment {
  name: string
  url: string
  type: string
}

export interface UploadedTextAttachment {
  name: string
  type: string
  content: string
}

/** A single chat message */
export interface Message {
  id: string
  role: MessageRole
  content: string
  /** ISO timestamp */
  createdAt: string
  /** For assistant messages: streaming state */
  streamStatus?: StreamStatus
  /** Attached files (name + url) */
  attachments?: MessageAttachment[]
}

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
}

/** Top-level sidebar view identifiers */
export type SidebarView = "new" | "blocks" | "feedback" | string // string for "chat-{id}" or "block-{sessionId}"

/** Chat-level feature toggles per input */
export interface InputFeatures {
  webSearch: boolean
  lengthPreset?: "short" | "medium" | "long"
}

/* ——— Reducer action types ——— */

export type ChatAction =
  | { type: "SET_ACTIVE_VIEW"; view: SidebarView }
  | { type: "TOGGLE_SIDEBAR" }
  | { type: "SET_SIDEBAR_EXPANDED"; expanded: boolean }
  | { type: "TOGGLE_GUIDE" }
  | { type: "CLOSE_GUIDE" }
  | { type: "OPEN_SEARCH" }
  | { type: "CLOSE_SEARCH" }
  | { type: "ADD_CONVERSATION"; conversation: Conversation }
  | { type: "UPSERT_CONVERSATION"; conversation: Conversation; makeActiveView?: SidebarView }
  | { type: "DELETE_CONVERSATION"; id: string }
  | { type: "RENAME_CONVERSATION"; id: string; title: string }
  | { type: "SET_CONVERSATION_SESSION_ID"; id: string; sessionId: string }
  | { type: "ADD_MESSAGE"; conversationId: string; message: Message }
  | { type: "UPDATE_MESSAGE"; conversationId: string; messageId: string; content: string; streamStatus?: StreamStatus }
  | { type: "SET_IS_SENDING"; isSending: boolean }
  | { type: "SET_INPUT_VALUE"; value: string }
  | { type: "SET_INPUT_FEATURES"; features: Partial<InputFeatures> }

/** Global chat state */
export interface ChatState {
  conversations: Conversation[]
  activeView: SidebarView
  sidebarExpanded: boolean
  guideOpen: boolean
  searchOpen: boolean
  /** Current input value — lifted so it persists across view switches */
  inputValue: string
  inputFeatures: InputFeatures
  /** True while waiting for backend response */
  isSending: boolean
}
