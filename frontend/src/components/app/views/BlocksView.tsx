"use client"

import { useState, useRef } from "react"
import { useRouter } from "next/navigation"
import { useChat } from "@/context/ChatContext"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import { FONTS } from "@/lib/constants"
import Link from "next/link"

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

function BlockRow({
  title,
  updatedAt,
  subtitle,
  isBlockSession,
  onSelect,
  onRename,
  onDelete,
  readOnly = false,
  index = 0,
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
  index?: number
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(title)

  const confirmRename = () => {
    if (editValue.trim()) onRename(editValue.trim())
    setEditing(false)
  }

  const timeAgo = formatTimeAgo(updatedAt)

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onSelect}
      {...(exp1.active ? { "data-exp1-card": true } : {})}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        padding: "14px 16px",
        borderRadius: exp1.active ? "16px" : "10px",
        cursor: "pointer",
        background: exp1.active
          ? (hovered ? "rgba(255,255,255,0.03)" : "transparent")
          : (hovered ? COLORS.hover : "transparent"),
        transition: exp1.active ? `all 0.5s ${exp1.ease}` : "background 0.15s",
        ...(exp1.active ? {
          backdropFilter: "blur(20px) saturate(1.4)",
          WebkitBackdropFilter: "blur(20px) saturate(1.4)",
          border: `1px solid rgba(255,255,255,0.06)`,
          animation: "exp1FadeIn 0.5s cubic-bezier(0.22,1,0.36,1) both",
          animationDelay: `${index * 0.04}s`,
        } : {}),
      }}
    >
      <div
        style={{
          width: "36px",
          height: "36px",
          borderRadius: exp1.active ? "10px" : "8px",
          background: exp1.active
            ? (isBlockSession ? "rgba(212,168,83,0.08)" : "rgba(255,255,255,0.03)")
            : (isBlockSession ? COLORS.accentDim : "rgba(255,255,255,0.04)"),
          border: `1px solid ${
            exp1.active
              ? (isBlockSession ? "rgba(212,168,83,0.15)" : "rgba(255,255,255,0.06)")
              : (isBlockSession ? "rgba(196,117,0,0.2)" : COLORS.border)
          }`,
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

export function BlocksView() {
  const COLORS = useThemeColors()
  const router = useRouter()
  const { state, setActiveView, openDeleteConfirm, renameConversation } = useChat()
  const { conversations } = state
  const listScrollRef = useRef<HTMLDivElement>(null)
  useScrollbarOnScroll(listScrollRef)

  return (
    <div style={{ padding: "40px", maxWidth: "720px", margin: "0 auto", width: "100%", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "6px", flexShrink: 0 }}>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: 0 }}>
          Blocks
        </h2>
        <Link
          href="/block-lab"
          title="Block Lab — Component showcase"
          aria-label="Block Lab — Component showcase"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 28,
            height: 28,
            borderRadius: "50%",
            color: COLORS.textTertiary,
            transition: "color 0.15s ease, background 0.15s ease",
            flexShrink: 0,
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = COLORS.accent
            e.currentTarget.style.background = COLORS.accentDim
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = COLORS.textTertiary
            e.currentTarget.style.background = "transparent"
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
        </Link>
      </div>
      <p style={{ color: COLORS.iconDefault, fontSize: "14px", fontFamily: FONTS.sans, marginBottom: "16px", flexShrink: 0 }}>
        All your explorations in one place.
      </p>

      <div ref={listScrollRef} data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "2px", paddingBottom: "24px" }}>
        {conversations.length === 0 && (
          <p style={{ color: COLORS.textTertiary, fontSize: "14px", fontFamily: FONTS.sans, marginBottom: "8px", padding: "0 4px" }}>
            No blocks yet. Start exploring to build your knowledge tree.
          </p>
        )}
        {conversations.map((c, i) => {
          const isBlockSession = c.kind === "block"
          const blockSessionId = c.backendSessionId || c.id
          return (
            <BlockRow
              key={c.id}
              id={c.id}
              index={i}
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
