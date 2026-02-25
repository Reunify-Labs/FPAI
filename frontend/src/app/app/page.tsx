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
import { ThemeProvider, useThemeColors, useIsDark, type ThemeColors } from "@/context/ThemeContext"
import { ThemeToggle } from "@/components/app/ThemeToggle"
import { fetchBackendSession, fetchUserMemory, clearUserMemory, updateUserMemory, fetchUserStatus, type UserStatus } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { DUMMY_BLOCK_SESSION } from "@/data/dummy-block-session"
import type { Session } from "@/types/block"
import { useAuth } from "@/context/AuthContext"

/* ——— Lazy-loaded modals — only pulled in when opened ——— */
const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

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

function formatMemoryValue(value: unknown): string {
  if (value === null || value === undefined) return "-"
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/* ═══════════ View components ═══════════ */

function BlocksView() {
  const COLORS = useThemeColors()
  const router = useRouter()
  const { state, setActiveView, openDeleteConfirm, renameConversation } = useChat()
  const { conversations } = state

  return (
    <div style={{ padding: "40px", maxWidth: "720px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, marginBottom: "6px", flexShrink: 0 }}>
        Blocks
      </h2>
      <p style={{ color: COLORS.iconDefault, fontSize: "14px", fontFamily: FONTS.sans, marginBottom: "16px", flexShrink: 0 }}>
        All your explorations in one place.
      </p>

      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px" }}>
        {conversations.length === 0 && (
          <p style={{ color: COLORS.textTertiary, fontSize: "14px", fontFamily: FONTS.sans, marginBottom: "8px", padding: "0 4px" }}>
            No blocks yet. Start exploring to build your knowledge tree.
          </p>
        )}
        {conversations.map((c) => {
          const isBlockSession = c.kind === "block"
          const blockSessionId = c.backendSessionId || c.id
          return (
            <BlockRow
              key={c.id}
              id={c.id}
              title={c.title}
              updatedAt={c.updatedAt}
              subtitle={
                isBlockSession
                  ? "Block session"
                  : `${c.messages.length} message${c.messages.length !== 1 ? "s" : ""}`
              }
              isBlockSession={isBlockSession}
              onSelect={() => {
                if (isBlockSession && c.id.startsWith("demo-")) {
                  setActiveView(`block-demo-${c.id}`)
                  return
                }
                if (isBlockSession) {
                  router.push(`/session?id=${encodeURIComponent(blockSessionId)}`)
                  return
                }
                setActiveView(`chat-${c.id}`)
              }}
              onRename={(title) => renameConversation(c.id, title)}
              onDelete={() => openDeleteConfirm(c.id, c.title)}
            />
          )
        })}
      </div>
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
  readOnly = false,
}: {
  id: string
  title: string
  updatedAt: string
  subtitle: string
  isBlockSession?: boolean
  onSelect: () => void
  onRename: (title: string) => void
  onDelete: () => void
  readOnly?: boolean
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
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
              border: `1px solid ${isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)"}`,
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
      {hovered && !editing && !readOnly && (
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

function ProfileView() {
  const COLORS = useThemeColors()
  return (
    <div style={{ padding: "40px", maxWidth: "760px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px", flexShrink: 0 }}>
        Profile
      </h2>
      <p style={{ margin: "0 0 24px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Customize your profile and preferences.
      </p>

      <section
        style={{
          border: `1px solid ${COLORS.border}`,
          borderRadius: "12px",
          background: COLORS.bg,
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          marginBottom: "24px",
          flexShrink: 0,
        }}
      >
        <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
          Theme
        </h3>
        <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, lineHeight: 1.5 }}>
          Choose Dark, Light, or System to match your device. Saved automatically.
        </p>
        <ThemeToggle />
      </section>
    </div>
  )
}

function FeedbackView() {
  const COLORS = useThemeColors()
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

function SettingsView() {
  const COLORS = useThemeColors()
  const [memoryLoading, setMemoryLoading] = useState(true)
  const [memoryClearing, setMemoryClearing] = useState(false)
  const [memoryError, setMemoryError] = useState<string | null>(null)
  const [memoryData, setMemoryData] = useState<Record<string, unknown>>({})
  const [memoryHasData, setMemoryHasData] = useState(false)
  const [tokenUsage, setTokenUsage] = useState<UserStatus["usage"] | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)

  const loadMemory = useCallback(async () => {
    setMemoryLoading(true)
    setMemoryError(null)
    try {
      const result = await fetchUserMemory()
      setMemoryData(result.memory)
      setMemoryHasData(result.hasMemory)
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Failed to load memory")
    } finally {
      setMemoryLoading(false)
    }
  }, [])

  const loadStatus = useCallback(async () => {
    setStatusLoading(true)
    try {
      const result = await fetchUserStatus()
      setTokenUsage(result.usage)
    } catch (err) {
      console.error("Failed to load user status:", err)
      // Intentionally swallow error so it doesn't distract the UI, we just don't show the bar
    } finally {
      setStatusLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadMemory()
    void loadStatus()
  }, [loadMemory, loadStatus])

  const handleClearMemory = useCallback(async () => {
    setMemoryClearing(true)
    setMemoryError(null)
    try {
      await clearUserMemory()
      setMemoryData({})
      setMemoryHasData(false)
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Failed to clear memory")
    } finally {
      setMemoryClearing(false)
    }
  }, [])

  const memoryEntries = Object.entries(memoryData)

  return (
    <div style={{ padding: "40px", maxWidth: "760px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px", flexShrink: 0 }}>
        Settings
      </h2>
      <p style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Manage your saved profile memory used for personalized responses and view platform limits.
      </p>

      {/* Usage Dashboard */}
      {tokenUsage !== null && (
        <section
          style={{
            border: `1px solid ${COLORS.border}`,
            borderRadius: "12px",
            background: COLORS.bg,
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            marginBottom: "24px",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
              Token Usage
            </h3>
            {statusLoading && (
              <span style={{ fontSize: "12px", color: COLORS.textTertiary, fontFamily: FONTS.sans }}>
                Refreshing…
              </span>
            )}
          </div>

          <div style={{ marginBottom: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontFamily: FONTS.sans, color: COLORS.textSecondary, marginBottom: "6px" }}>
              <span>{tokenUsage.total_tokens_used.toLocaleString()} tokens used</span>
              <span>{tokenUsage.limit.toLocaleString()} limit</span>
            </div>
            <div style={{ height: "6px", width: "100%", background: COLORS.hover, borderRadius: "3px", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  background: tokenUsage.total_tokens_used >= tokenUsage.limit ? COLORS.danger : COLORS.accent,
                  width: `${Math.min(100, (tokenUsage.total_tokens_used / (tokenUsage.limit || 1)) * 100)}%`,
                  transition: "width 0.3s ease-out"
                }}
              />
            </div>
          </div>

          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
            Resets daily at 12 AM Eastern Time (EST). Last reset: {tokenUsage.reset_date || "N/A"}
          </p>
        </section>
      )}

      <section
        style={{
          border: `1px solid ${COLORS.border}`,
          borderRadius: "12px",
          background: COLORS.hover,
          padding: "14px",
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
            Saved Memory
          </h3>
          <button
            onClick={() => void loadMemory()}
            disabled={memoryLoading}
            style={{
              border: `1px solid ${COLORS.border}`,
              borderRadius: "8px",
              background: "transparent",
              color: memoryLoading ? COLORS.textTertiary : COLORS.textSecondary,
              fontFamily: FONTS.sans,
              fontSize: "12px",
              padding: "6px 10px",
              cursor: memoryLoading ? "not-allowed" : "pointer",
              opacity: memoryLoading ? 0.7 : 1,
            }}
          >
            {memoryLoading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {memoryLoading ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
            Loading saved memory…
          </p>
        ) : memoryError ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger }}>
            {memoryError}
          </p>
        ) : !memoryHasData || memoryEntries.length === 0 ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
            No saved memory yet.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "420px" }}>
            {memoryEntries.map(([key, value]) => (
              <div
                key={key}
                style={{
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: "8px",
                  background: COLORS.bg,
                  padding: "8px 10px",
                }}
              >
                <p style={{ margin: "0 0 4px", fontFamily: FONTS.sans, fontSize: "11px", color: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {key.replace(/_/g, " ")}
                </p>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {formatMemoryValue(value)}
                </p>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-start" }}>
          <button
            onClick={() => { void handleClearMemory() }}
            disabled={memoryClearing || memoryLoading || !memoryHasData}
            style={{
              border: "none",
              borderRadius: "8px",
              background: "rgba(255,107,107,0.08)",
              color: COLORS.danger,
              fontFamily: FONTS.sans,
              fontSize: "12px",
              padding: "8px 12px",
              cursor: memoryClearing || memoryLoading || !memoryHasData ? "not-allowed" : "pointer",
              opacity: memoryClearing || memoryLoading || !memoryHasData ? 0.6 : 1,
            }}
          >
            {memoryClearing ? "Clearing…" : "Clear Memory"}
          </button>
        </div>
      </section>

      <div style={{ marginTop: "14px" }}>
        <p style={{ color: COLORS.textTertiary, fontSize: "13px", fontFamily: FONTS.sans, lineHeight: 1.6, margin: 0 }}>
          More account settings are coming soon.
        </p>
      </div>
    </div>
  )
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { user, loading, openLoginModal, isConfigured } = useAuth()
  const { state } = useChat()

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access the app.")
    }
  }, [loading, user, openLoginModal])

  /* Full-screen overlay style — prevents landing page chrome from flashing through */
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
    const isStaticView = state.activeView === "blocks" || state.activeView === "feedback" || state.activeView === "settings" || state.activeView === "profile"
    if (isStaticView) {
      return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
    }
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

      {/* Empty state when no messages yet */}
      {(!conversation || conversation.messages.length === 0) && (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ color: COLORS.textTertiary, fontSize: "14px", fontFamily: FONTS.sans }}>
            Start a conversation.
          </p>
        </div>
      )}

      {/* Input — anchored at bottom */}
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

    // Background refresh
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

  /* Merge pre-block conversation from backend mapping + latest in-flight stash. */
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

const APP_VIEWS = ["new", "blocks", "feedback", "settings", "profile", "guide", "block-session-demo"] as const

function isValidAppView(v: string): boolean {
  return (
    (["new", "blocks", "feedback", "settings", "profile", "guide", "block-session-demo"] as string[]).includes(v) ||
    v.startsWith("block-demo-") ||
    v.startsWith("chat-") ||
    v.startsWith("block-")
  )
}

function AppContent() {
  const COLORS = useThemeColors()
  const pathname = usePathname()
  const { state, renameConversation, deleteConversation, upsertConversation, setActiveView } = useChat()
  const { activeView: contextView, guideOpen, searchOpen } = state
  const searchParams = useSearchParams()
  const router = useRouter()

  /* Synchronously read ?view= so the very first render shows the correct
     view instead of briefly flashing "new" before the effect fires. */
  const urlViewParam = searchParams.get("view")
  const [pendingUrlView, setPendingUrlView] = useState<string | null>(() => {
    if (urlViewParam && isValidAppView(urlViewParam)) return urlViewParam
    return null
  })
  const effectiveView = pendingUrlView ?? contextView

  /* ── Capture ?q= from URL (e.g. landing page send) ── */
  const [initialPrompt, setInitialPrompt] = useState<string | null>(null)
  const consumedRef = useRef(false)

  /* ── Restore session from ?session=base64 (share link) ── */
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
      if (isValidAppView(v)) {
        setActiveView(v as any)
      }
    }

    setPendingUrlView(null)

    const newParams = new URLSearchParams(searchParams.toString())
    newParams.delete("q")
    newParams.delete("view")
    const qs = newParams.toString()
    router.replace(qs ? `/app?${qs}` : "/app", { scroll: false })
  }, [searchParams, router, setActiveView])

  /* Sync view from URL when on /app (handles navigation from /session) */
  useEffect(() => {
    if (pathname !== "/app") return
    const v = searchParams.get("view")
    if (!v) return
    if (isValidAppView(v)) {
      setActiveView(v)
      setPendingUrlView(null)
    }
  }, [pathname, searchParams, setActiveView])

  /* Called by GuidedSessionView once it consumes the prompt */
  const clearInitialPrompt = useCallback(() => {
    setInitialPrompt(null)
  }, [])

  /* Reset key: every time the user clicks "New Block" while already
     on the "new" view, we increment the key to force a full remount
     of GuidedSessionView, giving a clean demo slate. */
  const resetKeyRef = useRef(0)
  const prevViewRef = useRef(effectiveView)
  const [resetKey, setResetKey] = useState(0)

  /* Demo sessions created by GuidedSessionView (frontend-only flow) */
  const [demoSessions, setDemoSessions] = useState<Record<string, Session>>({})

  /* Restore session from ?session=base64 (share link) — add to demoSessions so SessionView can render */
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
    if (effectiveView === "new") {
      resetKeyRef.current += 1
      setResetKey(resetKeyRef.current)
    }
    prevViewRef.current = effectiveView
  }, [effectiveView])

  const handleSessionComplete = useCallback((session: Session) => {
    setDemoSessions((prev) => ({ ...prev, [session.id]: session }))
  }, [])

  const content = useMemo(() => {
    if (effectiveView === "new") return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} onSessionComplete={handleSessionComplete} />
    if (effectiveView === "blocks") return <BlocksView />
    if (effectiveView === "feedback") return <FeedbackView />
    if (effectiveView === "settings") return <SettingsView />
    if (effectiveView === "profile") return <ProfileView />
    if (effectiveView.startsWith("block-demo-")) {
      const demoId = effectiveView.replace("block-demo-", "")
      const demoSession = demoSessions[demoId] ?? (demoId === "demo-structure" ? DUMMY_BLOCK_SESSION : undefined)
      if (demoSession) return <SessionView initialSession={demoSession} conversationId={demoSession.id} onRenameToSidebar={renameConversation} onDeleteToSidebar={deleteConversation} />
    }
    if (effectiveView.startsWith("block-")) return <BackendBlockSessionView key={effectiveView} sessionId={effectiveView.replace("block-", "")} />
    if (effectiveView.startsWith("chat-")) return <ChatSessionView chatId={effectiveView.replace("chat-", "")} />
    return <GuidedSessionView key={resetKey} initialPrompt={initialPrompt} onPromptConsumed={clearInitialPrompt} />
  }, [effectiveView, resetKey, initialPrompt, clearInitialPrompt, handleSessionComplete, demoSessions])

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
      {/* Lazy-loaded modals — pass COLORS so they use theme (Portal ensures correct centering) */}
      <Suspense fallback={null}>
        {guideOpen && <GoldenGuideModal COLORS={COLORS} />}
        {searchOpen && <SearchModal COLORS={COLORS} />}
        <DeleteConfirmModal COLORS={COLORS} />
      </Suspense>

      <Sidebar />

      {/* Main content area — ErrorBoundary catches render failures */}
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

/* ═══════════════ Page entry ═══════════════
 *  Wraps everything in ChatProvider.
 *  This is the ONLY place the provider is mounted —
 *  all child components access state via useChat().
 */
function AppPageInner() {
  const searchParams = useSearchParams()
  const initialView = useMemo(() => {
    const v = searchParams.get("view")
    if (
      v &&
      (APP_VIEWS.includes(v as (typeof APP_VIEWS)[number]) ||
        v.startsWith("block-demo-") ||
        v.startsWith("chat-") ||
        v.startsWith("block-"))
    ) {
      return v
    }
    return undefined
  }, [])
  return (
    <ChatProvider initialView={initialView}>
      <AppContent />
    </ChatProvider>
  )
}

export default function AppPage() {
  return (
    <ThemeProvider>
      <Suspense fallback={null}>
        <AppPageInner />
      </Suspense>
    </ThemeProvider>
  )
}
