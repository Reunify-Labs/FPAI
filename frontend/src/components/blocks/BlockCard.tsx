"use client"

import React, { useState, useCallback, useRef, useEffect, useMemo } from "react"
import type { Block } from "@/types/block"
import { FONTS, EASE_OUT } from "@/lib/constants"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { BlockContentRenderer } from "./BlockContentRenderer"

/* ═══════════════════════════════════════════════════════════
 *  BlockCard — renders a single Block in the tree.
 *
 *  Visual structure (Prompt 2 — interactive):
 *  ┌──────────────────────────────────────┐
 *  │  [depth] [status]     [nav buttons]  │
 *  │  Title                               │
 *  │  Summary                             │
 *  ├──────────────────────────────────────┤
 *  │  Content (markdown-ish)              │
 *  │  Media placeholders                  │
 *  ├──────────────────────────────────────┤
 *  │  [+ Sub Block]  [+ Thread]           │  ← action bar
 *  ├──────────────────────────────────────┤
 *  │  [inline sub-block creation form]    │  ← shown on demand
 *  ├──────────────────────────────────────┤
 *  │  Chat messages list                  │
 *  │  [chat input] [send]                 │
 *  └──────────────────────────────────────┘
 *
 *  Interactions:
 *  - Click card → select as active
 *  - "Create Sub Block" → inline form → creates child at depth+1
 *  - "Add to Thread" → creates sibling in same thread
 *  - Navigation: Parent / Prev / Next in thread
 *  - Chat: Enter sends user msg + auto-generates fake assistant reply
 * ═══════════════════════════════════════════════════════════ */

export interface ThreadInfo {
  hasPrev: boolean
  hasNext: boolean
  prevId: string | null
  nextId: string | null
}

interface BlockCardProps {
  block: Block
  isActive: boolean
  breadcrumbs: string[]
  threadInfo: ThreadInfo
  onSelect: (id: string) => void
  onCreateSubBlock: (parentId: string, description: string) => void
  onAddToThread: (blockId: string) => void
  onSendMessage: (blockId: string, text: string) => void
}

