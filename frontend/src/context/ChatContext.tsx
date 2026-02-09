"use client"

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  type ReactNode,
  type Dispatch,
} from "react"
import type {
  ChatState,
  ChatAction,
  Conversation,
  Message,
  StreamStatus,
  SidebarView,
  InputFeatures,
} from "@/types/chat"
import { generateId } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  Chat Reducer — pure function, easy to test, no side effects.
 *  All state transitions are explicit and traceable.
 * ═══════════════════════════════════════════════════════════ */

const MOCK_RECENTS: Conversation[] = [
  { id: "1", title: "How do I build a Clawbot?", createdAt: "2026-02-01T00:00:00Z", updatedAt: "2026-02-01T00:00:00Z", messages: [] },
  { id: "2", title: "I want to build iPhone 20", createdAt: "2026-02-02T00:00:00Z", updatedAt: "2026-02-02T00:00:00Z", messages: [] },
  { id: "3", title: "Explain e=mc^2, I am a begin...", createdAt: "2026-02-03T00:00:00Z", updatedAt: "2026-02-03T00:00:00Z", messages: [] },
  { id: "4", title: "How to build friends?", createdAt: "2026-02-04T00:00:00Z", updatedAt: "2026-02-04T00:00:00Z", messages: [] },
  { id: "5", title: "How does booster work by S...", createdAt: "2026-02-05T00:00:00Z", updatedAt: "2026-02-05T00:00:00Z", messages: [] },
]

const initialState: ChatState = {
  conversations: MOCK_RECENTS,
  activeView: "new",
  sidebarExpanded: true,
  guideOpen: false,
  searchOpen: false,
  inputValue: "",
  inputFeatures: { webSearch: false },
}

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "SET_ACTIVE_VIEW":
      return { ...state, activeView: action.view }

    case "TOGGLE_SIDEBAR":
      return { ...state, sidebarExpanded: !state.sidebarExpanded }

    case "SET_SIDEBAR_EXPANDED":
      return { ...state, sidebarExpanded: action.expanded }

    case "TOGGLE_GUIDE":
      return { ...state, guideOpen: !state.guideOpen }

    case "CLOSE_GUIDE":
      return { ...state, guideOpen: false }

    case "OPEN_SEARCH":
      return { ...state, searchOpen: true }

    case "CLOSE_SEARCH":
      return { ...state, searchOpen: false }

    case "ADD_CONVERSATION":
      return {
        ...state,
        conversations: [action.conversation, ...state.conversations],
        activeView: `chat-${action.conversation.id}`,
      }

    case "DELETE_CONVERSATION": {
      const filtered = state.conversations.filter((c) => c.id !== action.id)
      const wasActive = state.activeView === `chat-${action.id}`
      return {
        ...state,
        conversations: filtered,
        activeView: wasActive ? "new" : state.activeView,
      }
    }

    case "RENAME_CONVERSATION":
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.id ? { ...c, title: action.title, updatedAt: new Date().toISOString() } : c,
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
                    ? { ...m, content: action.content, streamStatus: action.streamStatus ?? m.streamStatus }
                    : m,
                ),
              }
            : c,
        ),
      }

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
  openGuide: () => void
  closeGuide: () => void
  openSearch: () => void
  closeSearch: () => void
  addConversation: (title: string) => Conversation
  deleteConversation: (id: string) => void
  renameConversation: (id: string, title: string) => void
  sendMessage: (conversationId: string, content: string, attachments?: Message["attachments"]) => void
  setInputValue: (value: string) => void
  setInputFeatures: (features: Partial<InputFeatures>) => void
}

const ChatContext = createContext<ChatContextValue | null>(null)

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(chatReducer, initialState)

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
  const openGuide = useCallback(() => dispatch({ type: "TOGGLE_GUIDE" }), [])
  const closeGuide = useCallback(() => dispatch({ type: "CLOSE_GUIDE" }), [])
  const openSearch = useCallback(() => dispatch({ type: "OPEN_SEARCH" }), [])
  const closeSearch = useCallback(() => dispatch({ type: "CLOSE_SEARCH" }), [])

  const addConversation = useCallback(
    (title: string): Conversation => {
      const conv: Conversation = {
        id: generateId(),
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

  const deleteConversation = useCallback(
    (id: string) => dispatch({ type: "DELETE_CONVERSATION", id }),
    [],
  )

  const renameConversation = useCallback(
    (id: string, title: string) => dispatch({ type: "RENAME_CONVERSATION", id, title }),
    [],
  )

  const sendMessage = useCallback(
    (conversationId: string, content: string, attachments?: Message["attachments"]) => {
      const msg: Message = {
        id: generateId(),
        role: "user",
        content,
        createdAt: new Date().toISOString(),
        attachments,
      }
      dispatch({ type: "ADD_MESSAGE", conversationId, message: msg })

      /* TODO: Wire to backend — create assistant placeholder then stream tokens via
         dispatch({ type: "UPDATE_MESSAGE", ... }) with streamStatus transitions. */
      const assistantMsg: Message = {
        id: generateId(),
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        streamStatus: "idle",
      }
      dispatch({ type: "ADD_MESSAGE", conversationId, message: assistantMsg })
    },
    [],
  )

  const setInputValue = useCallback(
    (value: string) => dispatch({ type: "SET_INPUT_VALUE", value }),
    [],
  )

  const setInputFeatures = useCallback(
    (features: Partial<InputFeatures>) => dispatch({ type: "SET_INPUT_FEATURES", features }),
    [],
  )

  return (
    <ChatContext.Provider
      value={{
        state,
        dispatch,
        setActiveView,
        toggleSidebar,
        openGuide,
        closeGuide,
        openSearch,
        closeSearch,
        addConversation,
        deleteConversation,
        renameConversation,
        sendMessage,
        setInputValue,
        setInputFeatures,
      }}
    >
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
