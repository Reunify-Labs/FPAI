"use client"

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import ChatInput from "@/components/app/ChatInput"
import MessageList from "@/components/app/MessageList"
import { SessionView } from "@/components/blocks/SessionView"
import { GuidedSessionView } from "@/components/blocks/GuidedSessionView"
import { CLAWDBOT_SESSION } from "@/data/clawdbot-session"
import { COLORS, FONTS } from "@/lib/constants"
import { fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import type { Session } from "@/types/block"

/* ——— Lazy-loaded modals — only pulled in when opened ——— */
const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal"))
const SearchModal = lazy(() => import("@/components/app/SearchModal"))

/* ——— Utility: relative time display ——— */
function formatTimeAgo(updatedAt: string): string {
  const diff = Date.now() - new Date(updatedAt).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

/* Demo session ID — used to route to block-session-demo view */
const DEMO_SESSION_ID = "demo-clawdbot"

/* ═══════════ View components ═══════════ */

function BlocksView() {
  const { state, setActiveView, deleteConversation, renameConversation } = useChat()
  const { conversations } = state

  return (
    <div style={{ padding: "40px", maxWidth: "720px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, marginBottom: "6px", flexShrink: 0 }}>
        Blocks
      </h2>
      <p style={{ color: COLORS.iconDefault, fontSize: "14px", fontFamily: FONTS.sans, marginBottom: "16px", flexShrink: 0 }}>
        All your explorations in one place.
      </p>

      {conversations.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ color: COLORS.textTertiary, fontSize: "15px", fontFamily: FONTS.sans }}>
            No blocks yet. Start exploring to build your knowledge tree.
          </p>
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" }}>
          {conversations.map((c) => {
            const isDemo = c.id === DEMO_SESSION_ID
            const isBlockSession = c.kind === "block"
            const blockSessionId = c.backendSessionId || c.id
            return (
              <BlockRow
                key={c.id}
                id={c.id}
                title={c.title}
                updatedAt={c.updatedAt}
                /* Demo shows block-specific meta instead of message count */
                subtitle={
                  isDemo
                    ? "5 blocks · 3 depths"
                    : isBlockSession
                    ? "Block session"
                    : `${c.messages.length} message${c.messages.length !== 1 ? "s" : ""}`
                }
                isBlockSession={isDemo || isBlockSession}
                onSelect={() => setActiveView(isDemo ? "block-session-demo" : isBlockSession ? `block-${blockSessionId}` : `chat-${c.id}`)}
                onRename={(title) => renameConversation(c.id, title)}
                onDelete={() => deleteConversation(c.id)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ——— Single block row in the Blocks list ——— */
function BlockRow({
  title,
  updatedAt,
  subtitle,
  isBlockSession,
  onSelect,
  onRename,
  onDelete,
}: {
  id: string
  title: string
  updatedAt: string
  subtitle: string
  isBlockSession?: boolean
  onSelect: () => void
  onRename: (title: string) => void
  onDelete: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(title)

  const confirmRename = () => {
    if (editValue.trim()) onRename(editValue.trim())
    setEditing(false)
  }

  /* Format relative time */
  const timeAgo = formatTimeAgo(updatedAt)

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onSelect}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        padding: "14px 16px",
        borderRadius: "10px",
        cursor: "pointer",
        background: hovered ? COLORS.hover : "transparent",
        transition: "background 0.15s",
      }}
    >
      {/* Block icon — accent tint for block sessions */}
      <div
        style={{
          width: "36px",
          height: "36px",
          borderRadius: "8px",
          background: isBlockSession ? COLORS.accentDim : "rgba(255,255,255,0.04)",
          border: `1px solid ${isBlockSession ? "rgba(196,117,0,0.2)" : COLORS.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={isBlockSession ? COLORS.accent : COLORS.textMuted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
      </div>

      {/* Title + meta */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {editing ? (
          <input
            autoFocus
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={confirmRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") confirmRename()
              if (e.key === "Escape") setEditing(false)
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              background: COLORS.hover,
              border: `1px solid rgba(255,255,255,0.15)`,
              borderRadius: "4px",
              color: COLORS.textPrimary,
              fontSize: "14px",
              fontFamily: FONTS.sans,
              padding: "2px 6px",
              outline: "none",
            }}
          />
        ) : (
          <>
            <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textPrimary, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {title}
            </p>
            <p style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, margin: "2px 0 0" }}>
              {subtitle} · {timeAgo}
            </p>
          </>
        )}
      </div>

      {/* Actions */}
      {hovered && !editing && (
        <div style={{ display: "flex", gap: "6px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => { setEditing(true); setEditValue(title) }}
            style={{ background: "none", border: "none", color: COLORS.textTertiary, cursor: "pointer", padding: "4px", display: "flex", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.textPrimary)}
            onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
            aria-label="Rename"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
          <button
            onClick={onDelete}
            style={{ background: "none", border: "none", color: COLORS.textTertiary, cursor: "pointer", padding: "4px", display: "flex", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.danger)}
            onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
            aria-label="Delete"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}

function FeedbackView() {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: "40px" }}>
      <div style={{ textAlign: "center", maxWidth: "400px" }}>
        <div
          style={{
            width: "64px",
            height: "64px",
            borderRadius: "16px",
            background: "rgba(255,255,255,0.05)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 20px",
          }}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={COLORS.iconDefault} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" />
            <path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
          </svg>
        </div>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "24px", fontWeight: 600, color: COLORS.textPrimary, marginBottom: "10px" }}>
          Feedback
        </h2>
        <p style={{ color: COLORS.textTertiary, fontSize: "15px", fontFamily: FONTS.sans, lineHeight: 1.6 }}>
          Share your thoughts and help us improve. Feedback form coming soon.
        </p>
      </div>
    </div>
  )
}

function ChatSessionView({ chatId }: { chatId: string }) {
  const { state } = useChat()
  const conversation = useMemo(
    () => state.conversations.find((c) => c.id === chatId),
    [state.conversations, chatId],
  )

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <MessageList messages={conversation?.messages ?? []} />

      {/* Empty state when no messages yet */}
      {(!conversation || conversation.messages.length === 0) && (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ color: COLORS.textTertiary, fontSize: "14px", fontFamily: FONTS.sans }}>
            Start a conversation.
          </p>
        </div>
      )}

      {/* Bottom input */}
      <div style={{ flexShrink: 0, padding: "20px 40px 24px", display: "flex", justifyContent: "center" }}>
        <ChatInput />
      </div>
    </div>
  )
}

function BackendBlockSessionView({ sessionId }: { sessionId: string }) {
  const { state } = useChat()
  const conversation = useMemo(
    () => state.conversations.find((c) => c.id === sessionId || c.backendSessionId === sessionId),
    [state.conversations, sessionId],
  )

  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    void (async () => {
      setSession(null)
      setError(null)

      try {
        const backend = await fetchBackendSession(sessionId)
        if (cancelled) return
        setSession(
          toUiSession(backend, {
            questionFallback: conversation?.title,
          }),
        )
      } catch (e) {
        if (cancelled) return
        const message = e instanceof Error ? e.message : "Unknown error"
        setError(message)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [sessionId, conversation?.title])

  if (error) {
    return (
      <div style={{ padding: "40px", maxWidth: "720px", margin: "0 auto", width: "100%" }}>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "20px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px" }}>
          Failed to load session
        </h2>
        <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.danger, lineHeight: 1.6 }}>
          {error}
        </p>
      </div>
    )
  }

  if (!session) {
    return (
      <div style={{ padding: "40px", maxWidth: "720px", margin: "0 auto", width: "100%" }}>
        <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary }}>
          Loading session...
        </p>
      </div>
    )
  }

  return <SessionView initialSession={session} backendSessionId={sessionId} />
}

/* ═══════════ Content router ═══════════ */

function AppContent() {
  const { state } = useChat()
  const { activeView, guideOpen, searchOpen } = state

  /* Reset key: every time the user clicks "New Block" while already
     on the "new" view, we increment the key to force a full remount
     of GuidedSessionView, giving a clean demo slate. */
  const resetKeyRef = useRef(0)
  const prevViewRef = useRef(activeView)
  const [resetKey, setResetKey] = useState(0)

  useEffect(() => {
    if (activeView === "new") {
      /* Increment if we're re-entering "new" or already there (re-click) */
      resetKeyRef.current += 1
      setResetKey(resetKeyRef.current)
    }
    prevViewRef.current = activeView
  }, [activeView])

  const content = useMemo(() => {
    if (activeView === "new") return <GuidedSessionView key={resetKey} />
    if (activeView === "blocks") return <BlocksView />
    if (activeView === "feedback") return <FeedbackView />
    /* Block session view — loads the Clawdbot demo session */
    if (activeView === "block-session-demo") return <SessionView initialSession={CLAWDBOT_SESSION} />
    if (activeView.startsWith("block-")) return <BackendBlockSessionView sessionId={activeView.replace("block-", "")} />
    if (activeView.startsWith("chat-")) return <ChatSessionView chatId={activeView.replace("chat-", "")} />
    return <GuidedSessionView key={resetKey} />
  }, [activeView, resetKey])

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
      {/* Global keyframes */}
      <style>{`
        @keyframes cursorBlink {
          50% { opacity: 0 }
        }
        @keyframes polygonBlink {
          0%, 100% { opacity: 1 }
          50% { opacity: 0.2 }
        }
      `}</style>

      {/* Lazy-loaded modals */}
      <Suspense fallback={null}>
        {guideOpen && <GoldenGuideModal />}
        {searchOpen && <SearchModal />}
      </Suspense>

      <Sidebar />

      {/* Main content area — ErrorBoundary catches render failures */}
      <main
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: COLORS.bg,
        }}
      >
        <ErrorBoundary>{content}</ErrorBoundary>
      </main>
    </div>
  )
}

/* ═══════════════ Page entry ═══════════════
 *  Wraps everything in ChatProvider.
 *  This is the ONLY place the provider is mounted —
 *  all child components access state via useChat().
 */
export default function AppPage() {
  return (
    <ChatProvider>
      <AppContent />
    </ChatProvider>
  )
}