export const BlockCard = React.memo(function BlockCard({
  block,
  isActive,
  breadcrumbs,
  threadInfo,
  onSelect,
  onCreateSubBlock,
  onAddToThread,
  onSendMessage,
}: BlockCardProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [hovered, setHovered] = useState(false)
  const [chatInput, setChatInput] = useState("")
  const [subBlockFormOpen, setSubBlockFormOpen] = useState(false)
  const [subBlockInput, setSubBlockInput] = useState("")
  const chatEndRef = useRef<HTMLDivElement>(null)
  const subBlockInputRef = useRef<HTMLInputElement>(null)

  /* Auto-scroll chat to bottom when messages change */
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [block.messages.length])

  /* Focus the sub-block input when the form opens */
  useEffect(() => {
    if (subBlockFormOpen) {
      subBlockInputRef.current?.focus()
    }
  }, [subBlockFormOpen])

  const handleClick = useCallback(() => {
    onSelect(block.id)
  }, [onSelect, block.id])

  /* ── Chat: send message on Enter ── */
  const handleChatKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation()
      if (e.key === "Enter" && chatInput.trim()) {
        onSendMessage(block.id, chatInput.trim())
        setChatInput("")
      }
    },
    [chatInput, onSendMessage, block.id],
  )

  const handleChatSend = useCallback(() => {
    if (chatInput.trim()) {
      onSendMessage(block.id, chatInput.trim())
      setChatInput("")
    }
  }, [chatInput, onSendMessage, block.id])

  /* ── Sub-block creation ── */
  const handleSubBlockSubmit = useCallback(() => {
    if (subBlockInput.trim()) {
      onCreateSubBlock(block.id, subBlockInput.trim())
      setSubBlockInput("")
      setSubBlockFormOpen(false)
    }
  }, [subBlockInput, onCreateSubBlock, block.id])

  const handleSubBlockKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.stopPropagation()
      if (e.key === "Enter") handleSubBlockSubmit()
      if (e.key === "Escape") {
        setSubBlockFormOpen(false)
        setSubBlockInput("")
      }
    },
    [handleSubBlockSubmit],
  )

  /* ── Thread addition ── */
  const handleAddToThread = useCallback(() => {
    onAddToThread(block.id)
  }, [onAddToThread, block.id])

  /* ── In-card navigation ── */
  const handleGoToParent = useCallback(() => {
    if (block.parentId) onSelect(block.parentId)
  }, [block.parentId, onSelect])

  const handleGoToPrev = useCallback(() => {
    if (threadInfo.prevId) onSelect(threadInfo.prevId)
  }, [threadInfo.prevId, onSelect])

  const handleGoToNext = useCallback(() => {
    if (threadInfo.nextId) onSelect(threadInfo.nextId)
  }, [threadInfo.nextId, onSelect])

  const statusColors = useMemo<Record<string, { bg: string; text: string }>>(
    () => ({
      draft: { bg: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", text: COLORS.textTertiary },
      confirmed: { bg: "rgba(76,175,80,0.12)", text: "#81C784" },
      learning: { bg: "rgba(196,117,0,0.12)", text: "#E0A030" },
      completed: { bg: "rgba(100,181,246,0.12)", text: "#90CAF9" },
    }),
    [COLORS.textTertiary, isDark],
  )
  const statusStyle = statusColors[block.status] ?? statusColors.draft

  return (
    <article
      onClick={handleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") handleClick()
      }}
      aria-pressed={isActive}
      aria-label={`Block: ${block.title}`}
      style={{
        width: "340px",
        borderRadius: "14px",
        border: `1px solid ${isActive ? COLORS.accent : hovered ? COLORS.borderMedium : COLORS.border}`,
        background: isActive
          ? "rgba(196,117,0,0.04)"
          : hovered
            ? (isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)")
            : (isDark ? "rgba(255,255,255,0.01)" : "rgba(0,0,0,0.01)"),
        boxShadow: isActive
          ? "0 0 20px rgba(196,117,0,0.08), 0 4px 12px rgba(0,0,0,0.3)"
          : hovered
            ? "0 4px 12px rgba(0,0,0,0.2)"
            : "0 2px 6px rgba(0,0,0,0.1)",
        cursor: "pointer",
        transition: `all 0.25s ${EASE_OUT}`,
        transform: hovered && !isActive ? "translateY(-2px)" : "none",
        outline: "none",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* ════════════ Header ════════════ */}
      <div style={{ padding: "14px 16px 10px", borderBottom: `1px solid ${COLORS.border}` }}>
        {/* Breadcrumbs */}
        {breadcrumbs.length > 0 && (
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "11px",
              color: COLORS.textTertiary,
              margin: "0 0 6px",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {breadcrumbs.join(" → ")}
          </p>
        )}

        {/* Badges row + in-card nav */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: "10px",
              fontWeight: 600,
              color: COLORS.textSecondary,
              background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
              padding: "2px 8px",
              borderRadius: "4px",
              letterSpacing: "0.03em",
            }}
          >
            D{block.depth}
          </span>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: "10px",
              fontWeight: 500,
              color: statusStyle.text,
              background: statusStyle.bg,
              padding: "2px 8px",
              borderRadius: "4px",
              textTransform: "capitalize",
            }}
          >
            {block.status}
          </span>

          {/* ── In-card navigation buttons (right-aligned) ── */}
          <div style={{ marginLeft: "auto", display: "flex", gap: "3px" }}>
            <MiniNavBtn label="↑" title="Go to parent" disabled={!block.parentId} onClick={handleGoToParent} />
            <MiniNavBtn label="◀" title="Previous in thread" disabled={!threadInfo.hasPrev} onClick={handleGoToPrev} />
            <MiniNavBtn label="▶" title="Next in thread" disabled={!threadInfo.hasNext} onClick={handleGoToNext} />
          </div>
        </div>

        {/* Title */}
        <h3
          style={{
            fontFamily: FONTS.sans,
            fontSize: "15px",
            fontWeight: 600,
            color: COLORS.textPrimary,
            margin: 0,
            lineHeight: 1.35,
          }}
        >
          {block.title}
        </h3>

        {/* Summary */}
        {block.summary && (
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "13px",
              color: COLORS.textMuted,
              margin: "6px 0 0",
              lineHeight: 1.5,
            }}
          >
            {block.summary}
          </p>
        )}
      </div>

      {/* ════════════ Content (interleaved text + media) ════════════ */}
      <div
        style={{
          padding: "14px 16px",
          flex: 1,
          maxHeight: "240px",
          overflowY: "auto",
        }}
      >
        <BlockContentRenderer block={block} variant="card" />
      </div>
      {/* ════════════ Action bar ════════════ */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          display: "flex",
          gap: "6px",
          padding: "8px 16px",
          borderTop: `1px solid ${COLORS.border}`,
        }}
      >
        <ActionButton
          label="+ Sub Block"
          title="Create a deeper sub-block (depth+1)"
          onClick={(e) => {
            e.stopPropagation()
            setSubBlockFormOpen((prev) => !prev)
          }}
          active={subBlockFormOpen}
        />
        {block.depth === 0 && (
          <ActionButton
            label="+ Thread"
            title="Add next step in this thread (main blocks only)"
            onClick={(e) => {
              e.stopPropagation()
              handleAddToThread()
            }}
          />
        )}
      </div>

      {/* ════════════ Sub-block creation form (inline) ════════════ */}
      {subBlockFormOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            padding: "8px 16px 10px",
            borderTop: `1px solid ${COLORS.border}`,
            background: "rgba(196,117,0,0.03)",
          }}
        >
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "11px",
              color: COLORS.accent,
              margin: "0 0 6px",
              fontWeight: 500,
            }}
          >
            What do you want to explore deeper?
          </p>
          <div style={{ display: "flex", gap: "6px" }}>
            <input
              ref={subBlockInputRef}
              type="text"
              placeholder='e.g. "Explain torque in the claw"'
              value={subBlockInput}
              onChange={(e) => setSubBlockInput(e.target.value)}
              onKeyDown={handleSubBlockKeyDown}
              style={{
                flex: 1,
                background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)",
                border: `1px solid rgba(196,117,0,0.2)`,
                borderRadius: "7px",
                padding: "7px 10px",
                color: COLORS.textPrimary,
                fontSize: "12px",
                fontFamily: FONTS.sans,
                outline: "none",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = COLORS.accent)}
              onBlur={(e) => (e.currentTarget.style.borderColor = "rgba(196,117,0,0.2)")}
            />
            <button
              onClick={handleSubBlockSubmit}
              disabled={!subBlockInput.trim()}
              style={{
                fontFamily: FONTS.sans,
                fontSize: "11px",
                fontWeight: 600,
                color: subBlockInput.trim() ? "#000" : COLORS.textTertiary,
                background: subBlockInput.trim() ? COLORS.accent : (isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"),
                border: "none",
                borderRadius: "7px",
                padding: "7px 12px",
                cursor: subBlockInput.trim() ? "pointer" : "default",
                transition: "all 0.15s",
                flexShrink: 0,
              }}
            >
              Create
            </button>
          </div>
        </div>
      )}

      {/* ════════════ Chat section ════════════ */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          borderTop: `1px solid ${COLORS.border}`,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Message history (if any) */}
        {block.messages.length > 0 && (
          <div
            style={{
              maxHeight: "140px",
              overflowY: "auto",
              padding: "8px 16px 4px",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            {block.messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  display: "flex",
                  gap: "6px",
                  alignItems: "flex-start",
                }}
              >
                {/* Role indicator */}
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: "9px",
                    fontWeight: 600,
                    color: msg.role === "user" ? COLORS.textSecondary : COLORS.accent,
                    background: msg.role === "user" ? (isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)") : COLORS.accentDim,
                    padding: "2px 5px",
                    borderRadius: "3px",
                    flexShrink: 0,
                    marginTop: "1px",
                    textTransform: "uppercase",
                  }}
                >
                  {msg.role === "user" ? "You" : "AI"}
                </span>
                <p
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    color: msg.role === "user" ? COLORS.textPrimary : COLORS.textMuted,
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  {msg.text}
                </p>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {/* Chat input */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px", padding: "8px 16px 12px" }}>
          <input
            type="text"
            placeholder="Ask about this block…"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleChatKeyDown}
            style={{
              flex: 1,
              background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)",
              border: `1px solid ${COLORS.border}`,
              borderRadius: "8px",
              padding: "8px 10px",
              color: COLORS.textPrimary,
              fontSize: "12px",
              fontFamily: FONTS.sans,
              outline: "none",
              transition: "border-color 0.15s",
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)")}
            onBlur={(e) => (e.currentTarget.style.borderColor = COLORS.border)}
          />
          {/* Send button */}
          <button
            onClick={handleChatSend}
            disabled={!chatInput.trim()}
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "7px",
              border: "none",
              background: chatInput.trim() ? COLORS.textPrimary : (isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: chatInput.trim() ? "pointer" : "default",
              transition: "all 0.15s",
              flexShrink: 0,
            }}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke={chatInput.trim() ? "#000" : COLORS.textTertiary}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
          {/* Message count */}
          {block.messages.length > 0 && (
            <span
              style={{
                fontFamily: FONTS.mono,
                fontSize: "10px",
                color: COLORS.textTertiary,
                flexShrink: 0,
              }}
            >
              {block.messages.length}
            </span>
          )}
        </div>
      </div>
    </article>
  )
})

