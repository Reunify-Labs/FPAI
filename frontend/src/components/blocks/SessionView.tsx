"use client"

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react"
import type { Session, Block, BlockChatMessage } from "@/types/block"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { BlockMap } from "./BlockMap"
import { buildSubBlockContent } from "./GuidedSessionView"
import { COLORS, FONTS, EASE_OUT } from "@/lib/constants"
import { continueBackendSession, fetchBackendSession } from "@/lib/api"
import { toUiSession } from "@/lib/blockSession"
import { InlineRich, Markdownish } from "@/components/ui/RichText"
import { extractMediaFromText, mergeMediaItems } from "@/lib/mediaFromText"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"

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

  /* ════════════ Thread siblings (all blocks in the same thread at the same depth) ════════════
   *  Instead of viewing one block at a time in a thread, all thread siblings
   *  are rendered in a single scrollable view. */
  const threadBlocks = useMemo(() => {
    if (!activeBlock) return []
    return session.blocks.filter(
      (b) => b.threadId === activeBlock.threadId && b.depth === activeBlock.depth,
    )
  }, [activeBlock, session.blocks])

  /* ════════════ Auto-scroll on block change ════════════ */

  useEffect(() => {
    setSession(initialSession)
  }, [initialSession])

  useEffect(() => {
    setBackendId(backendSessionId)
  }, [backendSessionId])

  /* Scroll to the active block within the thread scroll container.
     We calculate the offset relative to the scrollRef container so
     ▲ Prev / ▼ Next buttons reliably scroll to the top of each block. */
  useEffect(() => {
    const container = scrollRef.current
    const el = document.getElementById(`thread-block-${session.activeBlockId}`)
    if (container && el) {
      const containerRect = container.getBoundingClientRect()
      const elRect = el.getBoundingClientRect()
      const offset = elRect.top - containerRect.top + container.scrollTop
      container.scrollTo({ top: offset - 12, behavior: "smooth" })
    } else if (container) {
      container.scrollTo({ top: 0, behavior: "smooth" })
    }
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
      /* Count existing children of this parent to determine the sub-block number.
         Naming: "sublock 1", "sublock 2", "sublock 3"… per the diagram. */
      const existingChildren = prev.blocks.filter((b) => b.parentId === parent.id)
      const childNum = existingChildren.length + 1
      const depthLabel = newDepth === 1 ? "sublock" : "sub-sublock"
      const newBlock: Block = {
        id: nextId("block"),
        title: `${depthLabel} ${childNum}`,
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
      /* Append new thread block after the last sibling in this thread.
         Naming uses dot notation from the FIRST block in the thread:
         e.g. first block is "sublock 3", thread siblings become
         "sublock 3.1", "sublock 3.2", etc. — matching the diagram. */
      const firstInThread = threadSiblings[0]
      const baseTitle = firstInThread?.title ?? current.title
      const threadIdx = threadSiblings.length // .1 = second block, .2 = third, etc.
      const newTitle = `${baseTitle}.${threadIdx}`
      const newBlock: Block = {
        id: nextId("block"),
        title: newTitle,
        depth: current.depth,
        parentId: current.parentId,
        threadId: current.threadId,
        status: "learning",
        summary: `Thread continuation .${threadIdx} — same depth, building on "${current.title}".`,
        content: `## ${newTitle}\n\nThis block continues the thread after **${current.title}**.\n\nPlaceholder content demonstrating:\n\n- Thread step ${threadIdx} at depth ${current.depth}\n- Same thread (vertical progression)\n\n### Coming next\nA natural follow-up topic building on the previous block.`,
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

        {/* Row 3: thread navigation (▲ Prev / ▼ Next — vertical arrows for threads) */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", paddingLeft: "34px" }}>
          <NavBtn label="▲ Prev" onClick={() => navigateThread("prev")} disabled={!threadNav.hasPrev} />
          <NavBtn label="▼ Next" onClick={() => navigateThread("next")} disabled={!threadNav.hasNext} />
          {threadNav.total > 1 && (
            <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginLeft: "6px" }}>
              {threadNav.idx + 1}/{threadNav.total} in thread
            </span>
          )}
        </div>
      </header>

      {/* ══════════ Content area with Parent (left) / Child (right) edge buttons ══════════ */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden", position: "relative" }}>
        {/* LEFT edge — Parent */}
        <div style={{ flexShrink: 0, width: "56px", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <EdgeNavBtn label="←" sublabel="Parent" onClick={navigateToParent} disabled={!hasParent} />
        </div>

        {/* Scrollable body — renders ALL thread siblings in a scrollable view */}
        <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
          <div style={{ maxWidth: "720px", width: "100%", margin: "0 auto", padding: "28px 40px 20px", flex: 1 }}>
          {backendError && (
            <div style={{ marginBottom: "16px", borderRadius: "10px", border: `1px solid rgba(255,77,79,0.25)`, background: "rgba(255,77,79,0.08)", padding: "10px 12px" }}>
              <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
                Backend error: {backendError}
              </p>
            </div>
          )}

          {/* ── Render each thread block sequentially (scrollable thread) ── */}
          {threadBlocks.map((block, idx) => {
            const isActive = block.id === activeBlock.id
            const blockStatus = STATUS_COLORS[block.status ?? "draft"]
            const isLast = idx === threadBlocks.length - 1
            const displayMsgs = isActive ? block.messages : block.messages.slice(-2)
            const extractedBlock = extractMediaFromText(block.content, { idPrefix: `${block.id}-content` })
            const mergedBlockMedia = mergeMediaItems(block.media ?? [], extractedBlock.media)

            return (
              <div
                key={block.id}
                id={`thread-block-${block.id}`}
                onClick={() => { if (!isActive) navigate(block.id) }}
                style={{
                  marginBottom: isLast ? 0 : "8px",
                  paddingBottom: isLast ? 0 : "24px",
                  borderBottom: isLast ? "none" : `1px dashed ${COLORS.border}`,
                  cursor: isActive ? "default" : "pointer",
                  opacity: isActive ? 1 : 0.65,
                  transition: "opacity 0.2s",
                }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.opacity = "0.85" }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.opacity = "0.65" }}
              >
                {/* ── Chat messages ON TOP (like OpenAI) ── */}
                {displayMsgs.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "20px" }}>
                    {displayMsgs.map((msg) => {
                      const isUser = msg.role === "user"
                      const extracted = msg.role === "assistant"
                        ? extractMediaFromText(msg.text, { idPrefix: msg.id })
                        : { text: msg.text, media: [] }

                      if (isUser) {
                        /* ── User message: right-aligned bubble ── */
                        return (
                          <div key={msg.id} style={{ display: "flex", justifyContent: "flex-end" }}>
                            <div style={{
                              maxWidth: "80%",
                              background: "rgba(255,255,255,0.08)",
                              borderRadius: "18px 18px 4px 18px",
                              padding: "10px 16px",
                            }}>
                              <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textPrimary, margin: 0, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                                <InlineRich text={extracted.text} variant="chat" />
                              </p>
                            </div>
                          </div>
                        )
                      }

                      /* ── Assistant message: left-aligned with avatar ── */
                      return (
                        <div key={msg.id} style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                          <div style={{ width: "28px", height: "28px", borderRadius: "50%", background: COLORS.accentDim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: "2px" }}>
                            <span style={{ fontFamily: FONTS.mono, fontSize: "9px", fontWeight: 700, color: COLORS.accent }}>AI</span>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            {extracted.text.trim().length > 0 && (
                              <Markdownish content={extracted.text} variant="chat" />
                            )}
                            {extracted.media.length > 0 && (
                              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px" }}>
                                {extracted.media.map((item) => (
                                  <MediaPlaceholder key={item.id} item={item} />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* ── Block header (below chat, like AI's structured response) ── */}
                <div style={{ marginBottom: "16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                    {threadBlocks.length > 1 && (
                      <span style={{ fontFamily: FONTS.mono, fontSize: "10px", fontWeight: 600, color: isActive ? COLORS.accent : COLORS.textTertiary, background: isActive ? COLORS.accentDim : "rgba(255,255,255,0.04)", padding: "2px 8px", borderRadius: "4px" }}>
                        {idx + 1}/{threadBlocks.length}
                      </span>
                    )}
                    <span style={{ fontFamily: FONTS.mono, fontSize: "11px", fontWeight: 600, color: COLORS.textSecondary, background: "rgba(255,255,255,0.06)", padding: "3px 10px", borderRadius: "5px" }}>
                      Depth {block.depth}
                    </span>
                    <span style={{ fontFamily: FONTS.sans, fontSize: "11px", fontWeight: 500, color: blockStatus.text, background: blockStatus.bg, padding: "3px 10px", borderRadius: "5px", textTransform: "capitalize" }}>
                      {block.status}
                    </span>
                  </div>
                  <h2 style={{ fontFamily: FONTS.sans, fontSize: isActive ? "22px" : "18px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, lineHeight: 1.35 }}>
                    {block.title}
                  </h2>
                  {block.summary && (
                    <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textMuted, margin: "8px 0 0", lineHeight: 1.55 }}>
                      {block.summary}
                    </p>
                  )}
                </div>

                {/* Block content */}
                <div style={{ marginBottom: "16px" }}>
                  {extractedBlock.text.trim().length > 0 && (
                    <Markdownish content={extractedBlock.text} variant="view" />
                  )}
                </div>

                {/* Media */}
                {mergedBlockMedia.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
                    {mergedBlockMedia.map((item) => (
                      <MediaPlaceholder key={item.id} item={item} />
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          {/* ── Action bar (below all thread blocks) ── */}
          <div style={{ display: "flex", gap: "8px", marginBottom: "24px", paddingTop: "12px", borderTop: `1px solid ${COLORS.border}` }}>
            <ActionBtn
              label="+ Sub Block"
              title="Create a deeper sub-block (depth+1)"
              active={subBlockFormOpen}
              disabled={isMutating || isSendingMessage}
              onClick={() => {
                setSubBlockFormOpen((p) => {
                  if (!p && lastUserQuestion) {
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

          <div ref={chatEndRef} />
          </div>
        </div>

        {/* RIGHT edge — Child */}
        <div style={{ flexShrink: 0, width: "56px", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <EdgeNavBtn label="→" sublabel="Child" onClick={navigateToFirstChild} disabled={!hasChild} />
        </div>
      </div>

      {/* ══════════ Bottom chat input (matches home page ChatInput exactly) ══════════ */}
      <BlockChatInputBar
        value={chatInput}
        onChange={setChatInput}
        onSend={() => { void handleSendMessage() }}
        disabled={isSendingMessage || isMutating}
        placeholder="Ask about this block…"
      />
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

/* ── Edge navigation button (Parent left / Child right) ── */
function EdgeNavBtn({ label, sublabel, onClick, disabled }: { label: string; sublabel: string; onClick: () => void; disabled: boolean }) {
  const [h, setH] = useState(false)
  return (
    <button
      onClick={onClick} disabled={disabled}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      title={sublabel}
      style={{
        display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
        background: disabled ? "transparent" : h ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.02)",
        border: `1px solid ${disabled ? "transparent" : h ? COLORS.borderLight : COLORS.border}`,
        borderRadius: "8px", padding: "10px 6px",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.2 : 1,
        transition: `all 0.15s ${EASE_OUT}`, outline: "none",
      }}
    >
      <span style={{ fontFamily: FONTS.sans, fontSize: "16px", color: h && !disabled ? COLORS.textPrimary : COLORS.textSecondary }}>{label}</span>
      <span style={{ fontFamily: FONTS.sans, fontSize: "9px", color: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.04em" }}>{sublabel}</span>
    </button>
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
 *  BlockChatInputBar — Two-row input matching home page ChatInput.
 *
 *  Row 1: text input (16px, transparent, same font)
 *  Row 2: left (attach + web-search), right (mic + send)
 *
 *  Exported so GuidedSessionView can reuse the same component.
 * ═══════════════════════════════════════════════════════════ */

const INPUT_ROW = 30 // matches ROW_HEIGHT from constants

interface BlockChatInputBarProps {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  disabled?: boolean
  placeholder?: string
}

export function BlockChatInputBar({ value, onChange, onSend, disabled, placeholder }: BlockChatInputBarProps) {
  const [focused, setFocused] = useState(false)
  const [sendHover, setSendHover] = useState(false)
  const [attachHover, setAttachHover] = useState(false)
  const [globeHover, setGlobeHover] = useState(false)
  const [micHover, setMicHover] = useState(false)
  const [webSearch, setWebSearch] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  /* Speech recognition — append transcript to current value */
  const onTranscript = useCallback(
    (text: string) => onChange(value + text),
    [value, onChange],
  )
  const mic = useSpeechRecognition(onTranscript)

  const hasInput = value.length > 0
  const lit = hasInput && sendHover

  return (
    <div style={{ flexShrink: 0, padding: "12px 40px 20px", display: "flex", justifyContent: "center" }}>
      <div
        style={{
          width: "720px",
          maxWidth: "85vw",
          background: "rgba(255,255,255,0.04)",
          border: `1px solid ${COLORS.borderMedium}`,
          borderRadius: "24px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          padding: "18px 24px",
          gap: "12px",
          transition: "border-color 0.3s, background 0.3s",
          opacity: disabled ? 0.5 : 1,
        }}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.2)"; e.currentTarget.style.background = "rgba(255,255,255,0.06)" }}
        onMouseLeave={(e) => { if (!focused) { e.currentTarget.style.borderColor = COLORS.borderMedium; e.currentTarget.style.background = "rgba(255,255,255,0.04)" } }}
      >
        {/* Hidden file input */}
        <input ref={fileRef} type="file" multiple style={{ display: "none" }} onChange={(e) => { if (e.target.files?.length) console.log("Attached:", Array.from(e.target.files).map((f) => f.name)); e.target.value = "" }} />

        {/* Row 1: text input */}
        <div style={{ position: "relative", height: `${INPUT_ROW}px`, minHeight: `${INPUT_ROW}px` }}>
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend() } }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            disabled={disabled}
            placeholder={placeholder}
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              outline: "none",
              fontFamily: FONTS.sans,
              fontSize: "16px",
              fontWeight: 400,
              color: COLORS.textPrimary,
              lineHeight: `${INPUT_ROW}px`,
              height: `${INPUT_ROW}px`,
              padding: 0,
              margin: 0,
            }}
          />
        </div>

        {/* Row 2: action buttons */}
        <div
          onMouseDown={(e) => e.preventDefault()}
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: `${INPUT_ROW}px`, flexShrink: 0 }}
        >
          {/* Left: Attach + Web search */}
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {/* Attach */}
            <button
              onClick={() => fileRef.current?.click()}
              onMouseEnter={() => setAttachHover(true)}
              onMouseLeave={() => setAttachHover(false)}
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex" }}
              aria-label="Attach file"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={attachHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            {/* Web search toggle */}
            <button
              onClick={() => setWebSearch((p) => !p)}
              onMouseEnter={() => setGlobeHover(true)}
              onMouseLeave={() => setGlobeHover(false)}
              style={{
                width: "30px", height: "30px", borderRadius: "25px",
                background: webSearch ? "rgba(255,255,255,0.7)" : "transparent",
                border: webSearch ? "1px solid #FFFFFF" : "1px solid transparent",
                padding: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                transition: "background 0.2s, border 0.2s",
              }}
              aria-label="Toggle web search"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={webSearch ? "#000" : globeHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
                <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
            </button>
          </div>

          {/* Right: Mic + Send */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {/* Mic — wired to useSpeechRecognition */}
            <button
              onClick={mic.toggle}
              onMouseEnter={() => setMicHover(true)}
              onMouseLeave={() => setMicHover(false)}
              style={{
                background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex",
                filter: mic.active ? `drop-shadow(0 0 6px ${COLORS.accent})` : "none",
                transition: "filter 0.2s",
              }}
              aria-label={mic.active ? "Stop recording" : "Start voice input"}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={mic.active ? COLORS.accent : micHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
                <rect x="9" y="1" width="6" height="12" rx="3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            </button>
            {/* Send */}
            <button
              onClick={onSend}
              onMouseEnter={() => setSendHover(true)}
              onMouseLeave={() => setSendHover(false)}
              disabled={!hasInput || disabled}
              style={{
                width: "32px", height: "32px", borderRadius: "50%",
                background: "rgba(255,255,255,0.7)",
                border: "none", outline: "none", padding: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: hasInput && !disabled ? "pointer" : "default",
                opacity: hasInput && !disabled ? 1 : 0.25,
                boxShadow: lit
                  ? "0px 0px 0px 4px rgba(255,255,255,0.5), inset 0px 0px 2px 4px #FFFFFF"
                  : hasInput
                  ? "0px 0px 0px 4px rgba(255,255,255,0.25), inset 0px 0px 2px 3px rgba(255,255,255,0.8)"
                  : "none",
                transition: "opacity 0.2s, box-shadow 0.2s",
                flexShrink: 0,
              }}
              aria-label="Send message"
            >
              <img src={lit ? "/assets/send_white.svg" : "/assets/send_black.svg"} alt="" width={12} height={16} style={{ display: "block", transition: "opacity 0.2s" }} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
