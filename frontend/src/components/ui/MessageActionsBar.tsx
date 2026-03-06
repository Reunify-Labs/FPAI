"use client"

import React, { useState, useCallback } from "react"
import { useThemeColors, useExp1 } from "@/context/ThemeContext"
import { submitFeedback } from "@/lib/api"

/* ═══════════════════════════════════════════════════════════
 *  MessageActionsBar — copy, thumbs up, thumbs down.
 *  Renders below each message bubble (user or AI).
 * ═══════════════════════════════════════════════════════════ */

interface MessageActionsBarProps {
  /** Raw text to copy (preserves exact format) */
  textToCopy: string
  /** Show thumbs up/down (typically for AI responses) */
  showThumbs?: boolean
  /** Align left or right (user = right, assistant = left) */
  align?: "left" | "right"
  /** IDs for persisting feedback to backend */
  sessionId?: string
  blockId?: string
  messageId?: string
}

export function MessageActionsBar({ textToCopy, showThumbs = true, align = "left", sessionId, blockId, messageId }: MessageActionsBarProps) {
  const COLORS = useThemeColors()
  const exp1 = useExp1()
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<"up" | "down" | null>(null)
  const [showThanks, setShowThanks] = useState(false)

  const hasContent = textToCopy.trim().length > 0


  const handleCopy = useCallback(async () => {
    if (!textToCopy.trim()) return
    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* Ignore */
    }
  }, [textToCopy])

  const handleVote = useCallback((newVote: "up" | "down") => {
    const resolved = vote === newVote ? null : newVote
    setVote(resolved)
    if (resolved) {
      setShowThanks(true)
      setTimeout(() => setShowThanks(false), 2000)
      submitFeedback({
        sessionId,
        blockId,
        messageId,
        vote: resolved,
        contentSnippet: textToCopy.slice(0, 200),
      }).catch(() => {
        /* Best-effort — don't block UI */
      })
    } else {
      setShowThanks(false)
    }
  }, [vote, sessionId, blockId, messageId, textToCopy])

  if (!hasContent && !showThumbs) return null

  const iconSize = 16
  const btnStyle: React.CSSProperties = {
    background: "none",
    border: "none",
    padding: "4px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: COLORS.textTertiary,
    transition: exp1.active ? `all 0.5s ${exp1.ease}` : "color 0.15s",
    borderRadius: exp1.active ? "6px" : undefined,
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "6px",
        marginTop: "2px",
        justifyContent: align === "right" ? "flex-end" : "flex-start",
        userSelect: "none",
      }}
    >
      <button
        onClick={handleCopy}
        aria-label={copied ? "Copied!" : "Copy"}
        title={copied ? "Copied!" : "Copy"}
        data-exp1-icon-btn={exp1.active ? "" : undefined}
        style={btnStyle}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = exp1.active ? "rgba(212,168,83,0.9)" : COLORS.textPrimary
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = copied ? (exp1.active ? "rgba(212,168,83,0.9)" : COLORS.accent) : COLORS.textTertiary
        }}
      >
        {copied ? (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        )}
      </button>
      {showThumbs && (
        <>
          <button
            onClick={() => handleVote("up")}
            aria-label="Good response"
            title="Good response"
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              ...btnStyle,
              color: vote === "up" ? (exp1.active ? "rgba(212,168,83,0.9)" : COLORS.accent) : COLORS.textTertiary,
            }}
            onMouseEnter={(e) => {
              if (vote !== "up") e.currentTarget.style.color = exp1.active ? "rgba(212,168,83,0.9)" : COLORS.textPrimary
            }}
            onMouseLeave={(e) => {
              if (vote !== "up") e.currentTarget.style.color = COLORS.textTertiary
            }}
          >
            <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill={vote === "up" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
            </svg>
          </button>
          <button
            onClick={() => handleVote("down")}
            aria-label="Not helpful"
            title="Not helpful"
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              ...btnStyle,
              color: vote === "down" ? COLORS.danger : COLORS.textTertiary,
            }}
            onMouseEnter={(e) => {
              if (vote !== "down") e.currentTarget.style.color = exp1.active ? "rgba(212,168,83,0.9)" : COLORS.textPrimary
            }}
            onMouseLeave={(e) => {
              if (vote !== "down") e.currentTarget.style.color = COLORS.textTertiary
            }}
          >
            <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill={vote === "down" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17" />
            </svg>
          </button>
          {showThanks && (
            <span
              style={{
                fontSize: "12px",
                color: COLORS.textTertiary,
                fontFamily: "var(--font-source-sans), sans-serif",
                marginLeft: "2px",
                opacity: 0.9,
                transition: "opacity 0.3s ease-in",
              }}
            >
              Thanks for your feedback!
            </span>
          )}
        </>
      )}
    </div>
  )
}
