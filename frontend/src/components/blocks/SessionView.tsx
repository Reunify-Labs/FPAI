"use client"

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react"
import type { Session, Block, BlockChatMessage } from "@/types/block"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { BlockMap } from "./BlockMap"
import { buildSubBlockContent } from "./GuidedSessionView"
import { COLORS, FONTS, EASE_OUT } from "@/lib/constants"
import { continueBackendSession, fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"

/* ═══════════════════════════════════════════════════════════
 *  SessionView — Single-Block Focus Layout
 *
 *  Per the "View Model: Single-Block Focus" spec, the main view
 *  shows ONLY the active block at a time, like a normal chat session.
 *  The Block Map overlay is the only place to see all blocks at once.
 *
 *  Structure:
 *  ┌──────────────────────────────────────────────┐
 *  │  Session question   [stats]     [Map] button │
 *  │  Breadcrumb > path > clickable               │
 *  │  [← Root] [↑ Parent] [↓ Child] [◀ ▶ thread] │
 *  ├──────────────────────────────────────────────┤
 *  │                                              │
 *  │  Block header (title, depth, status)         │
 *  │  Block content (scrollable markdown)         │
 *  │  Media placeholders                          │
 *  │                                              │
 *  │  ─── Actions ───                             │
 *  │  [+ Sub Block]  [+ Thread]                   │
 *  │  [inline sub-block form]                     │
 *  │                                              │
 *  │  ─── Local Chat ───                          │
 *  │  user / assistant messages                   │
 *  │                                              │
 *  ├──────────────────────────────────────────────┤
 *  │  [chat input]                     [send]     │
 *  └──────────────────────────────────────────────┘
 * ═══════════════════════════════════════════════════════════ */

/* ── ID generators ── */
let _idCounter = 0
function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(++_idCounter).toString(36)}`
}

/* ── Status badge colors (consistent with existing design) ── */
const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  draft: { bg: "rgba(255,255,255,0.06)", text: COLORS.textTertiary },
  confirmed: { bg: "rgba(76,175,80,0.12)", text: "#81C784" },
  learning: { bg: "rgba(196,117,0,0.12)", text: "#E0A030" },
  completed: { bg: "rgba(100,181,246,0.12)", text: "#90CAF9" },
}

interface SessionViewProps {
  initialSession: Session
  backendSessionId?: string
}

function mergeMessagesFromPrevious(previous: Session, incoming: Session): Session {
  const oldMessages = new Map(previous.blocks.map((b) => [b.id, b.messages]))
  return {
    ...incoming,
    blocks: incoming.blocks.map((block) => ({
      ...block,
      messages: oldMessages.get(block.id) ?? block.messages,
    })),
  }
}

export function SessionView({ initialSession, backendSessionId }: SessionViewProps) {
  const [session, setSession] = useState<Session>(initialSession)
  const [backendId, setBackendId] = useState<string | undefined>(backendSessionId)
  const [mapOpen, setMapOpen] = useState(false)
  const [subBlockFormOpen, setSubBlockFormOpen] = useState(false)
  const [subBlockInput, setSubBlockInput] = useState("")
  const [chatInput, setChatInput] = useState("")
  const [isMutating, setIsMutating] = useState(false)
  const [isSendingMessage, setIsSendingMessage] = useState(false)
  const [backendError, setBackendError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const subBlockInputRef = useRef<HTMLInputElement>(null)

  /* ════════════ Derived data ════════════ */

  const activeBlock = useMemo(
    () => session.blocks.find((b) => b.id === session.activeBlockId),
    [session.blocks, session.activeBlockId],
  )

  /* Breadcrumb chain: [root, ..., parent, current] with IDs for click navigation */
  const breadcrumbs = useMemo(() => {
    if (!activeBlock) return []
    const chain: { id: string; title: string }[] = [{ id: activeBlock.id, title: activeBlock.title }]
    let current: Block | undefined = activeBlock
    while (current?.parentId) {
      const parent = session.blocks.find((b) => b.id === current!.parentId)
      if (parent) {
        chain.unshift({ id: parent.id, title: parent.title })
        current = parent
      } else break
    }
    return chain
  }, [activeBlock, session.blocks])

  /* Thread navigation info */
  const threadNav = useMemo(() => {
    if (!activeBlock) return { hasPrev: false, hasNext: false, idx: 0, total: 0 }
    const siblings = session.blocks.filter(
      (b) => b.threadId === activeBlock.threadId && b.depth === activeBlock.depth,
    )
    const idx = siblings.findIndex((b) => b.id === activeBlock.id)
    return {
      hasPrev: idx > 0,
      hasNext: idx < siblings.length - 1,
      prevId: idx > 0 ? siblings[idx - 1].id : null,
      nextId: idx < siblings.length - 1 ? siblings[idx + 1].id : null,
      idx,
      total: siblings.length,
    }
  }, [activeBlock, session.blocks])

  const hasParent = !!activeBlock?.parentId
  const hasChild = !!activeBlock && session.blocks.some((b) => b.parentId === activeBlock.id)
  const totalBlocks = session.blocks.length
  const maxDepth = session.blocks.reduce((max, b) => Math.max(max, b.depth), 0)
  const isBackendMode = !!backendId

  /* ════════════ Auto-scroll on block change ════════════ */

  useEffect(() => {
    setSession(initialSession)
  }, [initialSession])

  useEffect(() => {
    setBackendId(backendSessionId)
  }, [backendSessionId])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })
  }, [session.activeBlockId])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [activeBlock?.messages.length])

  useEffect(() => {
    if (subBlockFormOpen) subBlockInputRef.current?.focus()
  }, [subBlockFormOpen])

  const refreshFromBackend = useCallback(
    async (sessionId: string, preferredActiveBlockId?: string) => {
      const backendSession = await fetchBackendSession(sessionId)

      setSession((previous) => {
        const mapped = toUiSession(backendSession, { questionFallback: previous.question })
        const merged = mergeMessagesFromPrevious(previous, mapped)

        const preferred = preferredActiveBlockId && merged.blocks.some((b) => b.id === preferredActiveBlockId)
          ? preferredActiveBlockId
          : undefined
        const existing = previous.activeBlockId && merged.blocks.some((b) => b.id === previous.activeBlockId)
          ? previous.activeBlockId
          : undefined

        return {
          ...merged,
          activeBlockId: preferred || existing || merged.blocks[0]?.id || "",
        }
      })
    },
    [],
  )

  /* ════════════ Navigation ════════════ */

  const navigate = useCallback((id: string) => {
    setSession((prev) => ({ ...prev, activeBlockId: id }))
    setSubBlockFormOpen(false)
    setSubBlockInput("")
  }, [])

  const navigateToRoot = useCallback(() => {
    const root = session.blocks.find((b) => b.depth === 0)
    if (root) navigate(root.id)
  }, [session.blocks, navigate])

  const navigateToParent = useCallback(() => {
    if (activeBlock?.parentId) navigate(activeBlock.parentId)
  }, [activeBlock, navigate])

  const navigateToFirstChild = useCallback(() => {
    if (!activeBlock) return
    const child = session.blocks.find((b) => b.parentId === activeBlock.id)
    if (child) navigate(child.id)
  }, [activeBlock, session.blocks, navigate])

  const navigateThread = useCallback(
    (dir: "prev" | "next") => {
      const id = dir === "prev" ? threadNav.prevId : threadNav.nextId
      if (id) navigate(id)
    },
    [threadNav, navigate],
  )

  /* ════════════ Create Sub Block (depth+1 child) ════════════ */

  const handleCreateSubBlock = useCallback(async () => {
    if (!subBlockInput.trim() || !activeBlock || isMutating) return
    const desc = subBlockInput.trim()

    if (isBackendMode && backendId) {
      setIsMutating(true)
      setBackendError(null)
      try {
        const run = await continueBackendSession({
          sessionId: backendId,
          question: desc,
          parentBlockId: activeBlock.id,
        })

        if (run.sessionId !== backendId) {
          setBackendId(run.sessionId)
        }

        await refreshFromBackend(run.sessionId, run.blockId ?? activeBlock.id)
        setSubBlockInput("")
        setSubBlockFormOpen(false)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error"
        setBackendError(message)
      } finally {
        setIsMutating(false)
      }
      return
    }

    setSession((prev) => {
      const parent = prev.blocks.find((b) => b.id === prev.activeBlockId)
      if (!parent) return prev
      const newDepth = parent.depth + 1
      /* Create child block at depth+1, new thread, status=learning.
         Uses the richer content template for a realistic demo. */
      const newBlock: Block = {
        id: nextId("block"),
        title: `Deeper: ${desc}`,
        depth: newDepth,
        parentId: parent.id,
        threadId: `thread-${nextId("t")}`,
        status: "learning",
        summary: `Focused exploration of "${desc}" from "${parent.title}".`,
        content: buildSubBlockContent(desc, parent.title, newDepth),
        media: [],
        messages: [],
      }
      return { ...prev, blocks: [...prev.blocks, newBlock], activeBlockId: newBlock.id }
    })
    setSubBlockInput("")
    setSubBlockFormOpen(false)
  }, [subBlockInput, activeBlock, isMutating, isBackendMode, backendId, refreshFromBackend])

  /* ════════════ Add Block to Thread (same depth, same thread) ════════════ */

  const handleAddToThread = useCallback(async () => {
    if (!activeBlock || isMutating) return

    if (isBackendMode && backendId) {
      setIsMutating(true)
      setBackendError(null)
      try {
        const run = await continueBackendSession({
          sessionId: backendId,
          question: `Continue this thread after "${activeBlock.title}". Keep it at the same conceptual depth and move to the next logical step.`,
          parentBlockId: activeBlock.parentId || undefined,
        })

        if (run.sessionId !== backendId) {
          setBackendId(run.sessionId)
        }

        await refreshFromBackend(run.sessionId, run.blockId ?? activeBlock.id)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error"
        setBackendError(message)
      } finally {
        setIsMutating(false)
      }
      return
    }

    setSession((prev) => {
      const current = prev.blocks.find((b) => b.id === prev.activeBlockId)
      if (!current) return prev
      const threadSiblings = prev.blocks.filter(
        (b) => b.threadId === current.threadId && b.depth === current.depth,
      )
      /* Append new thread block after the last sibling in this thread */
      const newBlock: Block = {
        id: nextId("block"),
        title: `Next step after: ${current.title}`,
        depth: current.depth,
        parentId: current.parentId,
        threadId: current.threadId,
        status: "learning",
        summary: `Continuation (step ${threadSiblings.length + 1}) in thread.`,
        content: `## Next Step\n\nThis block continues the thread after **${current.title}**.\n\nPlaceholder content demonstrating:\n\n- Thread step ${threadSiblings.length + 1} at depth ${current.depth}\n- Same thread (vertical progression)\n\n### Coming next\nA natural follow-up topic building on the previous block.`,
        media: [],
        messages: [],
      }
      const lastIdx = prev.blocks.reduce(
        (max, b, i) => (b.threadId === current.threadId && b.depth === current.depth ? i : max),
        -1,
      )
      const newBlocks = [...prev.blocks]
      newBlocks.splice(lastIdx + 1, 0, newBlock)
      return { ...prev, blocks: newBlocks, activeBlockId: newBlock.id }
    })
  }, [activeBlock, isMutating, isBackendMode, backendId, refreshFromBackend])

  /* ════════════ Local Chat (per block) ════════════
   *
   *  Fake AI replies are context-aware for demo purposes:
   *  - If the user asks about going deeper / explaining something,
   *    the AI suggests using "Create Sub Block".
   *  - If the user asks about next steps / continuing,
   *    the AI suggests "Add Block to Thread".
   *  - Otherwise, a generic acknowledgment referencing the block title.
   *
   *  The last user question is stored so the sub-block form can
   *  be pre-filled with it (natural demo moment).
   * ════════════════════════════════════════════════════════════ */

  const [lastUserQuestion, setLastUserQuestion] = useState("")

  const handleSendMessage = useCallback(async () => {
    if (!chatInput.trim() || !activeBlock || isSendingMessage) return
    const text = chatInput.trim()
    const targetBlockId = activeBlock.id
    const placeholderId = nextId("msg")

    setChatInput("")
    setLastUserQuestion(text)
    setBackendError(null)
    setIsSendingMessage(true)

    setSession((prev) => {
      const userMsg: BlockChatMessage = {
        id: nextId("msg"),
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      }
      const placeholder: BlockChatMessage = {
        id: placeholderId,
        role: "assistant",
        text: "Thinking...",
        createdAt: new Date().toISOString(),
      }
      return {
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === targetBlockId ? { ...b, messages: [...b.messages, userMsg, placeholder] } : b,
        ),
      }
    })

    if (isBackendMode && backendId) {
      try {
        const run = await continueBackendSession({
          sessionId: backendId,
          question: text,
          parentBlockId: targetBlockId,
        })

        if (run.sessionId !== backendId) {
          setBackendId(run.sessionId)
        }

        setSession((prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === targetBlockId
              ? {
                  ...b,
                  messages: b.messages.map((m) =>
                    m.id === placeholderId
                      ? { ...m, text: run.blockContent?.trim() || "Generated a new sub-block from backend." }
                      : m,
                  ),
                }
              : b,
          ),
        }))

        await refreshFromBackend(run.sessionId, run.blockId ?? targetBlockId)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error"
        setBackendError(message)
        setSession((prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === targetBlockId
              ? {
                  ...b,
                  messages: b.messages.map((m) =>
                    m.id === placeholderId ? { ...m, text: `Backend error: ${message}` } : m,
                  ),
                }
              : b,
          ),
        }))
      } finally {
        setIsSendingMessage(false)
      }
      return
    }

    setSession((prev) => {
      const block = prev.blocks.find((b) => b.id === targetBlockId)
      const lowerText = text.toLowerCase()
      const isDeeper = /\b(deeper|explain|detail|break down|go into|more about|focus on|claw|mechanism|subsystem|component)\b/.test(lowerText)
      const isNext = /\b(next|continue|move on|what('s| is) after|proceed|step)\b/.test(lowerText)

      let replyText: string
      if (isDeeper) {
        const mention = text.replace(/^(can you |please |could you |i want to |let's |let me )/i, "").replace(/\?$/, "").trim()
        replyText = `Great question. Let's create a dedicated sub block for **"${mention}"** so we can break it down properly.\n\nClick the **"+ Sub Block"** button below — I've pre-filled the topic for you.`
      } else if (isNext) {
        replyText = `Ready to move forward! Click **"+ Thread"** to create the next logical step in this thread. It will continue where "${block?.title}" left off.`
      } else {
        replyText = `That's an interesting angle on "${block?.title ?? "this topic"}". You can keep asking questions here, or use **"+ Sub Block"** to dive deeper into any specific concept, or **"+ Thread"** to continue to the next step.`
      }

      return {
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === targetBlockId
            ? {
                ...b,
                messages: b.messages.map((m) => (m.id === placeholderId ? { ...m, text: replyText } : m)),
              }
            : b,
        ),
      }
    })

    setIsSendingMessage(false)
  }, [chatInput, activeBlock, isSendingMessage, isBackendMode, backendId, refreshFromBackend])

  const statusStyle = STATUS_COLORS[activeBlock?.status ?? "draft"]

  if (!activeBlock) return null

  /* ════════════ RENDER ════════════ */
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: COLORS.bg, overflow: "hidden" }}>
      {/* ── Block Map overlay ── */}
      {mapOpen && (
        <BlockMap
          session={session}
          onSelectBlock={(id) => { navigate(id); setMapOpen(false) }}
          onClose={() => setMapOpen(false)}
        />
      )}

      {/* ══════════ Header ══════════ */}
      <header style={{ padding: "16px 28px 12px", borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0 }}>
        {/* Row 1: question + stats + map button */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
          <div style={{ width: "24px", height: "24px", borderRadius: "6px", background: COLORS.accentDim, border: `1px solid rgba(196,117,0,0.2)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={COLORS.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <h1 style={{ fontFamily: FONTS.sans, fontSize: "18px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {session.question}
          </h1>
          <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, flexShrink: 0 }}>
            {totalBlocks} block{totalBlocks !== 1 ? "s" : ""} · D0–{maxDepth}
          </span>
          {isBackendMode && (
            <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, flexShrink: 0 }}>
              {isMutating || isSendingMessage ? "syncing..." : "backend"}
            </span>
          )}
          <MapButton onClick={() => setMapOpen(true)} />
        </div>

        {/* Row 2: clickable breadcrumbs */}
        <div style={{ paddingLeft: "34px", marginBottom: "8px" }}>
          <p style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, margin: 0 }}>
            {breadcrumbs.map((crumb, i) => (
              <span key={crumb.id}>
                {i > 0 && <span style={{ margin: "0 5px", opacity: 0.4 }}>→</span>}
                <span
                  onClick={() => navigate(crumb.id)}
                  style={{
                    color: i === breadcrumbs.length - 1 ? COLORS.textSecondary : COLORS.textTertiary,
                    cursor: i < breadcrumbs.length - 1 ? "pointer" : "default",
                    transition: "color 0.12s",
                  }}
                  onMouseEnter={(e) => { if (i < breadcrumbs.length - 1) e.currentTarget.style.color = COLORS.textPrimary }}
                  onMouseLeave={(e) => { if (i < breadcrumbs.length - 1) e.currentTarget.style.color = COLORS.textTertiary }}
                >
                  {crumb.title}
                </span>
              </span>
            ))}
          </p>
        </div>

        {/* Row 3: navigation buttons */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", paddingLeft: "34px" }}>
          <NavBtn label="← Root" onClick={navigateToRoot} disabled={activeBlock.depth === 0 && !activeBlock.parentId} />
          <NavBtn label="↑ Parent" onClick={navigateToParent} disabled={!hasParent} />
          <NavBtn label="↓ Child" onClick={navigateToFirstChild} disabled={!hasChild} />
          <div style={{ width: "1px", height: "16px", background: COLORS.border, margin: "0 4px" }} />
          <NavBtn label="◀ Prev" onClick={() => navigateThread("prev")} disabled={!threadNav.hasPrev} />
          <NavBtn label="Next ▶" onClick={() => navigateThread("next")} disabled={!threadNav.hasNext} />
          {threadNav.total > 1 && (
            <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginLeft: "6px" }}>
              {threadNav.idx + 1}/{threadNav.total} in thread
            </span>
          )}
        </div>
      </header>

      {/* ══════════ Scrollable single-block body ══════════ */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
        <div style={{ maxWidth: "720px", width: "100%", margin: "0 auto", padding: "28px 40px 20px", flex: 1 }}>
          {backendError && (
            <div style={{ marginBottom: "16px", borderRadius: "10px", border: `1px solid rgba(255,77,79,0.25)`, background: "rgba(255,77,79,0.08)", padding: "10px 12px" }}>
              <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
                Backend error: {backendError}
              </p>
            </div>
          )}

          {/* ── Block header ── */}
          <div style={{ marginBottom: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
              <span style={{ fontFamily: FONTS.mono, fontSize: "11px", fontWeight: 600, color: COLORS.textSecondary, background: "rgba(255,255,255,0.06)", padding: "3px 10px", borderRadius: "5px" }}>
                Depth {activeBlock.depth}
              </span>
              <span style={{ fontFamily: FONTS.sans, fontSize: "11px", fontWeight: 500, color: statusStyle.text, background: statusStyle.bg, padding: "3px 10px", borderRadius: "5px", textTransform: "capitalize" }}>
                {activeBlock.status}
              </span>
              {activeBlock.messages.length > 0 && (
                <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginLeft: "auto" }}>
                  {activeBlock.messages.length} message{activeBlock.messages.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <h2 style={{ fontFamily: FONTS.sans, fontSize: "22px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, lineHeight: 1.35 }}>
              {activeBlock.title}
            </h2>
            {activeBlock.summary && (
              <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textMuted, margin: "8px 0 0", lineHeight: 1.55 }}>
                {activeBlock.summary}
              </p>
            )}
          </div>

          {/* ── Block content (markdown-ish) ── */}
          <div style={{ marginBottom: "24px" }}>
            <BlockContent content={activeBlock.content} />
          </div>

          {/* ── Media placeholders ── */}
          {activeBlock.media && activeBlock.media.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "24px" }}>
              {activeBlock.media.map((item) => (
                <MediaPlaceholder key={item.id} item={item} />
              ))}
            </div>
          )}

          {/* ── Action bar ── */}
          <div style={{ display: "flex", gap: "8px", marginBottom: "24px", paddingTop: "12px", borderTop: `1px solid ${COLORS.border}` }}>
            <ActionBtn
              label="+ Sub Block"
              title="Create a deeper sub-block (depth+1)"
              active={subBlockFormOpen}
              disabled={isMutating || isSendingMessage}
              onClick={() => {
                setSubBlockFormOpen((p) => {
                  if (!p && lastUserQuestion) {
                    /* Pre-fill with the last local chat question for a smooth demo */
                    setSubBlockInput(lastUserQuestion)
                  }
                  return !p
                })
              }}
            />
            <ActionBtn
              label="+ Thread"
              title="Add next step in this thread"
              disabled={isMutating || isSendingMessage}
              onClick={() => { void handleAddToThread() }}
            />
          </div>

          {/* ── Inline sub-block creation form ── */}
          {subBlockFormOpen && (
            <div style={{ padding: "14px 16px", borderRadius: "12px", background: "rgba(196,117,0,0.04)", border: `1px solid rgba(196,117,0,0.15)`, marginBottom: "24px" }}>
              <p style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.accent, margin: "0 0 8px", fontWeight: 500 }}>
                What do you want to explore deeper?
              </p>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  ref={subBlockInputRef}
                  type="text"
                  placeholder='e.g. "Explain torque in the claw"'
                  value={subBlockInput}
                  onChange={(e) => setSubBlockInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateSubBlock()
                    if (e.key === "Escape") { setSubBlockFormOpen(false); setSubBlockInput("") }
                  }}
                  disabled={isMutating}
                  style={{ flex: 1, background: "rgba(255,255,255,0.04)", border: `1px solid rgba(196,117,0,0.2)`, borderRadius: "8px", padding: "8px 12px", color: COLORS.textPrimary, fontSize: "13px", fontFamily: FONTS.sans, outline: "none", transition: "border-color 0.15s" }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = COLORS.accent)}
                  onBlur={(e) => (e.currentTarget.style.borderColor = "rgba(196,117,0,0.2)")}
                />
                <button
                  onClick={() => { void handleCreateSubBlock() }}
                  disabled={!subBlockInput.trim() || isMutating}
                  style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 600, color: subBlockInput.trim() && !isMutating ? "#000" : COLORS.textTertiary, background: subBlockInput.trim() && !isMutating ? COLORS.accent : "rgba(255,255,255,0.04)", border: "none", borderRadius: "8px", padding: "8px 16px", cursor: subBlockInput.trim() && !isMutating ? "pointer" : "default", transition: "all 0.15s", flexShrink: 0 }}
                >
                  {isMutating ? "Creating..." : "Create"}
                </button>
              </div>
            </div>
          )}

          {/* ── Local chat messages ── */}
          {activeBlock.messages.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginBottom: "16px", paddingTop: "16px", borderTop: `1px solid ${COLORS.border}` }}>
              <p style={{ fontFamily: FONTS.sans, fontSize: "11px", fontWeight: 500, color: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
                Block Chat
              </p>
              {activeBlock.messages.map((msg) => (
                <div key={msg.id} style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  {/* Avatar matching existing chat UI */}
                  <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: msg.role === "user" ? "rgba(255,255,255,0.08)" : COLORS.accentDim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: "2px" }}>
                    <span style={{ fontFamily: FONTS.mono, fontSize: "9px", fontWeight: 700, color: msg.role === "user" ? COLORS.textSecondary : COLORS.accent }}>
                      {msg.role === "user" ? "U" : "AI"}
                    </span>
                  </div>
                  <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: msg.role === "user" ? COLORS.textPrimary : COLORS.textMuted, margin: 0, lineHeight: 1.6, flex: 1 }}>
                    {msg.text}
                  </p>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* ══════════ Bottom chat input (pinned) ══════════ */}
      <div style={{ flexShrink: 0, padding: "12px 40px 16px", borderTop: `1px solid ${COLORS.border}` }}>
        <div style={{ maxWidth: "720px", margin: "0 auto", display: "flex", gap: "8px", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Ask about this block…"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void handleSendMessage() }}
            disabled={isSendingMessage || isMutating}
            style={{ flex: 1, background: "rgba(255,255,255,0.03)", border: `1px solid ${COLORS.border}`, borderRadius: "10px", padding: "10px 14px", color: COLORS.textPrimary, fontSize: "14px", fontFamily: FONTS.sans, outline: "none", transition: "border-color 0.15s" }}
            onFocus={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)")}
            onBlur={(e) => (e.currentTarget.style.borderColor = COLORS.border)}
          />
          <button
            onClick={() => { void handleSendMessage() }}
            disabled={!chatInput.trim() || isSendingMessage || isMutating}
            style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: chatInput.trim() && !isSendingMessage && !isMutating ? COLORS.textPrimary : "rgba(255,255,255,0.04)", display: "flex", alignItems: "center", justifyContent: "center", cursor: chatInput.trim() && !isSendingMessage && !isMutating ? "pointer" : "default", transition: "all 0.15s", flexShrink: 0 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={chatInput.trim() && !isSendingMessage && !isMutating ? "#000" : COLORS.textTertiary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  Reusable sub-components
 * ═══════════════════════════════════════════════════════════ */

function NavBtn({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  const [h, setH] = useState(false)
  return (
    <button
      onClick={onClick} disabled={disabled}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{
        fontFamily: FONTS.sans, fontSize: "11px",
        color: disabled ? COLORS.textTertiary : h ? COLORS.textPrimary : COLORS.textSecondary,
        background: disabled ? "transparent" : h ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.03)",
        border: `1px solid ${disabled ? "transparent" : COLORS.border}`,
        borderRadius: "6px", padding: "4px 10px",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.35 : 1,
        transition: `all 0.15s ${EASE_OUT}`, outline: "none",
      }}
    >{label}</button>
  )
}

function ActionBtn({
  label,
  title,
  active,
  disabled,
  onClick,
}: {
  label: string
  title: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  const [h, setH] = useState(false)
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{
        fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 500,
        color: disabled ? COLORS.textTertiary : active ? COLORS.accent : h ? COLORS.textPrimary : COLORS.textSecondary,
        background: disabled ? "rgba(255,255,255,0.02)" : active ? COLORS.accentDim : h ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)",
        border: `1px solid ${disabled ? COLORS.border : active ? "rgba(196,117,0,0.25)" : h ? COLORS.borderLight : COLORS.border}`,
        borderRadius: "8px", padding: "7px 14px",
        cursor: disabled ? "default" : "pointer", transition: `all 0.15s ${EASE_OUT}`, outline: "none",
        opacity: disabled ? 0.55 : 1,
      }}
    >{label}</button>
  )
}

function MapButton({ onClick }: { onClick: () => void }) {
  const [h, setH] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      title="Open Block Map"
      style={{
        display: "flex", alignItems: "center", gap: "5px",
        fontFamily: FONTS.sans, fontSize: "11px", fontWeight: 500,
        color: h ? COLORS.textPrimary : COLORS.textSecondary,
        background: h ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.03)",
        border: `1px solid ${h ? COLORS.borderLight : COLORS.border}`,
        borderRadius: "7px", padding: "5px 10px",
        cursor: "pointer", transition: `all 0.15s ${EASE_OUT}`, outline: "none", flexShrink: 0,
      }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
      </svg>
      Map
    </button>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  BlockContent — renders block markdown-ish content.
 *  Handles: ## / ### headings, bullet lists, tables, paragraphs,
 *  **bold**, `code`. Consistent with the existing chat typography.
 * ═══════════════════════════════════════════════════════════ */

function BlockContent({ content }: { content: string }) {
  const lines = content.split("\n")
  const elements: React.ReactNode[] = []
  let tableRows: string[][] = []
  let inTable = false

  const flushTable = () => {
    if (tableRows.length < 2) return
    const headers = tableRows[0]
    const body = tableRows.slice(2)
    elements.push(
      <div key={`tbl-${elements.length}`} style={{ overflowX: "auto", margin: "10px 0" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FONTS.sans, fontSize: "13px" }}>
          <thead>
            <tr>{headers.map((h, i) => <th key={i} style={{ textAlign: "left", padding: "6px 10px", borderBottom: `1px solid ${COLORS.borderLight}`, color: COLORS.textSecondary, fontWeight: 600 }}>{h.trim()}</th>)}</tr>
          </thead>
          <tbody>
            {body.map((row, ri) => <tr key={ri}>{row.map((c, ci) => <td key={ci} style={{ padding: "5px 10px", borderBottom: `1px solid ${COLORS.border}`, color: COLORS.textMuted }}>{c.trim()}</td>)}</tr>)}
          </tbody>
        </table>
      </div>,
    )
    tableRows = []; inTable = false
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes("|") && line.trim().startsWith("|")) {
      tableRows.push(line.split("|").filter((c) => c.trim() !== ""))
      if (!inTable) inTable = true
      continue
    } else if (inTable) flushTable()
    if (line.trim() === "") continue
    if (line.startsWith("## ")) {
      elements.push(<h3 key={i} style={{ fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary, margin: "18px 0 6px" }}>{line.replace("## ", "")}</h3>)
      continue
    }
    if (line.startsWith("### ")) {
      elements.push(<h4 key={i} style={{ fontFamily: FONTS.sans, fontSize: "14px", fontWeight: 600, color: COLORS.textSecondary, margin: "14px 0 4px" }}>{line.replace("### ", "")}</h4>)
      continue
    }
    if (line.trimStart().startsWith("- ")) {
      elements.push(
        <div key={i} style={{ display: "flex", gap: "8px", margin: "3px 0", paddingLeft: "4px" }}>
          <span style={{ color: COLORS.textTertiary, fontSize: "13px", lineHeight: "22px", flexShrink: 0 }}>•</span>
          <span style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textMuted, lineHeight: "22px" }}><InlineMd text={line.trimStart().replace(/^- /, "")} /></span>
        </div>,
      )
      continue
    }
    elements.push(<p key={i} style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textMuted, margin: "5px 0", lineHeight: 1.7 }}><InlineMd text={line} /></p>)
  }
  if (inTable) flushTable()
  return <>{elements}</>
}

function InlineMd({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i} style={{ fontWeight: 600, color: COLORS.textSecondary }}>{p.slice(2, -2)}</strong>
    if (p.startsWith("`") && p.endsWith("`")) return <code key={i} style={{ fontFamily: "monospace", fontSize: "12px", background: "rgba(255,255,255,0.06)", padding: "1px 5px", borderRadius: "3px", color: COLORS.textSecondary }}>{p.slice(1, -1)}</code>
    return <span key={i}>{p}</span>
  })}</>
}