/* ═══════════════════════════════════════════════════════════
 *  Action button — used for "+ Sub Block" and "+ Thread"
 * ═══════════════════════════════════════════════════════════ */
function ActionButton({
  label,
  title,
  onClick,
  active,
}: {
  label: string
  title: string
  onClick: (e: React.MouseEvent) => void
  active?: boolean
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [hovered, setHovered] = useState(false)

  return (
    <button
      onClick={onClick}
      title={title}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        fontFamily: FONTS.sans,
        fontSize: "11px",
        fontWeight: 500,
        color: active ? COLORS.accent : hovered ? COLORS.textPrimary : COLORS.textSecondary,
        background: active
          ? COLORS.accentDim
          : hovered
            ? (isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)")
            : (isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)"),
        border: `1px solid ${active ? "rgba(196,117,0,0.25)" : hovered ? COLORS.borderLight : COLORS.border}`,
        borderRadius: "7px",
        padding: "5px 10px",
        cursor: "pointer",
        transition: `all 0.15s ${EASE_OUT}`,
        outline: "none",
      }}
    >
      {label}
    </button>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  Mini navigation button (↑ ◀ ▶) inside card header
 * ═══════════════════════════════════════════════════════════ */
function MiniNavBtn({
  label,
  title,
  disabled,
  onClick,
}: {
  label: string
  title: string
  disabled: boolean
  onClick: () => void
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [hovered, setHovered] = useState(false)

  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      disabled={disabled}
      title={title}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: "20px",
        height: "20px",
        borderRadius: "4px",
        border: `1px solid ${disabled ? "transparent" : hovered ? COLORS.borderLight : COLORS.border}`,
        background: disabled ? "transparent" : hovered ? (isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)") : (isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)"),
        color: disabled ? COLORS.textTertiary : hovered ? COLORS.textPrimary : COLORS.textSecondary,
        fontSize: "10px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.3 : 1,
        transition: `all 0.12s ${EASE_OUT}`,
        padding: 0,
        outline: "none",
        fontFamily: FONTS.sans,
      }}
    >
      {label}
    </button>
  )
}
