"use client"

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react"
import { useReactToPrint } from "react-to-print"
import type { Session, Block } from "@/types/block"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { BlockMap } from "./BlockMap"
import { buildSubBlockContent } from "./GuidedSessionView"
import { FONTS, EASE_OUT } from "@/lib/constants"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { useChat } from "@/context/ChatContext"
import { continueBackendSession, createSessionShareLink, fetchBackendSession, getPresignedUrl, requestSessionComponentAnalysis, startBackendSession } from "@/lib/api"
import { toUiBlockNode, toUiSession } from "@/lib/blockSession"
import { getSiblings, getChildren, buildBreadcrumbPath } from "@/lib/blockNavigation"
import { Markdownish } from "@/components/ui/RichText"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { MessageActionsBar } from "@/components/ui/MessageActionsBar"
import { FILE_INPUT_ACCEPT } from "@/lib/fileUtils"
import type { AttachedFile } from "@/types/file"
import { BlockContentRenderer } from "./BlockContentRenderer"
import { TextbookRenderer, parseTextbookContent, buildTocEntries, SessionFloatingTOC, resolveEntryElement } from "./TextbookRenderer"
import { ComponentAnalysisPanel } from "./ComponentAnalysisPanel"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { useTypewriter } from "@/hooks/useTypewriter"
import { useAutoResize } from "@/hooks/useAutoResize"
import { usePreparedAttachments } from "@/hooks/usePreparedAttachments"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import { useStreamingDisplay } from "@/hooks/useStreamingDisplay"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"
import { trackFrontendEvent } from "@/lib/frontendAnalytics"
import { AgentThinkingStatus, useAgentThinkingPhase } from "@/components/app/AgentThinkingStatus"
import { PendingGraphConversionProvider, type PendingGraphConversion } from "./BlockActionPendingContext"
import {
  MODEL_OPTIONS,
  MODEL_ID_TO_API,
  DEFAULT_MODEL_ID,
  DEFAULT_MODEL_LABEL,
  type ModelOptionId,
} from "@/lib/models"
import { EditIcon, TrashIcon } from "@/components/app/Icons"
import ContentTypePicker, { InlineContentChips, type ContentTypePickerKeyHandler } from "@/components/ui/ContentTypePicker"
import { readStoredContentTypes, writeStoredContentTypes } from "@/lib/contentTypes"
import type { BlockActionRequest } from "@/types/block-actions"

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

function normalizeUserText(value: string | undefined): string {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase()
}

/** Format originQuestion for display: strip [Focus: "..."] and show as input: "highlighted" */
function formatOriginQuestionForDisplay(originQuestion: string): string {
  const focusMatch = originQuestion.match(/^(.*?)\s*\[Focus:\s*"([^"]*)"\]\s*$/i)
  if (focusMatch) {
    const prefix = focusMatch[1].trim()
    const quoted = focusMatch[2]
    return prefix ? `${prefix}: "${quoted}"` : `"${quoted}"`
  }
  return originQuestion
}

/** When highlightContext is shown separately above, extract just the user input for the bubble */
function getUserInputOnly(originQuestion: string, highlightContext: string | undefined): string {
  if (!highlightContext || !originQuestion) return formatOriginQuestionForDisplay(originQuestion)
  const suffix = `: "${highlightContext}"`
  if (originQuestion.endsWith(suffix)) {
    return originQuestion.slice(0, -suffix.length).trim()
  }
  if (originQuestion === `"${highlightContext}"`) return ""
  return formatOriginQuestionForDisplay(originQuestion)
}

interface SessionViewProps {
  initialSession: Session
  backendSessionId?: string
  readOnly?: boolean
  /** Conversation ID in sidebar for rename sync */
  conversationId?: string
  /** Title from sidebar/conversation — used when renamed from sidebar so TopBar stays in sync */
  sidebarTitle?: string
  /** Callback to sync rename to sidebar recents */
  onRenameToSidebar?: (id: string, title: string) => void
  /** Callback to delete session from sidebar (navigates away) */
  onDeleteToSidebar?: (id: string) => void
  /** Callback when session is refreshed from backend (e.g. after user input) — syncs recency to sidebar */
  onSessionRefreshed?: (session: Session, meta: { updated_at?: string; created_at?: string; title?: string }) => void
}

function resolveActiveBlockId(blocks: Block[], preferredId?: string): string {
  if (preferredId && blocks.some((b) => b.id === preferredId)) return preferredId
  return blocks[0]?.id || ""
}

function blockHasRenderableBody(block: Block | undefined): boolean {
  if (!block) return false
  if (typeof block.content === "string" && block.content.trim().length > 0) return true
  if ((block.contentNodes?.length ?? 0) > 0) return true
  if ((block.media?.length ?? 0) > 0) return true
  return false
}

function mergeMessagesFromPrevious(previous: Session, incoming: Session): Session {
  const oldBlocks = new Map(previous.blocks.map((b) => [b.id, b]))

  // Collect originAttachments from previous blocks that disappeared (temp blocks replaced by real backend blocks).
  // These need to be transferred to the new backend block since the backend doesn't store originAttachments.
  const disappearedAttachments: { originQuestion: string; attachments: NonNullable<Block["originAttachments"]> }[] = []
  for (const b of previous.blocks) {
    if (b.originAttachments && b.originAttachments.length > 0 && !incoming.blocks.some((ib) => ib.id === b.id)) {
      disappearedAttachments.push({ originQuestion: b.originQuestion ?? "", attachments: b.originAttachments })
    }
  }

  return {
    ...incoming,
    blocks: incoming.blocks.map((block) => {
      const prev = oldBlocks.get(block.id)
      let attachments = block.originAttachments ?? prev?.originAttachments
      // Fallback: if a disappeared block's originQuestion is contained in this block's question, transfer its attachments
      if (!attachments && block.originQuestion && disappearedAttachments.length > 0) {
        const match = disappearedAttachments.find(
          (t) => t.originQuestion && block.originQuestion!.includes(t.originQuestion),
        )
        if (match) attachments = match.attachments
      }
      const shouldPreserveRenderableBody =
        !blockHasRenderableBody(block) &&
        blockHasRenderableBody(prev)
      return {
        ...block,
        ...(shouldPreserveRenderableBody && prev
          ? {
              content: prev.content,
              contentNodes: prev.contentNodes,
              media: prev.media,
              summary: prev.summary ?? block.summary,
            }
          : {}),
        messages: prev?.messages ?? block.messages,
        originAttachments: attachments,
      }
    }),
  }
}

/** Breadcrumb item that reveals full text on hover via right-to-end scroll animation */
function BreadcrumbHoverReveal({
  label,
  title,
  isActive,
  maxWidth,
  COLORS,
  onNavigate,
}: {
  label: string
  title: string
  isActive: boolean
  maxWidth: number
  COLORS: import("@/context/ThemeContext").ThemeColors
  onNavigate: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const [copied, setCopied] = useState(false)
  const innerRef = useRef<HTMLSpanElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [scrollAmount, setScrollAmount] = useState(0)

  useEffect(() => {
    if (!hovered) {
      requestAnimationFrame(() => setScrollAmount(0))
      return
    }
    if (!innerRef.current || !containerRef.current) return
    const measure = () => {
      if (!innerRef.current || !containerRef.current) return
      const innerW = innerRef.current.scrollWidth
      const containerW = containerRef.current.clientWidth
      const overflow = innerW - containerW
      setScrollAmount(overflow > 0 ? -overflow : 0)
    }
    requestAnimationFrame(measure)
  }, [hovered, label, title])

  const fullText = `${label}: ${title}`

  const handleClick = () => {
    void navigator.clipboard.writeText(fullText).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
    onNavigate()
  }

  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <button
        onClick={handleClick}
        title={copied ? "Copied!" : "Click to copy & go"}
        onMouseEnter={(e) => {
          setHovered(true)
          e.currentTarget.style.background = COLORS.hover
        }}
        onMouseLeave={(e) => {
          setHovered(false)
          e.currentTarget.style.background = "transparent"
        }}
        style={{
          fontFamily: FONTS.sans, fontSize: "12px", fontWeight: isActive ? 600 : 400,
          color: isActive ? COLORS.textPrimary : COLORS.textSecondary,
          background: "none", border: "none", cursor: "pointer",
          padding: "2px 4px", borderRadius: "4px",
          overflow: "hidden",
          maxWidth: `${maxWidth}px`,
        }}
      >
        <div
          ref={containerRef}
          style={{
            overflow: "hidden",
            maxWidth: `${maxWidth}px`,
          }}
        >
          <span
            ref={innerRef}
            style={{
              display: "inline-block",
              whiteSpace: "nowrap",
              transform: `translateX(${scrollAmount}px)`,
              transition: "transform 1.2s ease-out",
            }}
          >
            {fullText}
          </span>
        </div>
      </button>
      {/* "Copied!" tooltip above button — theme-styled, no overlap */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          bottom: "100%",
          left: "50%",
          transform: "translateX(-50%)",
          marginBottom: "6px",
          padding: "4px 10px",
          background: COLORS.modalBg,
          color: COLORS.accent,
          border: `1px solid ${COLORS.borderLight}`,
          borderRadius: "6px",
          fontFamily: FONTS.sans,
          fontSize: "11px",
          fontWeight: 600,
          whiteSpace: "nowrap",
          boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
          opacity: copied ? 1 : 0,
          pointerEvents: "none",
          transition: "opacity 0.25s ease-out",
          zIndex: 100,
        }}
      >
        Copied!
      </span>
    </span>
  )
}

/** Detect main blocks: any depth-0 block with a Table of Contents is a main block.
 *  1. Check structured contentNodes for explicit tableOfContents node.
 *  2. Parse content with the same logic TextbookRenderer uses — if it has sections, a TOC is rendered. */
function isMainBlockContent(block: Block): boolean {
  if (block.depth !== 0) return false
  // Structured contentNodes with explicit TOC
  if (block.contentNodes?.some((n) => n.type === "tableOfContents")) return true
  // Parse content — same logic as TextbookRenderer (sections → TOC is shown)
  if (block.content) {
    const parsed = parseTextbookContent(block.content.trim())
    const contentSections = parsed.sections.filter((s) => s.type === "section")
    const hasConclusion = parsed.sections.some((s) => s.type === "conclusion")
    if (contentSections.length > 0 || hasConclusion) return true
  }
  return false
}

/** Get all blocks relevant for highlighting in a parent block.
 *  Merges children by parentId (for tree nav) with blocks whose sourceBlockId matches (for highlight text).
 *  This handles the case where a sub-block is created from a threaded response — parentId points to
 *  thread root, but sourceBlockId points to the actual block with the highlighted text. */
function getHighlightChildren(blocks: Block[], block: Block): Block[] {
  const byParent = getChildren(blocks, block)
  const bySource = blocks.filter(
    (b) => b.sourceBlockId === block.id && b.parentId !== block.id && !!b.highlightContext,
  )
  return bySource.length === 0 ? byParent : [...byParent, ...bySource]
}

/* ── Highlight toolbar button (private helper) ── */
function ToolbarButton({ label, icon, onClick, COLORS, isDark }: {
  label: string; icon: React.ReactNode; onClick: () => void
  COLORS: import("@/context/ThemeContext").ThemeColors; isDark: boolean
}) {
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setPressed(false) }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      style={{
        display: "flex", alignItems: "center", gap: "7px",
        padding: "9px 15px",
        background: hovered
          ? isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)"
          : "transparent",
        border: "none", borderRadius: "10px", cursor: "pointer",
        fontFamily: FONTS.sans, fontSize: "13px", fontWeight: 500,
        color: hovered ? COLORS.textPrimary : COLORS.textSecondary,
        whiteSpace: "nowrap",
        transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
        transform: pressed ? "scale(0.94)" : "none",
        letterSpacing: "0.01em",
      }}
    >
      {icon}
      {label}
    </button>
  )
}

export function SessionView({ initialSession, backendSessionId, readOnly = false, conversationId, sidebarTitle, onRenameToSidebar, onDeleteToSidebar, onSessionRefreshed }: SessionViewProps) {
  const { openDeleteConfirm } = useChat()
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [session, setSession] = useState<Session>(() => ({
    ...initialSession,
    activeBlockId: resolveActiveBlockId(initialSession.blocks, initialSession.activeBlockId),
  }))
  const [backendId, setBackendId] = useState<string | undefined>(backendSessionId)
  const [mapOpen, setMapOpen] = useState(false)
  const [chatInput, setChatInput] = useState("")
  const [inputModel, setInputModel] = useState<ModelOptionId>(DEFAULT_MODEL_ID)
  const [inputLength, setInputLength] = useState<"short" | "medium" | "long">("medium")
  const [inputContentTypes, setInputContentTypes] = useState<string[]>(() => readStoredContentTypes())
  const [isMutating, setIsMutating] = useState(false)
  const [isSendingMessage, setIsSendingMessage] = useState(false)
  const [pendingGraphConversion, setPendingGraphConversion] = useState<PendingGraphConversion | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [analysisPanelOpen, setAnalysisPanelOpen] = useState(false)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [analysisContent, setAnalysisContent] = useState<string>("")
  const [analysisMeta, setAnalysisMeta] = useState<{
    sourceBlockId?: string
    componentType?: string
    action?: string
  }>({})
  const scrollRef = useRef<HTMLDivElement>(null)
  useScrollbarOnScroll(scrollRef)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const programmaticScrollRef = useRef(false)
  const shouldScrollToBlockRef = useRef(false)
  const printContentRef = useRef<HTMLDivElement>(null)
  const handlePrint = useReactToPrint({
    contentRef: printContentRef,
    documentTitle: session.question,
  })

  const setFriendlyBackendError = useCallback((error: unknown, scope: string) => {
    const mapped = toUserFacingError(error, {
      context: "chat_send",
      fallback: "I ran into a temporary backend issue. Please try again.",
    })
    logHiddenError(scope, error, {
      template_id: mapped.templateId,
      raw_message: mapped.rawMessage,
      session_id: backendId,
    })
    setBackendError(mapped.message)
  }, [backendId])

  /* ── Highlight-to-create-subblock toolbar state ── */
  const [selectionPopup, setSelectionPopup] = useState<{
    text: string; anchorTop: number; anchorLeft: number; anchorWidth: number; sourceBlockId: string
  } | null>(null)
  const selectionPopupRef = useRef(false)
  const [highlightQuote, setHighlightQuote] = useState<{ text: string; sourceBlockId: string } | null>(null)
  const [diveDeeperInput, setDiveDeeperInput] = useState("")
  const diveDeeperInputRef = useRef<HTMLInputElement>(null)
  const [showChildHighlights, setShowChildHighlights] = useState(false)

  /* ── Block in view for right-side TOC (avoids overlap when multiple main blocks) ── */
  const [blockInViewId, setBlockInViewId] = useState<string | null>(null)
  /* ── Section in view for TOC magnifier (which entry to emphasize) ── */
  const [activeTocEntryId, setActiveTocEntryId] = useState<string | null>(null)

  /* ════════════ Derived data ════════════ */

  const activeBlock = useMemo(
    () => session.blocks.find((b) => b.id === session.activeBlockId),
    [session.blocks, session.activeBlockId],
  )

  const hasParent = !!activeBlock?.parentId
  const isBackendMode = !!backendId
  const hasAnyChildHighlights = useMemo(
    () => session.blocks.some((b) => !!b.highlightContext),
    [session.blocks],
  )
  const isSubblockActive = (activeBlock?.depth ?? 0) > 0
  const effectiveLengthPreset = isSubblockActive ? "medium" : inputLength
  const effectiveExplanationDepth = (effectiveLengthPreset.charAt(0).toUpperCase() + effectiveLengthPreset.slice(1)) as "Short" | "Medium" | "Long"

  /* Sibling blocks: main = same threadId; subblocks = same parentId + depth */
  const parentId = activeBlock?.parentId
  const depth = activeBlock?.depth
  const threadId = activeBlock?.threadId

  const siblingBlocks = useMemo(() => {
    if (!activeBlock) return []
    return getSiblings(session.blocks, activeBlock)
  }, [session.blocks, parentId, depth, threadId])

  /* At main blocks (depth 0): show full thread (all sibling blocks).
     At subblocks (depth > 0): show full thread too — threaded responses from input box
     appear as siblings (same parent), like main block. Navigate via Parent/Child or Map. */
  const displayedBlocks = useMemo(() => {
    return siblingBlocks
  }, [siblingBlocks])

  const breadcrumbPath = useMemo(
    () => buildBreadcrumbPath(session.blocks, session.activeBlockId),
    [session.blocks, session.activeBlockId],
  )

  const mainThreadSiblings = useMemo(
    () => (activeBlock?.depth === 0 ? getSiblings(session.blocks, activeBlock) : []),
    [activeBlock, session.blocks],
  )
  const mainThreadIdx = activeBlock?.depth === 0
    ? mainThreadSiblings.findIndex((b) => b.id === activeBlock.id)
    : -1
  const hasMainThreadPrev = mainThreadIdx > 0
  const hasMainThreadNext = mainThreadIdx >= 0 && mainThreadIdx < mainThreadSiblings.length - 1

  /* Subblock thread nav: when in subblock with multiple siblings */
  const subblockThreadIdx = activeBlock && activeBlock.depth > 0
    ? siblingBlocks.findIndex((b) => b.id === activeBlock.id)
    : -1
  const hasSubblockThreadPrev = subblockThreadIdx > 0
  const hasSubblockThreadNext = subblockThreadIdx >= 0 && subblockThreadIdx < siblingBlocks.length - 1

  const rootOriginQuestions = useMemo(() => {
    const values = new Set<string>()
    for (const block of session.blocks) {
      if (block.depth !== 0) continue
      const normalized = normalizeUserText(block.originQuestion)
      if (normalized) values.add(normalized)
    }
    return values
  }, [session.blocks])

  const preBlockConversationForRender = useMemo(() => {
    const source = session.preBlockConversation ?? []
    if (source.length === 0) return source

    const firstBlock = session.blocks.find((b) => b.depth === 0)
    const firstBlockContent = firstBlock?.content?.trim() ?? ""

    return source.filter((msg) => {
      /* User: skip if this message is the same as the first block's originQuestion (avoids duplicate at top for depth 0) */
      if (msg.role === "user" && msg.text?.trim() && rootOriginQuestions.size > 0) {
        const normalized = normalizeUserText(msg.text)
        if (normalized && rootOriginQuestions.has(normalized)) return false
      }
      /* Assistant: skip if this message duplicates the first block's content (avoids showing clarification twice) */
      if (msg.role === "assistant" && firstBlockContent && msg.text?.trim()) {
        const msgNorm = msg.text.trim().replace(/\s+/g, " ")
        const blockNorm = firstBlockContent.replace(/\s+/g, " ")
        if (blockNorm.startsWith(msgNorm) || (msgNorm.length > 15 && blockNorm.includes(msgNorm))) {
          return false
        }
      }
      return true
    })
  }, [session.preBlockConversation, rootOriginQuestions, session.blocks])

  /* TOC for block in view: only textbook blocks (depth 0) */
  const tocBlockId = blockInViewId ?? activeBlock?.id
  const tocBlock = tocBlockId ? displayedBlocks.find((b) => b.id === tocBlockId) : null
  const tocEntries = useMemo(() => {
    if (!tocBlock || tocBlock.depth !== 0) return []
    const parsed = parseTextbookContent(tocBlock.content?.trim() || "")
    return buildTocEntries(parsed.sections, tocBlock.id)
  }, [tocBlock])

  /* ── Meter selector: which block is in view (scroll-position-based, top-to-bottom order) ── */
  useEffect(() => {
    const blocks = displayedBlocks
    if (blocks.length === 0) {
      setBlockInViewId(null)
      return
    }
    if (blocks.length === 1) {
      setBlockInViewId(blocks[0].id)
      return
    }
    const container = scrollRef.current
    if (!container) return

    const check = () => {
      const refY = container.scrollTop + container.clientHeight * 0.2
      let lastId: string | null = null
      for (const block of blocks) {
        const el = document.getElementById(`thread-block-${block.id}`)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        const contRect = container.getBoundingClientRect()
        const blockTop = rect.top - contRect.top + container.scrollTop
        if (blockTop <= refY) lastId = block.id
      }
      setBlockInViewId(lastId ?? blocks[0]?.id ?? null)
    }

    check()
    const onScroll = () => requestAnimationFrame(check)
    container.addEventListener("scroll", onScroll, { passive: true })
    return () => container.removeEventListener("scroll", onScroll)
  }, [displayedBlocks])

  /* ── Meter selector: which TOC entry is in view (scroll-position-based, top-to-bottom order) ── */
  useEffect(() => {
    if (!tocBlock || tocEntries.length === 0) {
      setActiveTocEntryId(null)
      return
    }
    const container = scrollRef.current
    if (!container) return

    const check = () => {
      /* ChatGPT-style: active = last heading that scrolled past the topbar bottom.
         The scroll container top IS the topbar bottom, so offset 80px means
         a heading is "active" once it's in the upper visible area (~80px from top).
         Each entry "owns" the range from its heading down to the next heading.
         resolveEntryElement finds the actual heading element for subsections
         (avoids margin-collapsing offset on wrapper divs). */
      const refY = container.scrollTop + 80
      const contRect = container.getBoundingClientRect()
      let lastId: string | null = null
      for (const entry of tocEntries) {
        const el = resolveEntryElement(entry)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        let entryTop = rect.top - contRect.top + container.scrollTop
        /* Subsection headings (h4) have ~36px top margin that collapses through
           their wrapper div, so their detected position is lower than where the
           user perceives the subsection area starting. Pull the activation
           threshold up to compensate. Sections don't need this because their
           wrapper div position is already above their heading content. */
        if (!entry.isSection) entryTop -= 40
        if (entryTop <= refY) lastId = entry.id
      }
      setActiveTocEntryId(lastId ?? tocEntries[0]?.id ?? null)
    }

    check()
    const onScroll = () => requestAnimationFrame(check)
    container.addEventListener("scroll", onScroll, { passive: true })
    return () => container.removeEventListener("scroll", onScroll)
  }, [tocBlock, tocEntries])

  /* ════════════ Auto-scroll on block change ════════════ */

  /* Sync from parent session, but never overwrite during generation (avoids black screen / losing streamed content). */
  useEffect(() => {
    if (isSendingMessage || isMutating) return
    setSession((prev) => {
      if (prev.id === initialSession.id) {
        const incoming = mergeMessagesFromPrevious(prev, initialSession)
        const incomingHasPrevActive =
          Boolean(prev.activeBlockId) && incoming.blocks.some((b) => b.id === prev.activeBlockId)
        const incomingLooksStale =
          incoming.blocks.length < prev.blocks.length && !incomingHasPrevActive
        const nextBase = incomingLooksStale
          ? {
              ...incoming,
              blocks: prev.blocks,
            }
          : incoming
        return {
          ...nextBase,
          activeBlockId: resolveActiveBlockId(
            nextBase.blocks,
            prev.activeBlockId || initialSession.activeBlockId,
          ),
        }
      }
      return {
        ...initialSession,
        activeBlockId: resolveActiveBlockId(initialSession.blocks, initialSession.activeBlockId),
      }
    })
  }, [initialSession, isSendingMessage, isMutating])

  // Self-heal stale activeBlockId after backend refreshes/replacements.
  useEffect(() => {
    if (session.blocks.length === 0) return
    if (session.activeBlockId && session.blocks.some((b) => b.id === session.activeBlockId)) return
    const fallbackId = session.blocks[0]?.id || ""
    if (!fallbackId) return
    setSession((prev) => {
      if (prev.activeBlockId === fallbackId) return prev
      return { ...prev, activeBlockId: fallbackId }
    })
  }, [session.blocks, session.activeBlockId])

  useEffect(() => {
    setBackendId(backendSessionId)
  }, [backendSessionId])

  /* Scroll to active block so new response area is at top (below top bar); then generate (ChatGPT-style). */
  const scrollToActiveBlock = useCallback(() => {
    const container = scrollRef.current
    const activeId = session.activeBlockId
    if (!container || !activeId) return
    const el = document.getElementById(`thread-block-${activeId}`)
    if (!el) return
    programmaticScrollRef.current = true
    const containerRect = container.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    const blockTopInContent = elRect.top - containerRect.top + container.scrollTop
    const targetTop = Math.max(0, blockTopInContent - 32)
    container.scrollTo({ top: targetTop, behavior: "auto" })
    setTimeout(() => { programmaticScrollRef.current = false }, 1500)
  }, [session.activeBlockId])

  useEffect(() => {
    if (!shouldScrollToBlockRef.current) return
    shouldScrollToBlockRef.current = false
    /* If we have a child highlight to scroll to, skip the generic block-top scroll — let the highlight scroll handle it */
    if (scrollToChildHighlightRef.current) return
    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(scrollToActiveBlock)
    })
    return () => cancelAnimationFrame(rafId)
  }, [session.activeBlockId, scrollToActiveBlock])

  /* When user sends (type/attach/send), scroll so input/response area is at top then generate — no static view. */
  useEffect(() => {
    if (!isSendingMessage && !isMutating) return
    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(scrollToActiveBlock)
    })
    return () => cancelAnimationFrame(rafId)
  }, [isSendingMessage, isMutating, scrollToActiveBlock])

  /* Scroll-based active block: meter selector — follows scroll top-to-bottom. Skip during generation so we don't jump to top. */
  useEffect(() => {
    const container = scrollRef.current
    if (!container || displayedBlocks.length <= 1) return

    let rafId: number
    const checkScroll = () => {
      if (programmaticScrollRef.current) return
      if (isSendingMessage || isMutating) return

      const refY = container.scrollTop + container.clientHeight * 0.2
      let lastId: string | null = null
      for (const block of displayedBlocks) {
        const el = document.getElementById(`thread-block-${block.id}`)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        const containerRect = container.getBoundingClientRect()
        const blockTop = rect.top - containerRect.top + container.scrollTop
        if (blockTop <= refY) lastId = block.id
      }
      const bestId = lastId ?? displayedBlocks[0]?.id ?? null
      if (bestId && bestId !== session.activeBlockId) {
        setSession((prev) => ({ ...prev, activeBlockId: bestId }))
      }
    }

    const onScroll = () => {
      rafId = requestAnimationFrame(checkScroll)
    }

    container.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      container.removeEventListener("scroll", onScroll)
      cancelAnimationFrame(rafId)
    }
  }, [displayedBlocks, activeBlock?.depth, session.activeBlockId, isSendingMessage, isMutating])

  /* Scroll to child highlight when returning to parent block.
     Retries over multiple frames because React may need time to render the parent block
     with temporaryHighlightChildId before the highlight-${childId} element exists. */
  useEffect(() => {
    const childId = scrollToChildHighlightRef.current
    if (!childId) return
    scrollToChildHighlightRef.current = null

    let attempts = 0
    const maxAttempts = 30 // ~500ms at 60fps
    let rafId: number
    const tryScroll = () => {
      const el = document.getElementById(`highlight-${childId}`)
      if (el) {
        programmaticScrollRef.current = true
        el.scrollIntoView({ behavior: "smooth", block: "center" })
        setTimeout(() => { programmaticScrollRef.current = false }, 1500)
        return
      }
      attempts++
      if (attempts < maxAttempts) {
        rafId = requestAnimationFrame(tryScroll)
      } else {
        /* Fallback: scroll to block top if highlight element never appeared */
        scrollToActiveBlock()
      }
    }
    rafId = requestAnimationFrame(tryScroll)
    return () => cancelAnimationFrame(rafId)
  }, [session.activeBlockId, scrollToActiveBlock])


  const refreshFromBackend = useCallback(
    async (
      sessionId: string,
      preferredActiveBlockId?: string,
      blockPatch?: { blockId?: string; patch: Partial<Pick<Block, "highlightContext" | "sourceBlockId" | "parentId">> },
      options?: { optimisticUpdatedAt?: string },
    ) => {
      const backendSession = await fetchBackendSession(sessionId)
      /* Use optimistic timestamp when provided (e.g. right after send) so sidebar recency updates immediately */
      const updatedAt = options?.optimisticUpdatedAt ?? backendSession.updated_at

      setSession((previous) => {
        const mapped = toUiSession(backendSession, { questionFallback: previous.question })
        let merged = mergeMessagesFromPrevious(previous, mapped)

        // Guard against transient empty backend snapshots (eventual consistency).
        // Keeping prior blocks avoids dropping activeBlockId and blanking the view.
        if (merged.blocks.length === 0 && previous.blocks.length > 0) {
          merged = {
            ...merged,
            blocks: previous.blocks,
          }
        }

        if (blockPatch?.blockId && blockPatch.patch) {
          merged = {
            ...merged,
            blocks: merged.blocks.map((b) =>
              b.id === blockPatch.blockId ? { ...b, ...blockPatch.patch } : b,
            ),
          }
        }

        /* Rescue streamed temp block if backend data hasn't propagated yet.
           This prevents content from "disappearing" after streaming due to
           eventual consistency in the data store. */
        if (preferredActiveBlockId && !merged.blocks.some((b) => b.id === preferredActiveBlockId)) {
          const tempBlock = previous.blocks.find((b) => b.id === previous.activeBlockId)
          const shouldRescueTemp =
            Boolean(tempBlock) &&
            Boolean(tempBlock?.id?.startsWith("temp-")) &&
            !merged.blocks.some((b) => b.id === tempBlock?.id)
          const shouldRescueRenderable =
            Boolean(tempBlock) &&
            !merged.blocks.some((b) => b.id === tempBlock?.id) &&
            (
              Boolean(tempBlock?.content?.trim()) ||
              Boolean(tempBlock?.thinking?.trim()) ||
              Boolean(tempBlock?.originQuestion?.trim()) ||
              (tempBlock?.media?.length ?? 0) > 0
            )
          if (tempBlock && (shouldRescueTemp || shouldRescueRenderable)) {
            merged = { ...merged, blocks: [...merged.blocks, tempBlock] }
          }
        }

        const preferred = preferredActiveBlockId && merged.blocks.some((b) => b.id === preferredActiveBlockId)
          ? preferredActiveBlockId
          : undefined
        const existing = previous.activeBlockId && merged.blocks.some((b) => b.id === previous.activeBlockId)
          ? previous.activeBlockId
          : undefined

        const next = {
          ...merged,
          activeBlockId: preferred || existing || merged.blocks[0]?.id || "",
        }

        if (onSessionRefreshed) {
          onSessionRefreshed(next, {
            updated_at: updatedAt,
            created_at: backendSession.created_at,
            title: backendSession.title,
          })
        }
        return next
      })
    },
    [onSessionRefreshed, backendId],
  )

  /* ════════════ Navigation ════════════ */

  const scrollToChildHighlightRef = useRef<string | null>(null)
  /* Root fix: highlight only exists inside a 2s window after Parent click. Ref holds id; state gates visibility. */
  const temporaryHighlightChildIdRef = useRef<string | null>(null)
  const [temporaryHighlightWindowActive, setTemporaryHighlightWindowActive] = useState(false)
  const [temporaryHighlightFading, setTemporaryHighlightFading] = useState(false)

  const navigate = useCallback((id: string, options?: { scrollToChildId?: string }) => {
    shouldScrollToBlockRef.current = true
    scrollToChildHighlightRef.current = options?.scrollToChildId ?? null
    if (options?.scrollToChildId) {
      temporaryHighlightChildIdRef.current = options.scrollToChildId
      setTemporaryHighlightWindowActive(true)
      setTemporaryHighlightFading(false)
    } else {
      temporaryHighlightChildIdRef.current = null
      setTemporaryHighlightWindowActive(false)
      setTemporaryHighlightFading(false)
    }
    setSession((prev) => ({ ...prev, activeBlockId: id }))
  }, [])

  /* 2s window: show highlight, then fade, then close window so we never pass id again. */
  useEffect(() => {
    if (!temporaryHighlightWindowActive) return
    const t1 = setTimeout(() => setTemporaryHighlightFading(true), 1200)
    const t2 = setTimeout(() => {
      setTemporaryHighlightWindowActive(false)
      setTemporaryHighlightFading(false)
      temporaryHighlightChildIdRef.current = null
    }, 2000)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [temporaryHighlightWindowActive])

  const navigateToParent = useCallback(() => {
    if (activeBlock?.parentId) {
      navigate(activeBlock.parentId, { scrollToChildId: activeBlock.id })
    }
  }, [activeBlock, navigate])

  /* Only pass a highlight id during the 2s window; otherwise always undefined so parent content is never styled. */
  const temporaryHighlightChildId =
    temporaryHighlightWindowActive && temporaryHighlightChildIdRef.current
      ? temporaryHighlightChildIdRef.current
      : undefined

  /* ════════════ Create Sub Block (depth+1 child) ════════════ */

  /* ════════════ Confirm / Edit block ════════════ */

  const handleConfirmBlock = useCallback((blockId: string) => {
    setSession((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === blockId ? { ...b, status: "confirmed" as const, isEditable: false } : b,
      ),
    }))
  }, [])

  const handleEditBlock = useCallback((blockId: string) => {
    /* For now, just keep editable — future: open inline editor */
    setSession((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === blockId ? { ...b, status: "draft" as const, isEditable: true } : b,
      ),
    }))
  }, [])

  /* ════════════ Highlight-to-create-subblock ════════════ */

  const handleTextSelection = useCallback(() => {
    // Skip if toolbar is already visible — prevents race with subsequent mouseup events
    if (selectionPopupRef.current) return

    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)

    // Only process selections within our scroll container
    const scrollEl = scrollRef.current
    if (!scrollEl || !scrollEl.contains(range.commonAncestorContainer)) return

    // Must be within a single block's content area (no cross-block selections)
    const anchorEl = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as Element)
      : range.startContainer.parentElement
    const blockContentEl = anchorEl?.closest("[data-block-content]")
    if (!blockContentEl) return

    const focusEl = range.endContainer.nodeType === Node.ELEMENT_NODE
      ? (range.endContainer as Element)
      : range.endContainer.parentElement
    const endBlockContentEl = focusEl?.closest("[data-block-content]")
    if (!endBlockContentEl || endBlockContentEl !== blockContentEl) return

    const sourceBlockId = blockContentEl.getAttribute("data-block-content")
    if (!sourceBlockId) return

    // Get plain text from selection
    let text = sel.toString().trim()

    // Extract media URLs from elements within the selection range
    const mediaUrls: string[] = []
    const root = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer.parentElement
    if (root) {
      root.querySelectorAll("img, video, iframe").forEach((el) => {
        if (!range.intersectsNode(el)) return
        if (el instanceof HTMLImageElement && el.src) {
          mediaUrls.push(el.src)
        } else if (el instanceof HTMLVideoElement && el.src) {
          mediaUrls.push(el.src)
        } else if (el instanceof HTMLIFrameElement && el.src?.includes("youtube")) {
          const match = el.src.match(/youtube\.com\/embed\/([^?&]+)/)
          if (match) mediaUrls.push(`https://www.youtube.com/watch?v=${match[1]}`)
          else mediaUrls.push(el.src)
        }
      })
    }

    // Combine text + media URLs
    if (mediaUrls.length > 0) {
      text = [text, ...mediaUrls].filter(Boolean).join("\n")
    }

    if (!text || text.length < 3) return

    // Compute popup position relative to scroll container
    const scrollRect = scrollEl.getBoundingClientRect()
    const rangeRect = range.getBoundingClientRect()

    setSelectionPopup({
      text,
      anchorTop: rangeRect.top - scrollRect.top + scrollEl.scrollTop,
      anchorLeft: rangeRect.left - scrollRect.left + scrollEl.scrollLeft,
      anchorWidth: rangeRect.width,
      sourceBlockId,
    })
  }, [])

  const createSubBlockFromHighlight = useCallback(async (
    highlightedText: string,
    sourceBlockId: string,
    userInput: string,
    uploadedFiles?: { name: string; type: string; s3_key: string; s3_bucket: string; size_bytes: number }[],
    webSearchEnabled?: boolean,
    prepared?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ): Promise<boolean> => {
    if (readOnly) return false

    const sourceBlock = session.blocks.find(b => b.id === sourceBlockId)
    if (!sourceBlock) return false

    const originQuestion = userInput
      ? `${userInput}: "${highlightedText}"`
      : `"${highlightedText}"`
    const apiQuestion = userInput
      ? originQuestion
      : `Explain "${highlightedText}" in more detail`
    const requestStartedAt = Date.now()

    setSelectionPopup(null)
    setHighlightQuote(null)
    window.getSelection()?.removeAllRanges()

    // Parent resolution: if source is in sub-block thread, use thread root
    const parentBlockForNew =
      sourceBlock.depth > 0 ? getSiblings(session.blocks, sourceBlock)[0] : sourceBlock

    setIsMutating(true)
    setBackendError(null)
    trackFrontendEvent({
      name: "chat.send_started",
      surface: "session_view_highlight",
      pagePath: "/app",
      sessionId: backendId,
    })
    try {
      let sessionId = backendId
      let parentBlockIdForApi = parentBlockForNew.id

      const tempBlockId = nextId("temp-dive")
      const newBlock: Block = {
        id: tempBlockId,
        title: originQuestion,
        depth: sourceBlock.depth + 1,
        parentId: parentBlockForNew.id,
        threadId: `thread-${tempBlockId}`,
        status: "learning",
        originQuestion,
        highlightContext: highlightedText,
        sourceBlockId,
        model: MODEL_OPTIONS.find((o) => o.id === inputModel)?.label ?? DEFAULT_MODEL_LABEL,
        isEditable: false,
        summary: "Generating response…",
        content: "",
        thinking: "",
        media: [],
        messages: [],
      }
      setSession(prev => ({ ...prev, blocks: [...prev.blocks, newBlock], activeBlockId: tempBlockId }))
      shouldScrollToBlockRef.current = true
      if (onSessionRefreshed && backendId) {
        onSessionRefreshed(session, { updated_at: new Date().toISOString() })
      }

      if (!sessionId) {
        const parent = session.blocks.find((b) => b.id === session.activeBlockId)
        const startRun = await startBackendSession({
          question: parent?.title || parent?.originQuestion || `Exploring "${highlightedText}"`,
          explanationDepth: effectiveExplanationDepth,
          model: MODEL_ID_TO_API[inputModel],
          stream: {
            onAnswerDelta: (delta) => setSession(prev => ({
              ...prev,
              blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, content: (b.content || "") + delta } : b)
            })),
            onReasoningDelta: (delta) => setSession(prev => ({
              ...prev,
              blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, thinking: (b.thinking || "") + delta } : b)
            })),
          },
        })
        sessionId = startRun.sessionId
        parentBlockIdForApi = startRun.blockId ?? parentBlockForNew.id
        setBackendId(sessionId)
        trackFrontendEvent({
          name: "session.created",
          surface: "session_view_highlight",
          pagePath: "/app",
          sessionId,
          outcome: "success",
        })
      }

      const run = await continueBackendSession({
        sessionId,
        question: apiQuestion,
        parentBlockId: parentBlockIdForApi,
        highlightContext: highlightedText,
        explanationDepth: effectiveExplanationDepth,
        model: MODEL_ID_TO_API[inputModel],
        files: uploadedFiles,
        preparedUploadIds: prepared?.preparedUploadIds,
        webSearch: webSearchEnabled,
        stream: {
          onAnswerDelta: (delta) => setSession(prev => ({
            ...prev,
            blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, content: (b.content || "") + delta } : b)
          })),
          onReasoningDelta: (delta) => setSession(prev => ({
            ...prev,
            blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, thinking: (b.thinking || "") + delta } : b)
          })),
        },
      })
      if (run.sessionId !== backendId) setBackendId(run.sessionId)
      programmaticScrollRef.current = true
      await refreshFromBackend(run.sessionId, run.blockId ?? tempBlockId, {
        blockId: run.blockId,
        patch: {
          highlightContext: highlightedText,
          sourceBlockId,
          parentId: parentBlockForNew.id,
        },
      }, { optimisticUpdatedAt: new Date().toISOString() })
      trackFrontendEvent({
        name: "chat.send_succeeded",
        surface: "session_view_highlight",
        pagePath: "/app",
        sessionId: run.sessionId,
        outcome: "success",
        durationMs: Date.now() - requestStartedAt,
      })
      return true
    } catch (error) {
      trackFrontendEvent({
        name: "chat.send_failed",
        surface: "session_view_highlight",
        pagePath: "/app",
        sessionId: backendId,
        outcome: "failed",
        durationMs: Date.now() - requestStartedAt,
      })
      setFriendlyBackendError(error, "session.dive_deeper")
      return false
    } finally {
      setIsMutating(false)
    }
    return false
  }, [readOnly, session, session.blocks, session.activeBlockId, backendId, onSessionRefreshed, refreshFromBackend, effectiveExplanationDepth, inputModel, setFriendlyBackendError])

  const executeBlockAction = useCallback(async (request: BlockActionRequest) => {
    if (!backendId || !isBackendMode) return

    const startedAt = Date.now()
    trackFrontendEvent({
      name: "component_action.started",
      surface: "session_view",
      pagePath: "/app",
      sessionId: backendId,
      props: {
        component_type: request.componentType,
        action_type: request.actionType,
        source_block_id: request.sourceBlockId,
      },
    })

    if (request.actionType === "analyze") {
      setAnalysisPanelOpen(true)
      setAnalysisLoading(true)
      setAnalysisError(null)
      setAnalysisContent("")
      setAnalysisMeta({
        sourceBlockId: request.sourceBlockId,
        componentType: request.componentType,
        action: "analyze",
      })
      trackFrontendEvent({
        name: "component_action.opened",
        surface: "session_view",
        pagePath: "/app",
        sessionId: backendId,
        props: {
          component_type: request.componentType,
          source_block_id: request.sourceBlockId,
        },
      })
      try {
        const analysis = await requestSessionComponentAnalysis({
          sessionId: backendId,
          sourceBlockId: request.sourceBlockId,
          componentType: request.componentType === "graph" ? "graph" : request.componentType === "image" ? "image" : "table",
          action: "analyze",
          instruction: request.instruction,
          model: MODEL_ID_TO_API[inputModel],
          componentData:
            request.existingData && typeof request.existingData === "object"
              ? (request.existingData as Record<string, unknown>)
              : undefined,
        })
        setAnalysisContent(analysis.content || "No analysis generated.")
        setAnalysisMeta({
          sourceBlockId: analysis.sourceBlockId,
          componentType: analysis.componentType,
          action: analysis.action,
        })
        trackFrontendEvent({
          name: "component_action.succeeded",
          surface: "session_view",
          pagePath: "/app",
          sessionId: backendId,
          outcome: "success",
          durationMs: Date.now() - startedAt,
          props: {
            component_type: analysis.componentType,
            action_type: analysis.action,
            source_block_id: analysis.sourceBlockId,
            cached: analysis.cached,
          },
        })
      } catch (error) {
        const mapped = toUserFacingError(error, {
          context: "chat_send",
          fallback: "Could not analyze this component right now.",
        })
        setAnalysisError(mapped.message)
        trackFrontendEvent({
          name: "component_action.failed",
          surface: "session_view",
          pagePath: "/app",
          sessionId: backendId,
          outcome: "failed",
          durationMs: Date.now() - startedAt,
          props: {
            component_type: request.componentType,
            action_type: request.actionType,
            source_block_id: request.sourceBlockId,
          },
        })
      } finally {
        setAnalysisLoading(false)
      }
      return
    }

    setIsMutating(true)
    setBackendError(null)
    setPendingGraphConversion(
      request.actionType === "convert" && request.targetGraphType
        ? {
            sourceBlockId: request.sourceBlockId,
            selectedText: request.selection?.selectedText,
            targetGraphType: request.targetGraphType,
          }
        : null,
    )
    try {
      const run = await continueBackendSession({
        sessionId: backendId,
        question: request.instruction,
        parentBlockId: request.sourceBlockId,
        explanationDepth: effectiveExplanationDepth,
        model: MODEL_ID_TO_API[inputModel],
        componentEdit: {
          component_type: request.componentType === "graph" ? "chart" : request.componentType,
          instruction: request.instruction,
          operation: request.operation || "replace",
          target_graph_type: request.targetGraphType,
          source_block_id: request.sourceBlockId,
          target_path: request.targetPath,
          existing_data:
            request.existingData && typeof request.existingData === "object"
              ? (request.existingData as Record<string, unknown>)
              : undefined,
          selection: request.selection
            ? {
                mode: request.selection.mode,
                selected_text: request.selection.selectedText,
                start: request.selection.start,
                end: request.selection.end,
                occurrence: request.selection.occurrence,
                path: request.selection.path,
              }
            : undefined,
        },
      })
      if (run.sessionId !== backendId) setBackendId(run.sessionId)

      const shouldDelayRefresh =
        request.actionType === "convert" &&
        run.updateMode === "replace" &&
        Boolean(run.targetBlockId && run.block)

      if (run.updateMode === "replace" && run.targetBlockId && run.block) {
        setSession((prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) => {
            if (b.id !== run.targetBlockId) return b
            const mapped = toUiBlockNode(run.block!, { depth: b.depth, parentId: b.parentId ?? null })
            if (!mapped) return b
            return {
              ...b,
              ...mapped,
              id: b.id,
              depth: b.depth,
              parentId: b.parentId,
              threadId: b.threadId,
              sourceBlockId: b.sourceBlockId ?? mapped.sourceBlockId,
              messages: b.messages,
              originAttachments: b.originAttachments,
            }
          }),
        }))
      }

      if (shouldDelayRefresh) {
        for (const delayMs of [1200, 1200]) {
          await new Promise((resolve) => window.setTimeout(resolve, delayMs))
          await refreshFromBackend(run.sessionId, run.targetBlockId ?? run.blockId, undefined, {
            optimisticUpdatedAt: new Date().toISOString(),
          })
        }
      } else {
        await refreshFromBackend(run.sessionId, run.targetBlockId ?? run.blockId, undefined, {
          optimisticUpdatedAt: new Date().toISOString(),
        })
      }

      trackFrontendEvent({
        name: "component_action.succeeded",
        surface: "session_view",
        pagePath: "/app",
        sessionId: run.sessionId,
        outcome: "success",
        durationMs: Date.now() - startedAt,
        props: {
          component_type: request.componentType,
          action_type: request.actionType,
          source_block_id: request.sourceBlockId,
          target_block_id: run.targetBlockId || run.blockId || "",
          update_mode: run.updateMode || "",
        },
      })
    } catch (error) {
      setFriendlyBackendError(error, "session.component_action")
      trackFrontendEvent({
        name: "component_action.failed",
        surface: "session_view",
        pagePath: "/app",
        sessionId: backendId,
        outcome: "failed",
        durationMs: Date.now() - startedAt,
        props: {
          component_type: request.componentType,
          action_type: request.actionType,
          source_block_id: request.sourceBlockId,
        },
      })
    } finally {
      setPendingGraphConversion(null)
      setIsMutating(false)
    }
  }, [backendId, isBackendMode, effectiveExplanationDepth, inputModel, refreshFromBackend, setFriendlyBackendError])

  /* Keep popup ref in sync so handleTextSelection (stable callback) can read it */
  useEffect(() => { selectionPopupRef.current = !!selectionPopup }, [selectionPopup])

  /* ── Highlight toolbar handlers ── */

  // "Chat" — attach highlight to input bar as a quote chip
  const handleHighlightChat = useCallback(() => {
    if (!selectionPopup) return
    setHighlightQuote({ text: selectionPopup.text, sourceBlockId: selectionPopup.sourceBlockId })
    setSelectionPopup(null)
    window.getSelection()?.removeAllRanges()
  }, [selectionPopup])

  // "Ask Why" — immediate sub-block
  const handleHighlightAskWhy = useCallback(() => {
    if (!selectionPopup) return
    void createSubBlockFromHighlight(selectionPopup.text, selectionPopup.sourceBlockId, "Why?")
  }, [selectionPopup, createSubBlockFromHighlight])

  // "Give Example" — immediate sub-block
  const handleHighlightGiveExample = useCallback(() => {
    if (!selectionPopup) return
    void createSubBlockFromHighlight(selectionPopup.text, selectionPopup.sourceBlockId, "Give me an example")
  }, [selectionPopup, createSubBlockFromHighlight])

  /* Dismiss toolbar when clicking elsewhere */
  useEffect(() => {
    const dismiss = (e: MouseEvent) => {
      const target = e.target as Node
      if (selectionPopup && !document.querySelector("[data-highlight-toolbar]")?.contains(target)) {
        setSelectionPopup(null)
        window.getSelection()?.removeAllRanges()
      }
    }
    document.addEventListener("mousedown", dismiss)
    return () => document.removeEventListener("mousedown", dismiss)
  }, [selectionPopup])

  /* Document-level mouseup listener — triggers selection popup even when mouse released on padding */
  useEffect(() => {
    const onMouseUp = () => {
      if (readOnly) return
      handleTextSelection()
    }
    document.addEventListener("mouseup", onMouseUp)
    return () => document.removeEventListener("mouseup", onMouseUp)
  }, [readOnly, handleTextSelection])

  /* ════════════ Send message → Creates a new THREAD BLOCK ════════════
   *
   *  In the FP-AI model, there are no "AI chat replies" inside a block.
   *  The AI's response IS the block content itself.
   *
   *  When the user types a question in the block input:
   *  → A new thread block is created (same depth, same thread)
   *  → The user's question becomes the new block's `originQuestion`
   *  → The new block gets auto-generated placeholder content
   *  → The new block becomes the active block
   *
   *  For sub-block creation, use the highlight popup or "+ Sub Block" button instead.
   * ════════════════════════════════════════════════════════════ */

  const uploadAttachedFiles = useCallback(async (files: AttachedFile[]): Promise<{ name: string; type: string; s3_key: string; s3_bucket: string; size_bytes: number }[]> => {
    return Promise.all(
      files.map(async (file) => {
        const sourceBlob =
          file.file
          || (file.url ? await fetch(file.url).then((resp) => resp.blob()) : null)
        if (!sourceBlob) {
          throw new Error(`Missing file data for ${file.name}`)
        }
        const fileType = file.type || sourceBlob.type || "application/octet-stream"
        const sizeBytes = Number(file.size || sourceBlob.size || 0)
        if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
          throw new Error(`Missing file size for ${file.name}`)
        }

        trackFrontendEvent({
          name: "upload.presign_requested",
          surface: "session_view",
          pagePath: "/app",
          sessionId: backendId,
          props: {
            file_name: file.name,
            size_bytes: sizeBytes,
          },
        })
        const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(file.name, fileType, sizeBytes)
        const uploadResp = await fetch(upload_url, {
          method: "PUT",
          body: sourceBlob,
          headers: { "Content-Type": fileType },
        })
        if (!uploadResp.ok) {
          trackFrontendEvent({
            name: "upload.put_failed",
            surface: "session_view",
            pagePath: "/app",
            sessionId: backendId,
            outcome: "failed",
            props: {
              file_name: file.name,
              status: uploadResp.status,
            },
          })
          throw new Error(`S3 upload failed: ${uploadResp.statusText}`)
        }
        trackFrontendEvent({
          name: "upload.put_succeeded",
          surface: "session_view",
          pagePath: "/app",
          sessionId: backendId,
          outcome: "success",
          props: {
            file_name: file.name,
            size_bytes: sizeBytes,
          },
        })
        return { name: file.name, type: fileType, s3_key, s3_bucket, size_bytes: sizeBytes }
      }),
    )
  }, [backendId])

    const handleSendMessage = useCallback(async (
    text: string,
    files: AttachedFile[] = [],
    webSearchEnabled = true,
    prepared?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ): Promise<boolean> => {
    if (readOnly) return false
    const trimmed = text.trim()
    const hasContentTypes = (inputContentTypes?.length ?? 0) > 0

    if ((!trimmed && files.length === 0 && !hasContentTypes) || !activeBlock || isSendingMessage) return false
    const messageText = trimmed || ""
    const requestStartedAt = Date.now()
    setBackendError(null)
    setIsSendingMessage(true)
    trackFrontendEvent({
      name: "chat.send_started",
      surface: "session_view_input",
      pagePath: "/app",
      sessionId: backendId,
    })

    /* Bump session to top of sidebar/blocks list when generation starts */
    if (onSessionRefreshed && backendId) {
      onSessionRefreshed(session, { updated_at: new Date().toISOString() })
    }

    /* ── Backend mode: create via API ── */
    if (isBackendMode && backendId) {
      try {
        // Threaded (no highlight) from sub-block = same depth, same parent (sibling), same threadId.
        // Drill-down (highlight) = child (depth+1) created elsewhere. Depth 0 = main thread.
        const isThreadedFromSubblock = activeBlock.depth > 0
        const targetDepth = isThreadedFromSubblock ? activeBlock.depth : 0
        const targetParentId = isThreadedFromSubblock ? activeBlock.parentId : null
        const contextBlockId = isThreadedFromSubblock ? activeBlock.id : undefined

        // Resolve to the root block to preserve root thread behavior at depth 0.
        let threadRoot = activeBlock
        let hops = 0
        while (threadRoot.parentId && hops < session.blocks.length) {
          const parent = session.blocks.find((b) => b.id === threadRoot.parentId)
          if (!parent) break
          threadRoot = parent
          hops += 1
        }

        const threadId =
          activeBlock.depth === 0
            ? (threadRoot.threadId || activeBlock.threadId || `thread-${nextId("t")}`)
            : (activeBlock.threadId || `thread-${activeBlock.id}`)

        const tempBlockId = nextId("temp-msg")
        const displayTitle = messageText || "New Content Request"
        const newBlock: Block = {
          id: tempBlockId,
          title: displayTitle.length > 60 ? displayTitle.slice(0, 57) + "…" : displayTitle,
          depth: targetDepth,
          parentId: targetParentId,
          threadId,
          status: "learning",
          originQuestion: messageText,
          originAttachments: files.length > 0 ? files.map((f) => ({ id: f.id, name: f.name, type: f.type, dataUrl: f.dataUrl })) : undefined,
          model: MODEL_OPTIONS.find((o) => o.id === inputModel)?.label ?? DEFAULT_MODEL_LABEL,
          isEditable: false,
          summary: "Generating response…",
          content: "",
          thinking: "",
          media: [],
          messages: [],
        }

        setSession(prev => {
          const siblings = getSiblings(prev.blocks, activeBlock)
          const lastSibling = siblings[siblings.length - 1]
          const lastIdx = lastSibling ? prev.blocks.findIndex((b) => b.id === lastSibling.id) : -1
          const newBlocks = [...prev.blocks]
          if (lastIdx > -1) {
            newBlocks.splice(lastIdx + 1, 0, newBlock)
          } else {
            newBlocks.push(newBlock)
          }
          return { ...prev, blocks: newBlocks, activeBlockId: tempBlockId }
        })
        shouldScrollToBlockRef.current = true
        const preparedUploadIds = prepared?.preparedUploadIds && prepared.preparedUploadIds.length > 0
          ? prepared.preparedUploadIds
          : undefined
        const uploadedFiles = preparedUploadIds ? undefined : (files.length > 0 ? await uploadAttachedFiles(files) : undefined)
        const run = await continueBackendSession({
          sessionId: backendId,
          question: messageText,
          parentBlockId: targetParentId ?? undefined,
          contextBlockId,
          webSearch: webSearchEnabled,
          explanationDepth: effectiveExplanationDepth,
          model: MODEL_ID_TO_API[inputModel],
          files: uploadedFiles,
          preparedUploadIds,
          requestedContentTypes: inputContentTypes.length > 0 ? inputContentTypes : undefined,
          stream: {
            onAnswerDelta: (delta) => setSession((prev) => ({
              ...prev,
              blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, content: (b.content || "") + delta } : b)
            })),
            onReasoningDelta: (delta) => setSession((prev) => ({
              ...prev,
              blocks: prev.blocks.map(b => b.id === tempBlockId ? { ...b, thinking: (b.thinking || "") + delta } : b)
            })),
          },
        })
        if (run.sessionId !== backendId) setBackendId(run.sessionId)
        programmaticScrollRef.current = true
        await refreshFromBackend(run.sessionId, run.blockId ?? tempBlockId, undefined, { optimisticUpdatedAt: new Date().toISOString() })
        trackFrontendEvent({
          name: "chat.send_succeeded",
          surface: "session_view_input",
          pagePath: "/app",
          sessionId: run.sessionId,
          outcome: "success",
          durationMs: Date.now() - requestStartedAt,
        })
        return true
      } catch (error) {
        trackFrontendEvent({
          name: "chat.send_failed",
          surface: "session_view_input",
          pagePath: "/app",
          sessionId: backendId,
          outcome: "failed",
          durationMs: Date.now() - requestStartedAt,
        })
        setFriendlyBackendError(error, "session.send_message")
        return true
      } finally {
        setIsSendingMessage(false)
      }
    }

    /* ── Frontend-only mode: chat bar creates threaded (sibling) or drill-down (child) ── */
    setSession((prev) => {
      const current = prev.blocks.find((b) => b.id === prev.activeBlockId)
      if (!current) return prev

      const targetDepth = current.depth > 0 ? current.depth : 0
      const targetParentId = current.depth > 0 ? current.parentId : null

      // Resolve to the root block to preserve root thread behavior at depth 0.
      let threadRoot = current
      let hops = 0
      while (threadRoot.parentId && hops < prev.blocks.length) {
        const parent = prev.blocks.find((b) => b.id === threadRoot.parentId)
        if (!parent) break
        threadRoot = parent
        hops += 1
      }

      const threadId =
        current.depth === 0
          ? (threadRoot.threadId || current.threadId || `thread-${nextId("t")}`)
          : (current.threadId || `thread-${current.id}`)

      const threadSiblings = current.depth === 0
        ? prev.blocks.filter((b) => b.threadId === threadId && b.depth === 0)
        : getSiblings(prev.blocks, current)

      const firstInThread = threadSiblings[0]
      const baseTitle = firstInThread?.title ?? current.title
      const threadIdx = threadSiblings.length
      const contextParent = targetParentId ? prev.blocks.find((b) => b.id === targetParentId) : null

      const questionTitle = messageText.length > 60 ? messageText.slice(0, 57) + "…" : messageText
      const blockTitle = threadIdx === 0
        ? questionTitle
        : `${baseTitle.replace(/\.\d+$/, "")}.${threadIdx}`

      const contentText = buildSubBlockContent(
        messageText,
        contextParent?.title || threadRoot.title || current.title,
        targetDepth,
        current.depth > 0 ? "medium" : inputLength,
      )

      const newBlock: Block = {
        id: nextId("block"),
        title: blockTitle,
        depth: targetDepth,
        parentId: targetParentId,
        threadId,
        status: "learning",
        originQuestion: messageText,
        originAttachments: files.length > 0 ? files.map((f) => ({ id: f.id, name: f.name, type: f.type, dataUrl: f.dataUrl })) : undefined,
        model: MODEL_OPTIONS.find((o) => o.id === inputModel)?.label ?? DEFAULT_MODEL_LABEL,
        isEditable: true,
        summary: `Responding to: "${messageText.length > 80 ? messageText.slice(0, 77) + "…" : messageText}"`,
        content: contentText,
        media: [],
        messages: [],
      }

      const siblings = getSiblings(prev.blocks, current)
      const lastSibling = siblings[siblings.length - 1]
      const lastIdx = lastSibling ? prev.blocks.findIndex((b) => b.id === lastSibling.id) : -1
      const newBlocks = [...prev.blocks]
      if (lastIdx >= 0) {
        newBlocks.splice(lastIdx + 1, 0, newBlock)
      } else {
        newBlocks.push(newBlock)
      }
      return { ...prev, blocks: newBlocks, activeBlockId: newBlock.id }
    })
    shouldScrollToBlockRef.current = true

    setIsSendingMessage(false)
    trackFrontendEvent({
      name: "chat.send_succeeded",
      surface: "session_view_input",
      pagePath: "/app",
      sessionId: backendId,
      outcome: "success",
      durationMs: Date.now() - requestStartedAt,
    })
    return true
  }, [readOnly, activeBlock, isSendingMessage, isBackendMode, backendId, session, onSessionRefreshed, refreshFromBackend, effectiveExplanationDepth, inputLength, inputModel, inputContentTypes, uploadAttachedFiles, setFriendlyBackendError])

  /* When a highlightQuote is active, route sends through sub-block creation instead of normal thread send */
  const handleInputSend = useCallback(async (
    text: string,
    files: AttachedFile[],
    webSearchEnabled?: boolean,
    prepared?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ): Promise<boolean> => {
    if (highlightQuote) {
      const usePrepared = !!prepared?.preparedUploadIds?.length
      const uploaded = usePrepared ? undefined : (files.length > 0 ? await uploadAttachedFiles(files) : undefined)
      const result = await createSubBlockFromHighlight(
        highlightQuote.text, highlightQuote.sourceBlockId,
        text.trim(), uploaded, webSearchEnabled, prepared,
      )
      return result !== false
    }
    return handleSendMessage(text, files, webSearchEnabled, prepared)
  }, [highlightQuote, createSubBlockFromHighlight, handleSendMessage, uploadAttachedFiles])

  const isStreamingBlock = isSendingMessage
  const streamingDisplayContent = useStreamingDisplay(activeBlock?.content ?? "", isStreamingBlock)
  const activeBlockHasMeaningfulContent = Boolean((activeBlock?.content || "").trim())
  const activeThinkingPhase = useAgentThinkingPhase({
    active: isBackendMode && isStreamingBlock,
    hasStartedGenerating: activeBlockHasMeaningfulContent,
  })

  if (!activeBlock) {
    return (
      <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", background: COLORS.bg, overflow: "hidden" }}>
        <TopBar
          title={sidebarTitle ?? session.question}
          session={session}
          backendSessionId={backendId}
          readOnly={readOnly}
          isMainBlockActive
          onRename={(t) => {
            setSession((prev) => ({ ...prev, question: t }))
            if (conversationId && onRenameToSidebar) onRenameToSidebar(conversationId, t)
          }}
          onDelete={() => {
            if (conversationId) {
              openDeleteConfirm(conversationId, sidebarTitle ?? session.question)
            }
          }}
          onOpenMap={() => setMapOpen(true)}
          COLORS={COLORS}
          isDark={isDark}
          showChildHighlights={showChildHighlights}
          onToggleChildHighlights={() => setShowChildHighlights((p) => !p)}
          hasChildHighlights={hasAnyChildHighlights}
        />
        <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textSecondary }}>
            Loading session content...
          </p>
        </div>
      </div>
    )
  }

  /* ════════════ RENDER ════════════ */
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", background: COLORS.bg, overflow: "hidden" }}>
      {/* ── Hidden printable content (main block only) for PDF ── */}
      {activeBlock?.depth === 0 && (
        <div
          ref={printContentRef}
          style={{ position: "absolute", left: -9999, top: 0, width: 1, height: 1, overflow: "hidden" }}
          aria-hidden
        >
          <div style={{ padding: "40px", maxWidth: "720px", fontFamily: FONTS.sans }}>
            <h1 style={{ fontSize: "24px", fontWeight: 600, marginBottom: "16px" }}>{session.question}</h1>
            <h2 style={{ fontSize: "20px", fontWeight: 600, marginBottom: "12px" }}>{activeBlock.title}</h2>
            <BlockContentRenderer
              block={activeBlock}
              childBlocks={getHighlightChildren(session.blocks, activeBlock)}
              temporaryHighlightChildId={
                temporaryHighlightChildId &&
                  getHighlightChildren(session.blocks, activeBlock).some((c) => c.id === temporaryHighlightChildId)
                  ? temporaryHighlightChildId
                  : undefined
              }
              temporaryHighlightFading={temporaryHighlightFading}
            />
          </div>
        </div>
      )}

      {/* ── Block Map overlay ── */}
      {mapOpen && (
        <BlockMap
          session={session}
          onSelectBlock={(id) => { navigate(id); setMapOpen(false) }}
          onClose={() => setMapOpen(false)}
        />
      )}

      {/* ══════════ Header ══════════ */}
      <TopBar
        title={sidebarTitle ?? session.question}
        session={session}
        backendSessionId={backendId}
        readOnly={readOnly}
        isMainBlockActive={activeBlock?.depth === 0}
        onPrintPdf={activeBlock?.depth === 0 ? handlePrint : undefined}
        onRename={(t) => {
          setSession((prev) => ({ ...prev, question: t }))
          if (conversationId && onRenameToSidebar) onRenameToSidebar(conversationId, t)
        }}
        onDelete={() => {
          if (conversationId) {
            openDeleteConfirm(conversationId, sidebarTitle ?? session.question)
          }
        }}
        onOpenMap={() => setMapOpen(true)}
        COLORS={COLORS}
        isDark={isDark}
        showChildHighlights={showChildHighlights}
        onToggleChildHighlights={() => setShowChildHighlights((p) => !p)}
        hasChildHighlights={hasAnyChildHighlights}
      />

      {/* ══════════ Content area with Parent (left) / Child (right) edge buttons ══════════ */}
      <div style={{ flex: 1, minHeight: 0, display: "flex", overflow: "hidden", position: "relative" }}>
        {/* LEFT edge — Parent (absolutely positioned so it doesn't shift content centering) */}
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "56px", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 3 }}>
          <EdgeNavBtn label="←" sublabel="Parent" onClick={navigateToParent} disabled={!hasParent} />
        </div>

        {/* Scrollable body — renders ALL thread siblings in a scrollable view */}
        <div ref={scrollRef} data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowX: "hidden", overflowY: "auto", display: "flex", flexDirection: "column", position: "relative" }}>
          {/* ── Highlight floating toolbar ── */}
          {selectionPopup && (
            <div
              data-highlight-toolbar
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                left: `${selectionPopup.anchorLeft + selectionPopup.anchorWidth / 2}px`,
                top: `${selectionPopup.anchorTop}px`,
                zIndex: 5,
                transform: "translate(-50%, -100%)",
                marginTop: "-10px",
                display: "flex", alignItems: "center", gap: "2px",
                background: isDark ? "rgba(28,28,30,0.78)" : "rgba(255,255,255,0.82)",
                backdropFilter: "blur(24px) saturate(180%)",
                WebkitBackdropFilter: "blur(24px) saturate(180%)",
                border: `0.5px solid ${isDark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.1)"}`,
                borderRadius: "14px", padding: "5px",
                boxShadow: isDark
                  ? "0 12px 40px rgba(0,0,0,0.5), 0 2px 10px rgba(0,0,0,0.35), inset 0 0.5px 0 rgba(255,255,255,0.06)"
                  : "0 12px 40px rgba(0,0,0,0.1), 0 2px 10px rgba(0,0,0,0.05), inset 0 0.5px 0 rgba(255,255,255,0.8)",
                animation: "fpHighlightToolbarIn 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.05) forwards",
              }}
            >
              <ToolbarButton
                label="Chat"
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>}
                onClick={handleHighlightChat}
                COLORS={COLORS}
                isDark={isDark}
              />
              <div style={{ width: "1px", height: "18px", background: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)", flexShrink: 0 }} />
              <ToolbarButton
                label="Ask Why"
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>}
                onClick={handleHighlightAskWhy}
                COLORS={COLORS}
                isDark={isDark}
              />
              <div style={{ width: "1px", height: "18px", background: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)", flexShrink: 0 }} />
              <ToolbarButton
                label="Example"
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21h6" /><path d="M10 21a2 2 0 0 1-1-1.73V17a6 6 0 1 1 6 0v2.27A2 2 0 0 1 14 21" /><line x1="12" y1="7" x2="12" y2="13" /><line x1="9" y1="10" x2="15" y2="10" /></svg>}
                onClick={handleHighlightGiveExample}
                COLORS={COLORS}
                isDark={isDark}
              />
            </div>
          )}

          <div style={{ maxWidth: "720px", width: "100%", minWidth: 0, margin: "0 auto", padding: "28px 40px 180px 40px", flex: 1 }}>
            {backendError && (
              <div style={{ marginBottom: "16px", borderRadius: "10px", border: `1px solid rgba(255,77,79,0.25)`, background: "rgba(255,77,79,0.08)", padding: "10px 12px" }}>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
                  {backendError}
                </p>
              </div>
            )}

            {/* ── Pre-block conversation (from GuidedSessionView before confirm) ── */}
            {preBlockConversationForRender.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "20px", marginBottom: "32px" }}>
                {preBlockConversationForRender.map((msg, i) =>
                  msg.role === "user" ? (
                    <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px", maxWidth: "100%", minWidth: 0 }}>
                      <div style={{ maxWidth: "80%", minWidth: 0, background: COLORS.hover, borderRadius: "18px 18px 4px 18px", padding: "10px 16px", border: `1px solid ${COLORS.border}`, display: "flex", flexDirection: "column", gap: "10px", alignItems: "flex-end", overflow: "hidden" }}>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end", width: "100%", minWidth: 0 }}>
                            {msg.attachments.map((a, j) => (
                              <FileAttachmentCard key={j} file={{ id: `pre-${i}-${j}`, name: a.name, type: a.type, dataUrl: a.url }} COLORS={COLORS} removable={false} />
                            ))}
                          </div>
                        )}
                        <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65, textAlign: "right", width: "100%", wordBreak: "break-word", overflowWrap: "break-word" }}>
                          <Markdownish content={msg.text} variant="chat" />
                        </div>
                      </div>
                      <MessageActionsBar textToCopy={msg.text} showThumbs={false} align="right" />
                    </div>
                  ) : (
                    <div key={i} style={{ display: "flex", gap: "12px" }}>
                      <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: COLORS.accentDim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: "2px" }}>
                        <img src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="" width={16} height={16} style={{ opacity: 0.7 }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "4px" }}>
                        <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65 }}>
                          <Markdownish content={msg.text} variant="chat" />
                        </div>
                        <MessageActionsBar textToCopy={msg.text} showThumbs align="left" sessionId={backendId} messageId={`preblock-${i}`} />
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}

            {/* ── Main and subblock threads: scrollable list. Single block = no click nav. ── */}
            {displayedBlocks.map((block, idx) => {
              const isActive = block.id === activeBlock.id
              const isLast = idx === displayedBlocks.length - 1
              const isSingleBlockView = displayedBlocks.length <= 1
              const showDivider = !isLast && displayedBlocks.length > 1
              const showThinkingCard =
                isActive &&
                isBackendMode &&
                isStreamingBlock &&
                !String(block.content || "").trim()

              return (
                <React.Fragment key={block.id}>
                  <div
                    id={`thread-block-${block.id}`}
                    onClick={() => { if (!isSingleBlockView && !isActive) navigate(block.id) }}
                    style={{
                      cursor: isSingleBlockView ? "default" : (isActive ? "default" : "pointer"),
                      opacity: 1,
                    }}
                  >
                    {/* ── 1. User input (ChatGPT-style: bubble on right) + highlight context (sub-blocks: quoted selection above). ── */}
                    {(block.originQuestion || block.highlightContext || (block.originAttachments && block.originAttachments.length > 0)) && (
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", marginBottom: "16px", gap: "6px", maxWidth: "100%", minWidth: 0 }}>
                        {block.highlightContext && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: "6px",
                              maxWidth: "80%",
                              minWidth: 0,
                              fontFamily: FONTS.sans,
                              fontSize: "13px",
                              color: COLORS.textSecondary,
                              lineHeight: 1.5,
                              textAlign: "left",
                              overflow: "hidden",
                            }}
                          >
                            <span style={{ flexShrink: 0, marginTop: "2px" }} aria-hidden>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.7 }}>
                                <path d="M9 18l6-6-6-6" />
                              </svg>
                            </span>
                            <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", overflowWrap: "break-word", minWidth: 0 }}>
                              &ldquo;{block.highlightContext}&rdquo;
                            </span>
                          </div>
                        )}
                        {(() => {
                          let userInput = getUserInputOnly(block.originQuestion ?? "", block.highlightContext)
                          const hasAttachments = block.originAttachments && block.originAttachments.length > 0
                          // Strip file boilerplate when attachment cards are shown
                          if (hasAttachments && userInput) {
                            userInput = userInput.replace(/\s*\[Attached file:[^\]]*\]/g, "").trim()
                            if (/^See attached files\.?$/.test(userInput)) userInput = ""
                          }
                          if (!userInput && !hasAttachments) return null
                          return (
                            <div style={{
                              maxWidth: "80%",
                              minWidth: 0,
                              background: COLORS.hover,
                              borderRadius: "18px 18px 18px 4px",
                              padding: "10px 16px",
                              border: `1px solid ${COLORS.border}`,
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px",
                              alignItems: "flex-start",
                              overflow: "hidden",
                            }}>
                              {hasAttachments && (
                                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", width: "100%", minWidth: 0 }}>
                                  {block.originAttachments!.map((f) => (
                                    <FileAttachmentCard key={f.id} file={f} COLORS={COLORS} removable={false} />
                                  ))}
                                </div>
                              )}
                              {userInput && (
                                <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textPrimary, margin: 0, lineHeight: 1.6, width: "100%", textAlign: "left", wordBreak: "break-word", overflowWrap: "break-word" }}>
                                  {userInput}
                                </p>
                              )}
                            </div>
                          )
                        })()}
                        <MessageActionsBar textToCopy={block.originQuestion ?? block.highlightContext ?? ""} showThumbs={false} align="right" />
                      </div>
                    )}

                    {/* ── 2. Thinking/reasoning collapsible (like ChatGPT) ── */}
                    {block.thinking && !showThinkingCard && (
                      <ThinkingDropdown thinking={block.thinking} model={block.model} />
                    )}

                    {/* ── 3. Block header: #/#, depth, model only (no duplicate title) ── */}
                    <div style={{ marginBottom: "16px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        {isMainBlockContent(block) && (
                          <>
                            <span
                              style={{
                                fontFamily: FONTS.sans,
                                fontSize: "10px",
                                fontWeight: 600,
                                color: COLORS.accent,
                                background: COLORS.accentDim,
                                padding: "2px 8px",
                                borderRadius: "4px",
                              }}
                            >
                              Main block
                            </span>
                            {block.explanationDepth && ["Short", "Medium", "Long"].includes(block.explanationDepth) && (
                              <span
                                style={{
                                  fontFamily: FONTS.sans,
                                  fontSize: "10px",
                                  fontWeight: 600,
                                  color: COLORS.textSecondary,
                                  background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
                                  padding: "2px 8px",
                                  borderRadius: "4px",
                                }}
                              >
                                {block.explanationDepth}
                              </span>
                            )}
                          </>
                        )}
                        {!isSingleBlockView && displayedBlocks.length > 1 && (
                          <span
                            style={{
                              fontFamily: FONTS.mono,
                              fontSize: "10px",
                              fontWeight: 600,
                              color: isActive ? COLORS.accent : COLORS.textTertiary,
                              background: isActive ? COLORS.accentDim : (isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"),
                              padding: "2px 8px",
                              borderRadius: "4px",
                            }}
                          >
                            {idx + 1}/{displayedBlocks.length}
                          </span>
                        )}
                        <span
                          style={{
                            fontFamily: FONTS.mono,
                            fontSize: "11px",
                            fontWeight: 600,
                            color: COLORS.textSecondary,
                            background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
                            padding: "3px 10px",
                            borderRadius: "5px",
                          }}
                        >
                          D{block.depth}
                        </span>
                        {block.model && (
                          <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginLeft: "auto" }}>
                            {block.model}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* ── 4. Block content (textbook for main blocks, interleaved for sub-blocks) ── */}
                    <div
                      data-block-content={block.id}
                      style={{ marginBottom: "16px", minWidth: 0, overflow: "hidden" }}
                    >
                      <PendingGraphConversionProvider value={pendingGraphConversion}>
                      {showThinkingCard && (
                        <AgentThinkingStatus phase={activeThinkingPhase} />
                      )}
                      {!showThinkingCard && (block.depth === 0 ? (
                        <>
                          <TextbookRenderer
                            block={block.id === activeBlock.id ? { ...block, content: streamingDisplayContent } : block}
                            childBlocks={getHighlightChildren(session.blocks, block)}
                            onNavigateToChild={navigate}
                            onBlockAction={isBackendMode && backendId ? executeBlockAction : undefined}
                            showChildHighlights={showChildHighlights}
                            temporaryHighlightChildId={
                              temporaryHighlightChildId &&
                                getHighlightChildren(session.blocks, block).some((c) => c.id === temporaryHighlightChildId)
                                ? temporaryHighlightChildId
                                : undefined
                            }
                            temporaryHighlightFading={temporaryHighlightFading}
                            isStreaming={block.id === activeBlock.id ? isStreamingBlock : false}
                          />
                          {(() => {
                            const auxNodes = block.contentNodes?.filter(
                              (n) => n.type !== "markdown" && n.type !== "media" && n.type !== "tableOfContents"
                            ) || []
                            if (auxNodes.length === 0) return null
                            return (
                              <div style={{ marginTop: "48px", borderTop: "1px solid rgba(128,128,128,0.2)", paddingTop: "32px" }}>
                                <BlockContentRenderer
                                  block={{ ...block, contentNodes: auxNodes }}
                                  variant="view"
                                  childBlocks={getHighlightChildren(session.blocks, block)}
                                  onNavigateToChild={navigate}
                                  onBlockAction={isBackendMode && backendId ? executeBlockAction : undefined}
                                  temporaryHighlightChildId={
                                    temporaryHighlightChildId &&
                                      getHighlightChildren(session.blocks, block).some((c) => c.id === temporaryHighlightChildId)
                                      ? temporaryHighlightChildId
                                      : undefined
                                  }
                                  temporaryHighlightFading={temporaryHighlightFading}
                                  showChildHighlights={showChildHighlights}
                                />
                              </div>
                            )
                          })()}
                        </>
                      ) : (
                        <BlockContentRenderer
                          block={block.id === activeBlock.id ? { ...block, content: streamingDisplayContent } : block}
                          variant="view"
                          childBlocks={getHighlightChildren(session.blocks, block)}
                          onNavigateToChild={navigate}
                          onBlockAction={isBackendMode && backendId ? executeBlockAction : undefined}
                          temporaryHighlightChildId={
                            temporaryHighlightChildId &&
                              getHighlightChildren(session.blocks, block).some((c) => c.id === temporaryHighlightChildId)
                              ? temporaryHighlightChildId
                              : undefined
                          }
                          temporaryHighlightFading={temporaryHighlightFading}
                          showChildHighlights={showChildHighlights}
                          isStreaming={block.id === activeBlock.id ? isStreamingBlock : false}
                        />
                      ))}
                      {block.content && (
                        <MessageActionsBar textToCopy={block.content} showThumbs align="left" sessionId={backendId} blockId={block.id} />
                      )}
                      </PendingGraphConversionProvider>
                    </div>

                    {/* ── 6. Confirm/Edit bar for draft/editable blocks ── */}
                    {isActive && block.isEditable && (
                      <div style={{ display: "flex", gap: "10px", alignItems: "center", padding: "12px 16px", borderRadius: "10px", background: "rgba(196,117,0,0.06)", border: `1px solid rgba(196,117,0,0.15)`, marginBottom: "16px" }}>
                        <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, flex: 1 }}>
                          Does this block look good? Confirm to lock or edit the content.
                        </span>
                        <button
                          onClick={() => handleConfirmBlock(block.id)}
                          style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 600, color: "#000", background: "#81C784", border: "none", borderRadius: "8px", padding: "7px 16px", cursor: "pointer", transition: "all 0.15s" }}
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => handleEditBlock(block.id)}
                          style={{
                            fontFamily: FONTS.sans,
                            fontSize: "12px",
                            fontWeight: 500,
                            color: COLORS.textSecondary,
                            background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
                            border: `1px solid ${COLORS.border}`,
                            borderRadius: "8px",
                            padding: "7px 16px",
                            cursor: "pointer",
                            transition: "all 0.15s",
                          }}
                        >
                          Edit
                        </button>
                      </div>
                    )}

                    {/* Messages array is no longer used for in-block chat.
                   User questions → create new thread/sub blocks.
                   The AI response IS the block content itself. */}
                  </div>
                  {/* Divider between main blocks — like map page header/legend border */}
                  {showDivider && (
                    <div
                      style={{
                        margin: "50px 0",
                        borderBottom: `1px solid ${COLORS.border}`,
                      }}
                      aria-hidden
                    />
                  )}
                </React.Fragment>
              )
            })}

            <div ref={chatEndRef} />
          </div>
        </div>

        {/* RIGHT edge — reserved for floating TOC overlay */}
      </div>

      {/* ── Right-side floating TOC: one per session, magnifier for active section. Hidden when map overlay is open. ── */}
      {tocBlock && tocEntries.length >= 1 && !mapOpen && (
        <SessionFloatingTOC
          blockId={tocBlock.id}
          entries={tocEntries}
          activeEntryId={activeTocEntryId}
          contentScrollRef={scrollRef}
        />
      )}

      <ComponentAnalysisPanel
        isOpen={analysisPanelOpen}
        loading={analysisLoading}
        error={analysisError}
        content={analysisContent}
        componentType={analysisMeta.componentType}
        sourceBlockId={analysisMeta.sourceBlockId}
        action={analysisMeta.action}
        onClose={() => setAnalysisPanelOpen(false)}
        COLORS={COLORS}
      />

      {/* ══════════ Chat input — anchored at bottom ══════════ */}
      {!readOnly && (
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div style={{ pointerEvents: "auto", display: "flex", flexDirection: "column", gap: "6px", alignItems: "stretch" }}>
          {backendError && (
            <p
              style={{
                margin: 0,
                padding: "0 8px",
                fontFamily: FONTS.sans,
                fontSize: "12px",
                color: COLORS.danger,
                textAlign: "left",
              }}
            >
              {backendError}
            </p>
          )}

          <BlockChatInputBar
            value={chatInput}
            onChange={setChatInput}
            onSend={handleInputSend}
            prepareSessionId={backendId}
            disabled={isSendingMessage || isMutating}
            placeholder={highlightQuote ? "Ask about this\u2026" : "Add to thread\u2026 (type + Enter)"}
            model={inputModel}
            onModelChange={setInputModel}
            lengthPreset={effectiveLengthPreset}
            onLengthChange={isSubblockActive ? undefined : setInputLength}
            highlightQuote={highlightQuote}
            onDismissHighlightQuote={() => setHighlightQuote(null)}
            contentTypes={inputContentTypes}
            onContentTypesChange={setInputContentTypes}
            topicHint={activeBlock?.title || activeBlock?.originQuestion}
          />
        </div>
      </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  TopBar — gradient header with block name, map & share
 * ═══════════════════════════════════════════════════════════ */

const SHARE_SOCIAL: { id: string; label: string }[] = [
  { id: "copy", label: "Copy link" },
  { id: "imessage", label: "iMessage" },
  { id: "email", label: "Email" },
  { id: "twitter", label: "X / Twitter" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "reddit", label: "Reddit" },
]
const SHARE_PDF = { id: "pdf", label: "Download as PDF" }

function ShareChannelIcon({ id, copied, COLORS }: { id: string; copied: boolean; COLORS: import("@/context/ThemeContext").ThemeColors }) {
  const color = copied ? "#81C784" : COLORS.iconDefault
  const size = 16
  const svgProps = { width: size, height: size, style: { flexShrink: 0 } as const }
  if (id === "copy") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    )
  }
  if (id === "pdf") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <path d="M16 13H8" />
        <path d="M16 17H8" />
        <path d="M10 9H8" />
      </svg>
    )
  }
  if (id === "email") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 6-10 7L2 6" />
      </svg>
    )
  }
  if (id === "imessage") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
    )
  }
  if (id === "twitter") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill={color}>
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    )
  }
  if (id === "whatsapp") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill={color}>
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.13-.15.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
      </svg>
    )
  }
  if (id === "linkedin") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill={color}>
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    )
  }
  if (id === "reddit") {
    return (
      <svg {...svgProps} viewBox="0 0 24 24" fill={color}>
        <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.842 3.326 0a.33.33 0 0 0 0-.463.33.33 0 0 0-.464 0c-.55.55-1.68.55-2.23 0a.33.33 0 0 0-.462-.094z" />
      </svg>
    )
  }
  return null
}

export interface TopBarProps {
  title: string
  session?: Session
  backendSessionId?: string
  readOnly?: boolean
  isMainBlockActive?: boolean
  onPrintPdf?: () => void
  onRename: (t: string) => void
  onDelete: () => void
  onOpenMap: () => void
  COLORS: import("@/context/ThemeContext").ThemeColors
  isDark?: boolean
  showChildHighlights?: boolean
  onToggleChildHighlights?: () => void
  hasChildHighlights?: boolean
}

export function TopBar({ title, session, backendSessionId, readOnly = false, isMainBlockActive, onPrintPdf, onRename, onDelete, onOpenMap, COLORS, isDark = true, showChildHighlights = false, onToggleChildHighlights, hasChildHighlights = false }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(title)
  const [copied, setCopied] = useState(false)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const editRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const shareRef = useRef<HTMLDivElement>(null)

  /* Sync displayed title when renamed from sidebar or blocks page */
  useEffect(() => {
    setEditValue(title)
  }, [title])

  /* Close menus on outside click */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
      if (shareOpen && shareRef.current && !shareRef.current.contains(e.target as Node)) setShareOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [menuOpen, shareOpen])

  useEffect(() => {
    if (editing) { editRef.current?.focus(); editRef.current?.select() }
  }, [editing])

  useEffect(() => {
    setShareUrl(null)
    setShareError(null)
  }, [backendSessionId, session?.id])

  const confirmRename = () => {
    if (editValue.trim() && editValue.trim() !== title) onRename(editValue.trim())
    setEditing(false)
    setMenuOpen(false)
  }

  const fallbackShareUrl = useCallback(() => {
    if (session) {
      const json = JSON.stringify(session)
      const payload = btoa(unescape(encodeURIComponent(json)))
      return `${typeof window !== "undefined" ? window.location.origin : ""}/app?session=${encodeURIComponent(payload)}`
    }
    return typeof window !== "undefined" ? window.location.href : ""
  }, [session])

  const resolveShareUrl = useCallback(async () => {
    if (!backendSessionId) return fallbackShareUrl()
    if (shareUrl) return shareUrl
    const created = await createSessionShareLink(backendSessionId)
    setShareUrl(created.shareUrl)
    trackFrontendEvent({
      name: "session.share_link_created",
      surface: "session_topbar",
      pagePath: "/app",
      sessionId: backendSessionId,
      outcome: "success",
    })
    return created.shareUrl
  }, [backendSessionId, fallbackShareUrl, shareUrl])

  const handleShare = async (id: string) => {
    setShareError(null)
    if (id === "copy") {
      try {
        const nextShareUrl = await resolveShareUrl()
        await navigator.clipboard.writeText(nextShareUrl)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
        trackFrontendEvent({
          name: "session.share_link_copied",
          surface: "session_topbar",
          pagePath: "/app",
          sessionId: backendSessionId || session?.id,
          outcome: "success",
        })
      } catch (error) {
        const mapped = toUserFacingError(error, {
          context: "share_link",
          fallback: "Could not create a share link right now. Please try again.",
        })
        logHiddenError("session.share.copy", error, {
          template_id: mapped.templateId,
          raw_message: mapped.rawMessage,
          session_id: backendSessionId,
        })
        setShareError(mapped.message)
      }
      return
    }
    if (id === "pdf") {
      onPrintPdf?.()
      setShareOpen(false)
      return
    }
    let nextShareUrl = ""
    try {
      nextShareUrl = await resolveShareUrl()
    } catch (error) {
      const mapped = toUserFacingError(error, {
        context: "share_link",
        fallback: "Could not create a share link right now. Please try again.",
      })
      logHiddenError("session.share.open", error, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
        session_id: backendSessionId,
      })
      setShareError(mapped.message)
      return
    }
    const url = encodeURIComponent(nextShareUrl)
    const text = encodeURIComponent(`Check out "${title}" on First Principle AI`)
    const links: Record<string, string> = {
      email: `mailto:?subject=${text}&body=${url}`,
      imessage: `sms:?body=${text}%20${url}`,
      twitter: `https://twitter.com/intent/tweet?url=${url}&text=${text}`,
      whatsapp: `https://wa.me/?text=${text}%20${url}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
      reddit: `https://www.reddit.com/submit?url=${url}`,
    }
    const link = links[id]
    if (link) window.open(link, "_blank", "noopener,noreferrer")
    setShareOpen(false)
  }

  /* Gradient: lighter at bottom so bottom edge is more visible (dark + light mode) */
  const topBarGradient = isDark
    ? "linear-gradient(180deg, transparent 0%, rgba(255, 255, 255, 0.02) 50%, rgba(255, 255, 255, 0.08) 100%)"
    : "linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.02) 50%, rgba(0, 0, 0, 0.06) 100%)"

  return (
    <header
      style={{
        position: "relative",
        height: "60px",
        flexShrink: 0,
        background: topBarGradient,
        display: "flex",
        alignItems: "center",
        padding: "0 20px",
        zIndex: 20,
      }}
    >
      {/* Left: Block name with dropdown */}
      <div ref={menuRef} style={{ position: "relative", display: "flex", alignItems: "center", gap: "6px", flex: 1, minWidth: 0 }}>
        {editing && !readOnly ? (
          <input
            ref={editRef}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={confirmRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") confirmRename()
              if (e.key === "Escape") { setEditing(false); setMenuOpen(false) }
            }}
            style={{
              fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600,
              color: COLORS.textPrimary,
              background: COLORS.hover, border: `1px solid ${COLORS.borderLight}`,
              borderRadius: "6px", padding: "6px 12px", outline: "none",
              maxWidth: "320px", width: "100%",
            }}
          />
        ) : (
          <button
            onClick={() => {
              if (!readOnly) setMenuOpen((p) => !p)
            }}
            style={{
              display: "flex", alignItems: "center", gap: "6px",
              background: "none", border: "none", cursor: readOnly ? "default" : "pointer",
              padding: "4px 8px", borderRadius: "6px",
              maxWidth: "400px",
              transition: "background 0.15s",
            }}
            onMouseEnter={(e) => {
              if (!readOnly) e.currentTarget.style.background = COLORS.hover
            }}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <span style={{
              fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600,
              color: COLORS.textPrimary,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {title}
            </span>
            {!readOnly && (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <polyline points="6 9 12 15 18 9" />
              </svg>
            )}
          </button>
        )}

        {/* Dropdown menu */}
        {menuOpen && !editing && !readOnly && (
          <div style={{
            position: "absolute", top: "calc(100% + 4px)", left: 0,
            background: COLORS.modalBg, border: `1px solid ${COLORS.borderLight}`,
            borderRadius: "10px", padding: "4px", minWidth: "160px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.4)", zIndex: 50,
          }}>
            {[
              { label: "Rename", action: () => { setEditing(true); setEditValue(title) }, icon: <EditIcon size={14} /> },
              { label: "Delete", action: onDelete, danger: true, icon: <TrashIcon size={14} /> },
            ].map((item) => (
              <button
                key={item.label}
                onClick={item.action}
                style={{
                  display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left",
                  fontFamily: FONTS.sans, fontSize: "13px",
                  color: "danger" in item && item.danger ? COLORS.danger : COLORS.textSecondary,
                  background: "transparent", border: "none", borderRadius: "6px",
                  padding: "8px 12px", cursor: "pointer", transition: "background 0.1s", outline: "none",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right: Highlights toggle + Map + Share */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
        {hasChildHighlights && onToggleChildHighlights && (
          <HighlightsToggleButton active={showChildHighlights} onClick={onToggleChildHighlights} COLORS={COLORS} isDark={isDark} />
        )}
        <MapButton onClick={onOpenMap} />

        {/* Share button */}
        {!readOnly && (
        <div ref={shareRef} style={{ position: "relative" }}>
          <ShareButton onClick={() => setShareOpen((p) => !p)} COLORS={COLORS} />

          {/* Share popup */}
          {shareOpen && (
            <div style={{
              position: "absolute", top: "calc(100% + 8px)", right: 0,
              background: COLORS.modalBg, border: `1px solid ${COLORS.borderLight}`,
              borderRadius: "14px", padding: "8px", minWidth: "220px",
              boxShadow: "0 12px 48px rgba(0,0,0,0.5)", zIndex: 50,
            }}>
              <p style={{ fontFamily: FONTS.sans, fontSize: "11px", fontWeight: 600, color: COLORS.textTertiary, margin: "4px 8px 8px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Share & Export
              </p>
              {SHARE_SOCIAL.map((ch) => {
                const label = ch.id === "copy" && copied ? "Copied!" : ch.label
                return (
                  <button
                    key={ch.id}
                    onClick={() => { void handleShare(ch.id) }}
                    style={{
                      display: "flex", alignItems: "center", gap: "10px", width: "100%",
                      fontFamily: FONTS.sans, fontSize: "13px",
                      color: ch.id === "copy" && copied ? "#81C784" : COLORS.textSecondary,
                      background: "transparent", border: "none", borderRadius: "8px",
                      padding: "8px 10px", cursor: "pointer", transition: "background 0.1s", outline: "none",
                      textAlign: "left",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <ShareChannelIcon id={ch.id} copied={ch.id === "copy" && copied} COLORS={COLORS} />
                    {label}
                  </button>
                )
              })}
              {shareError ? (
                <p style={{ margin: "6px 8px 2px", color: COLORS.danger, fontSize: "12px", fontFamily: FONTS.sans }}>
                  {shareError}
                </p>
              ) : null}
              {isMainBlockActive && (
                <>
                  <div style={{ height: 1, background: COLORS.border, margin: "6px 0" }} />
                  <button
                    onClick={() => { void handleShare(SHARE_PDF.id) }}
                    style={{
                      display: "flex", alignItems: "center", gap: "10px", width: "100%",
                      fontFamily: FONTS.sans, fontSize: "13px",
                      color: COLORS.textSecondary,
                      background: "transparent", border: "none", borderRadius: "8px",
                      padding: "8px 10px", cursor: "pointer", transition: "background 0.1s", outline: "none",
                      textAlign: "left",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <ShareChannelIcon id={SHARE_PDF.id} copied={false} COLORS={COLORS} />
                    {SHARE_PDF.label}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        )}
      </div>
    </header>
  )
}

function HighlightsToggleButton({ active, onClick, COLORS, isDark }: {
  active: boolean; onClick: () => void; COLORS: import("@/context/ThemeContext").ThemeColors; isDark: boolean
}) {
  const [h, setH] = useState(false)
  const trackW = 32
  const trackH = 16
  const knobSize = 12
  const knobOffset = active ? trackW - knobSize - 2 : 2
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      title={active ? "Hide highlight markers" : "Show highlight markers"}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "7px",
        fontFamily: FONTS.sans,
        fontSize: "12px",
        fontWeight: 500,
        color: active ? COLORS.accent : (h ? COLORS.textPrimary : COLORS.textSecondary),
        background: "none",
        border: "none",
        borderRadius: "8px",
        padding: "5px 10px",
        cursor: "pointer",
        transition: "color 0.15s ease",
        outline: "none",
        flexShrink: 0,
        letterSpacing: "0.02em",
      }}
    >
      Highlights
      {/* Toggle track */}
      <span style={{
        position: "relative",
        display: "inline-block",
        width: trackW,
        height: trackH,
        borderRadius: trackH / 2,
        background: active
          ? (isDark ? "rgba(196,117,0,0.5)" : "rgba(196,117,0,0.4)")
          : (isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)"),
        transition: "background 0.2s ease",
        flexShrink: 0,
      }}>
        {/* Toggle knob */}
        <span style={{
          position: "absolute",
          top: 2,
          left: knobOffset,
          width: knobSize,
          height: knobSize,
          borderRadius: "50%",
          background: active ? COLORS.accent : (isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.35)"),
          transition: "left 0.2s ease, background 0.2s ease",
          boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
        }} />
      </span>
    </button>
  )
}

function ShareButton({ onClick, COLORS }: { onClick: () => void; COLORS: import("@/context/ThemeContext").ThemeColors }) {
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [h, setH] = useState(false)
  const [pressed, setPressed] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => { setH(false); setPressed(false) }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      title="Share & Export"
      data-exp1-icon-btn={exp1.active ? "" : undefined}
      style={{
        ...neuBtnStyle(isDark, h, pressed, exp1.active),
        color: exp1.active
          ? (h ? "rgba(212,168,83,0.9)" : COLORS.textSecondary)
          : (h ? COLORS.textPrimary : COLORS.textSecondary),
        background: exp1.active
          ? (h ? "rgba(212,168,83,0.08)" : "rgba(255,255,255,0.03)")
          : isDark
            ? (h ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.03)")
            : (h ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.02)"),
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </svg>
      Share
    </button>
  )
}

/* ── Edge navigation button (Parent) ── */
function EdgeNavBtn({ label, sublabel, onClick, disabled }: { label: string; sublabel: string; onClick: () => void; disabled: boolean }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [h, setH] = useState(false)
  return (
    <button
      onClick={onClick} disabled={disabled}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      title={sublabel}
      data-exp1-icon-btn={exp1.active ? "" : undefined}
      style={{
        display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
        background: disabled ? "transparent"
          : exp1.active
            ? (h ? "rgba(212,168,83,0.06)" : "rgba(255,255,255,0.02)")
            : h ? (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)") : (isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)"),
        border: `1px solid ${disabled ? "transparent" : exp1.active ? (h ? "rgba(212,168,83,0.15)" : "rgba(255,255,255,0.06)") : h ? COLORS.borderLight : COLORS.border}`,
        borderRadius: exp1.active ? "12px" : "8px", padding: "10px 6px",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.2 : 1,
        transition: exp1.active ? `all 0.5s ${exp1.ease}` : `all 0.15s ${EASE_OUT}`, outline: "none",
      }}
    >
      <span style={{ fontFamily: FONTS.sans, fontSize: "16px", color: h && !disabled ? COLORS.textPrimary : COLORS.textSecondary }}>{label}</span>
      <span style={{ fontFamily: FONTS.sans, fontSize: "9px", color: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.04em" }}>{sublabel}</span>
    </button>
  )
}

/* Shared neumorphic top-bar button style */
function neuBtnStyle(isDark: boolean, hovered: boolean, pressed: boolean, isExp1 = false): React.CSSProperties {
  if (isExp1) {
    const shadowExp1 = hovered
      ? pressed
        ? "inset 1px 1px 4px rgba(0,0,0,0.3), 0 0 12px rgba(212,168,83,0.08)"
        : "0 2px 12px rgba(0,0,0,0.25), 0 0 20px rgba(212,168,83,0.06)"
      : "0 1px 4px rgba(0,0,0,0.15)"
    return {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      fontFamily: FONTS.sans,
      fontSize: "12px",
      fontWeight: 600,
      borderRadius: "12px",
      padding: "7px 14px",
      cursor: "pointer",
      transition: "all 0.5s cubic-bezier(0.22,1,0.36,1)",
      outline: "none",
      flexShrink: 0,
      letterSpacing: "0.02em",
      border: hovered ? "1px solid rgba(212,168,83,0.15)" : "1px solid rgba(255,255,255,0.06)",
      boxShadow: shadowExp1,
      transform: pressed ? "scale(0.95)" : hovered ? "translateY(-1px)" : "none",
      backdropFilter: "blur(20px) saturate(1.4)",
      WebkitBackdropFilter: "blur(20px) saturate(1.4)",
    }
  }
  const shadowLight = hovered
    ? pressed
      ? "inset 2px 2px 4px rgba(0,0,0,0.12), inset -2px -2px 4px rgba(255,255,255,0.05)"
      : "2px 2px 6px rgba(0,0,0,0.15), -1px -1px 4px rgba(255,255,255,0.04)"
    : "1px 1px 3px rgba(0,0,0,0.08), -1px -1px 2px rgba(255,255,255,0.03)"
  const shadowDark = hovered
    ? pressed
      ? "inset 2px 2px 5px rgba(0,0,0,0.4), inset -2px -2px 5px rgba(255,255,255,0.03)"
      : "2px 2px 8px rgba(0,0,0,0.35), -1px -1px 4px rgba(255,255,255,0.05)"
    : "1px 1px 4px rgba(0,0,0,0.2), -1px -1px 3px rgba(255,255,255,0.03)"
  return {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontFamily: FONTS.sans,
    fontSize: "12px",
    fontWeight: 600,
    borderRadius: "10px",
    padding: "7px 14px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    outline: "none",
    flexShrink: 0,
    letterSpacing: "0.02em",
    border: "none",
    boxShadow: isDark ? shadowDark : shadowLight,
    transform: pressed ? "scale(0.97)" : hovered ? "translateY(-1px)" : "none",
  }
}

function MapButton({ onClick }: { onClick: () => void }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [h, setH] = useState(false)
  const [pressed, setPressed] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => { setH(false); setPressed(false) }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      title="Open Block Map"
      data-exp1-icon-btn={exp1.active ? "" : undefined}
      style={{
        ...neuBtnStyle(isDark, h, pressed, exp1.active),
        color: exp1.active
          ? (h ? "rgba(212,168,83,0.9)" : COLORS.textSecondary)
          : (h ? COLORS.textPrimary : COLORS.textSecondary),
        background: exp1.active
          ? (h ? "rgba(212,168,83,0.08)" : "rgba(255,255,255,0.03)")
          : isDark
            ? (h ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.03)")
            : (h ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.02)"),
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" />
        <rect x="14" y="3" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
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

const LENGTH_OPTIONS = [
  { id: "short" as const, label: "Short" },
  { id: "medium" as const, label: "Medium" },
  { id: "long" as const, label: "Long" },
]

interface BlockChatInputBarProps {
  value: string
  onChange: (v: string) => void
  /** Called with text and attachments when user sends */
  onSend: (
    text: string,
    files: AttachedFile[],
    webSearch?: boolean,
    prepared?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ) => boolean | Promise<boolean>
  prepareSessionId?: string | null
  disabled?: boolean
  placeholder?: string
  model?: ModelOptionId
  onModelChange?: (v: ModelOptionId) => void
  lengthPreset?: "short" | "medium" | "long"
  onLengthChange?: (v: "short" | "medium" | "long") => void
  /** When true, show a green Confirm button (e.g. for block confirmation gate) */
  showConfirmButton?: boolean
  onConfirm?: () => void
  /** Highlight quote chip — shows quoted text attached from toolbar highlight */
  highlightQuote?: { text: string } | null
  onDismissHighlightQuote?: () => void
  /** Content type picker */
  contentTypes?: string[]
  onContentTypesChange?: (ids: string[]) => void
  /** Topic hint for auto-prompt when user sends with content types but no text */
  topicHint?: string
}

export function BlockChatInputBar({
  value,
  onChange,
  onSend,
  prepareSessionId,
  disabled,
  placeholder,
  model,
  onModelChange,
  lengthPreset,
  onLengthChange,
  showConfirmButton,
  onConfirm,
  highlightQuote,
  onDismissHighlightQuote,
  contentTypes: contentTypesProp,
  onContentTypesChange,
  topicHint,
}: BlockChatInputBarProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [focused, setFocused] = useState(false)
  const [sendHover, setSendHover] = useState(false)
  const [attachHover, setAttachHover] = useState(false)
  const [globeHover, setGlobeHover] = useState(false)
  const [micHover, setMicHover] = useState(false)
  const [webSearch, setWebSearch] = useState(true)
  const contentTypes = contentTypesProp ?? []
  const pickerKeyRef = useRef<ContentTypePickerKeyHandler | null>(null)

  /* Detect @mention trigger in input text (e.g. "@graph" → triggerSearch="graph") */
  const atMention = useMemo(() => {
    const match = value.match(/@(\w*)$/)
    return match ? { search: match[1], fullMatch: match[0] } : null
  }, [value])

  const handleTriggerConsumed = useCallback(() => {
    if (atMention) {
      onChange(value.slice(0, value.length - atMention.fullMatch.length).trimEnd())
    }
  }, [atMention, value, onChange])

  const {
    attachments,
    addFiles,
    removeAttachment,
    retryAttachment,
    clearAttachments,
    isPreparing,
    hasFailed,
    canSend,
    preparedUploadIds,
    preparedBundleId,
  } = usePreparedAttachments({ sessionId: prepareSessionId })
  const fileRef = useRef<HTMLInputElement>(null)
  const { textareaRef, handleChange: handleInputChange, inputHeight } = useAutoResize(onChange, value)

  /* Typewriter placeholder — pauses when input has value or is focused */
  const typedText = useTypewriter(!!value || focused)

  /* Speech recognition — append transcript to current value */
  const onTranscript = useCallback(
    (text: string) => onChange(value + text),
    [value, onChange],
  )
  const mic = useSpeechRecognition(onTranscript)

  const hasContentTypes = contentTypes.length > 0
  const hasInput = value.length > 0 || attachments.length > 0 || !!highlightQuote || hasContentTypes
  const lit = hasInput && sendHover

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files?.length) return
    await addFiles(Array.from(files))
    e.target.value = ""
  }, [addFiles])

  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items?.length) return
    const files: File[] = []
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (files.length === 0) return
    e.preventDefault()
    await addFiles(files)
  }, [addFiles])

  const doSend = useCallback(async () => {
    const text = value.trim()
    if (!text && attachments.length === 0 && !highlightQuote && !hasContentTypes) return
    if (!canSend) return
    // Auto-generate prompt when user selected content types but typed nothing (now handled by backend)
    const sendText = text || ""
    const didSend = await onSend(sendText, attachments, webSearch, {
      preparedUploadIds: preparedUploadIds.length ? preparedUploadIds : undefined,
      preparedBundleId,
    })
    if (!didSend) return
    onChange("")
    clearAttachments()
  }, [value, attachments, onSend, onChange, webSearch, highlightQuote, hasContentTypes, contentTypes, topicHint, canSend, preparedUploadIds, preparedBundleId, clearAttachments])

  const bg = exp1.active ? "rgba(18,18,24,0.6)" : isDark ? "#0A0A0A" : "#F8F8F8"
  const border = exp1.active ? "rgba(255,255,255,0.08)" : isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.18)"
  const borderFocused = exp1.active ? "rgba(212,168,83,0.3)" : isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.3)"
  const borderHover = exp1.active ? "rgba(255,255,255,0.12)" : isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.25)"
  const bgHover = exp1.active ? "rgba(22,22,30,0.7)" : isDark ? "#0E0E0E" : "#F0F0F0"

  const effectiveBorder = focused ? borderFocused : border

  return (
    <div
      style={{
        width: "720px",
        maxWidth: "85vw",
        minWidth: 0,
        boxSizing: "border-box",
        background: focused ? bgHover : bg,
        border: `1px solid ${effectiveBorder}`,
        borderRadius: exp1.active ? "28px" : "24px",
        display: "flex",
        flexDirection: "column",
        padding: exp1.active ? "20px 26px" : "18px 24px",
        gap: "12px",
        transition: exp1.active
          ? `border-color 0.5s ${exp1.ease}, background 0.5s ${exp1.ease}, box-shadow 0.5s ${exp1.ease}`
          : "border-color 0.3s, background 0.3s",
        opacity: disabled ? 0.5 : 1,
        boxShadow: exp1.active
          ? (focused
            ? "0 0 0 1px rgba(212,168,83,0.12), 0 8px 32px rgba(0,0,0,0.3)"
            : exp1.shadow)
          : isDark ? "none" : "0 2px 12px rgba(0,0,0,0.08)",
        ...(exp1.active ? {
          backdropFilter: exp1.glass,
          WebkitBackdropFilter: exp1.glass,
        } : {}),
      }}
      data-exp1-input={exp1.active ? "" : undefined}
      data-exp1-glow={exp1.active ? "" : undefined}
      onMouseEnter={(e) => {
        if (!focused) {
          e.currentTarget.style.borderColor = borderHover
          e.currentTarget.style.background = bgHover
        }
      }}
      onMouseLeave={(e) => {
        if (!focused) {
          e.currentTarget.style.borderColor = border
          e.currentTarget.style.background = bg
        }
      }}
    >
      {/* Hidden file input */}
      <input ref={fileRef} type="file" multiple accept={FILE_INPUT_ACCEPT} style={{ display: "none" }} onChange={handleFileChange} />

      {/* Highlight quote chip */}
      {highlightQuote && (
        <div style={{
          display: "flex", alignItems: "center", gap: "8px",
          padding: "8px 12px",
          background: isDark ? "rgba(196,117,0,0.10)" : "rgba(196,117,0,0.08)",
          border: `1px solid ${isDark ? "rgba(196,117,0,0.25)" : "rgba(196,117,0,0.2)"}`,
          borderRadius: "10px",
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={COLORS.accent}
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <polyline points="9 10 4 15 9 20" />
            <path d="M20 4v7a4 4 0 0 1-4 4H4" />
          </svg>
          <span style={{
            fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary,
            lineHeight: 1.4, flex: 1,
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            &ldquo;{highlightQuote.text.length > 60
              ? highlightQuote.text.slice(0, 57) + "\u2026"
              : highlightQuote.text}&rdquo;
          </span>
          <button onClick={onDismissHighlightQuote}
            style={{ background: "none", border: "none", padding: "2px",
              cursor: "pointer", display: "flex", color: COLORS.textTertiary, flexShrink: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {/* Attachments row — top-left, horizontal scroll when overflow */}
      {attachments.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            gap: "8px",
            overflowX: "auto",
            overflowY: "hidden",
            maxWidth: "100%",
            paddingBottom: "4px",
            marginBottom: "4px",
          }}
        >
          {attachments.map((f) => (
            <div key={f.id} style={{ flexShrink: 0 }}>
              <FileAttachmentCard
                file={f}
                COLORS={COLORS}
                onRemove={() => removeAttachment(f.id)}
                onRetry={() => void retryAttachment(f.id)}
                removable
              />
            </div>
          ))}
        </div>
      )}
      {hasFailed && (
        <div style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
          One or more attachments failed. Remove or retry before sending.
        </div>
      )}

      {/* Row 1: inline content chips + text input + typewriter placeholder */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", minHeight: `${INPUT_ROW}px`, width: "100%", minWidth: 0 }}>
        <InlineContentChips
          selected={contentTypes}
          onRemove={(id) => { const next = contentTypes.filter((t) => t !== id); onContentTypesChange?.(next); writeStoredContentTypes(next) }}
          isDark={isDark}
        />
        <div style={{ position: "relative", flex: 1, minWidth: "100px", height: `${inputHeight}px`, minHeight: `${INPUT_ROW}px`, overflow: "hidden" }}>
          <textarea
            ref={textareaRef}
            value={value}
            onChange={handleInputChange}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (atMention && pickerKeyRef.current?.handleKeyDown(e.key)) { e.preventDefault(); return }
              if (e.key === "Backspace" && !value && contentTypes.length > 0) {
                e.preventDefault(); const next = contentTypes.slice(0, -1); onContentTypesChange?.(next); writeStoredContentTypes(next); return
              }
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void doSend() }
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            disabled={disabled}
            rows={1}
            aria-label="Message input"
            style={{
              width: "100%",
              maxWidth: "100%",
              boxSizing: "border-box",
              background: "transparent",
              border: "none",
              outline: "none",
              resize: "none",
              fontFamily: FONTS.sans,
              fontSize: "16px",
              fontWeight: 400,
              color: COLORS.textPrimary,
              lineHeight: `${INPUT_ROW}px`,
              height: `${inputHeight}px`,
              maxHeight: `${INPUT_ROW * 2}px`,
              overflowX: "hidden",
              overflowY: "hidden",
              overflowWrap: "break-word",
              wordBreak: "break-word",
              whiteSpace: "pre-wrap",
              padding: 0,
              margin: 0,
              position: "relative",
              zIndex: 1,
            }}
          />
          {/* Typewriter placeholder overlay */}
          {!value && !focused && contentTypes.length === 0 && typedText && (
            <span
              style={{
                position: "absolute",
                left: 0, top: 0,
                height: `${INPUT_ROW}px`,
                lineHeight: `${INPUT_ROW}px`,
                fontFamily: FONTS.sans,
                fontSize: "16px",
                fontWeight: 400,
                color: COLORS.textDimmed,
                pointerEvents: "none",
                whiteSpace: "nowrap",
                overflow: "hidden",
              }}
            >
              {typedText}
              <span
                style={{
                  display: "inline-block",
                  width: "2px",
                  height: "18px",
                  background: COLORS.textDimmed,
                  verticalAlign: "middle",
                  marginLeft: "1px",
                  animation: "cursorBlink 0.8s step-end infinite",
                }}
              />
            </span>
          )}
        </div>
      </div>

      {/* Row 2: action buttons — left/right flex:1 centers model selector */}
      {/* onMouseDown preventDefault keeps focus on textarea when tapping icons */}
      <div
        onMouseDown={(e) => e.preventDefault()}
        style={{ display: "flex", alignItems: "center", height: `${INPUT_ROW}px`, flexShrink: 0 }}
      >
        {/* Left: Attach + @ + Web search */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: 0, justifyContent: "flex-start" }}>
          {/* Attach */}
          <button
            onClick={() => fileRef.current?.click()}
            onMouseEnter={() => setAttachHover(true)}
            onMouseLeave={() => setAttachHover(false)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex" }}
            aria-label="Attach file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={attachHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
          </button>
          {/* @ Content type picker */}
          <ContentTypePicker
            selected={contentTypes}
            onChange={(ids) => { onContentTypesChange?.(ids); writeStoredContentTypes(ids) }}
            isDark={isDark}
            COLORS={COLORS}
            triggerSearch={atMention?.search}
            onTriggerConsumed={handleTriggerConsumed}
            keyHandlerRef={pickerKeyRef}
          />
          {/* Web search toggle */}
          <button
            onClick={() => setWebSearch((p) => !p)}
            onMouseEnter={() => setGlobeHover(true)}
            onMouseLeave={() => setGlobeHover(false)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              width: "30px", height: "30px", borderRadius: "25px",
              background: webSearch
                ? (exp1.active ? "rgba(212,168,83,0.7)" : isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)")
                : "transparent",
              border: webSearch
                ? `1px solid ${exp1.active ? "rgba(212,168,83,0.5)" : COLORS.textPrimary}`
                : "1px solid transparent",
              padding: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : "background 0.2s, border 0.2s",
            }}
            aria-label="Toggle web search"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={webSearch ? (isDark ? "#000" : "#FFF") : globeHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
          </button>
        </div>

        {/* Center: Model selector — flex-shrink so it stays centered */}
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ModelBadge value={model ?? DEFAULT_MODEL_ID} onChange={onModelChange} />
        </div>

        {/* Right: [Length] + Mic + [Confirm] + Send */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: 0, justifyContent: "flex-end" }}>
          {/* Length preset — left of mic, same popup style as model selector */}
          {onLengthChange && (
            <LengthBadge value={lengthPreset ?? "medium"} onChange={onLengthChange} />
          )}
          {/* Mic — wired to useSpeechRecognition */}
          <button
            onClick={mic.toggle}
            onMouseEnter={() => setMicHover(true)}
            onMouseLeave={() => setMicHover(false)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex",
              filter: mic.active
                ? `drop-shadow(0 0 6px ${exp1.active ? "rgba(212,168,83,0.7)" : COLORS.accent})`
                : "none",
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : "filter 0.2s",
            }}
            aria-label={mic.active ? "Stop recording" : "Start voice input"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={mic.active ? COLORS.accent : micHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <rect x="9" y="1" width="6" height="12" rx="3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          </button>
          {/* Confirm — shown when in block confirmation gate */}
          {showConfirmButton && onConfirm && (
            <button
              onClick={onConfirm}
              data-exp1-icon-btn={exp1.active ? "" : undefined}
              style={{
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 600,
                color: exp1.active ? "rgba(18,18,24,0.9)" : "#000",
                background: exp1.active ? "rgba(212,168,83,0.8)" : "#81C784",
                border: exp1.active ? "1px solid rgba(212,168,83,0.3)" : "none",
                borderRadius: exp1.active ? "10px" : "8px",
                padding: "7px 16px",
                cursor: "pointer",
                transition: exp1.active ? `all 0.5s ${exp1.ease}` : "all 0.15s",
              }}
            >
              Confirm
            </button>
          )}
          {/* Send */}
          <button
            onClick={doSend}
            onMouseEnter={() => setSendHover(true)}
            onMouseLeave={() => setSendHover(false)}
            disabled={!hasInput || disabled || !canSend}
            data-exp1-send={exp1.active ? "" : undefined}
            style={{
              width: "32px", height: "32px", borderRadius: "50%",
              background: exp1.active
                ? (hasInput && !disabled && canSend ? "rgba(212,168,83,0.85)" : "rgba(255,255,255,0.15)")
                : (isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)"),
              border: "none", outline: "none", padding: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: hasInput && !disabled && canSend ? "pointer" : "default",
              opacity: hasInput && !disabled && canSend ? 1 : 0.25,
              boxShadow: exp1.active
                ? (hasInput && !disabled && canSend
                  ? "0 0 20px rgba(212,168,83,0.3), 0 0 40px rgba(212,168,83,0.1)"
                  : "none")
                : (lit
                  ? isDark
                    ? "0px 0px 0px 4px rgba(255,255,255,0.5), inset 0px 0px 2px 4px #FFFFFF"
                    : "0px 0px 0px 4px rgba(0,0,0,0.3), inset 0px 0px 2px 4px rgba(0,0,0,0.6)"
                  : hasInput
                    ? isDark
                      ? "0px 0px 0px 4px rgba(255,255,255,0.25), inset 0px 0px 2px 3px rgba(255,255,255,0.8)"
                      : "0px 0px 0px 4px rgba(0,0,0,0.15), inset 0px 0px 2px 3px rgba(0,0,0,0.4)"
                    : "none"),
              transition: exp1.active ? `all 0.4s ${exp1.ease}` : "opacity 0.2s, box-shadow 0.2s",
              flexShrink: 0,
            }}
            aria-label="Send message"
          >
            <img src={isDark ? (lit ? "/assets/send_white.svg" : "/assets/send_black.svg") : (lit ? "/assets/send_black.svg" : "/assets/send_white.svg")} alt="" width={12} height={16} style={{ display: "block", transition: "opacity 0.2s" }} />
          </button>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
       *  ThinkingDropdown — Collapsible AI reasoning section
       *  Shows the model's thinking/reasoning process like ChatGPT.
       * ═══════════════════════════════════════════════════════════ */

export function ThinkingDropdown({ thinking, model }: { thinking: string; model?: string }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [open, setOpen] = useState(false)

  return (
    <div style={{ marginBottom: "14px" }}>
      <button
        onClick={() => setOpen((p) => !p)}
        style={{
          display: "flex", alignItems: "center", gap: "8px",
          background: "none", border: "none", cursor: "pointer",
          padding: "6px 0", outline: "none",
        }}
      >
        {/* Chevron */}
        <svg
          width="12" height="12" viewBox="0 0 24 24" fill="none"
          stroke={COLORS.textTertiary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
          style={{ transition: "transform 0.2s", transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
        <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, fontWeight: 500 }}>
          {open ? "Hide thinking" : "Show thinking"}
        </span>
        {model && (
          <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, opacity: 0.6 }}>
            · {model}
          </span>
        )}
      </button>

      {open && (
        <div style={{
          marginTop: "4px",
          padding: "12px 16px",
          borderRadius: "10px",
          background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
          borderLeft: `2px solid ${COLORS.border}`,
        }}>
          <p style={{
            fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textMuted,
            margin: 0, lineHeight: 1.65, whiteSpace: "pre-wrap",
            fontStyle: "italic",
          }}>
            {thinking}
          </p>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  ModelBadge — Clickable model selector in the input bar
 * ═══════════════════════════════════════════════════════════ */

export function LengthBadge({ value, onChange }: { value: "short" | "medium" | "long"; onChange: (v: "short" | "medium" | "long") => void }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])
  const label = LENGTH_OPTIONS.find((o) => o.id === value)?.label ?? "Medium"
  return (
    <div
      ref={ref}
      style={{ position: "relative" }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setOpen((p) => !p)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        data-exp1-icon-btn={exp1.active ? "" : undefined}
        style={{
          fontFamily: FONTS.mono, fontSize: "11px", fontWeight: 500,
          color: exp1.active
            ? (hover ? "rgba(212,168,83,0.9)" : COLORS.textSecondary)
            : (hover ? COLORS.textPrimary : COLORS.textSecondary),
          background: hover
            ? (exp1.active ? "rgba(212,168,83,0.06)" : isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)")
            : "transparent",
          border: `1px solid ${hover ? (exp1.active ? "rgba(212,168,83,0.15)" : COLORS.borderLight) : "transparent"}`,
          borderRadius: exp1.active ? "8px" : "6px", padding: "4px 10px",
          cursor: "pointer", transition: exp1.active ? `all 0.5s ${exp1.ease}` : "all 0.15s", outline: "none",
          whiteSpace: "nowrap",
        }}
      >
        {label} ▾
      </button>
      {open && (
        <div
          data-exp1-popup={exp1.active ? "" : undefined}
          style={{
            position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)",
            background: exp1.active ? "rgba(18,18,24,0.85)" : COLORS.bg,
            border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.borderLight}`,
            borderRadius: exp1.active ? "14px" : "10px", padding: "4px", minWidth: "100px",
            boxShadow: exp1.active ? "0 8px 32px rgba(0,0,0,0.5), 0 0 1px rgba(212,168,83,0.1)" : "0 8px 32px rgba(0,0,0,0.5)",
            zIndex: 50,
            ...(exp1.active ? { backdropFilter: exp1.glass, WebkitBackdropFilter: exp1.glass } : {}),
          }}
        >
          {LENGTH_OPTIONS.map((o) => (
            <button
              key={o.id}
              onClick={() => { onChange(o.id); setOpen(false) }}
              style={{
                display: "block", width: "100%", textAlign: "left",
                fontFamily: FONTS.mono, fontSize: "12px",
                color: o.id === value
                  ? (exp1.active ? "rgba(212,168,83,0.9)" : COLORS.accent)
                  : COLORS.textSecondary,
                background: o.id === value
                  ? (exp1.active ? "rgba(212,168,83,0.08)" : COLORS.accentDim)
                  : "transparent",
                border: "none", borderRadius: exp1.active ? "8px" : "6px", padding: "7px 12px",
                cursor: "pointer", transition: exp1.active ? `all 0.3s ${exp1.ease}` : "background 0.1s", outline: "none",
              }}
              onMouseEnter={(e) => { if (o.id !== value) e.currentTarget.style.background = exp1.active ? "rgba(212,168,83,0.04)" : isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)" }}
              onMouseLeave={(e) => { if (o.id !== value) e.currentTarget.style.background = "transparent" }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ModelBadge({ value, onChange }: { value: ModelOptionId; onChange?: (v: ModelOptionId) => void }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = MODEL_OPTIONS.find((option) => option.id === value) ?? MODEL_OPTIONS[0]
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  return (
    <div
      ref={ref}
      style={{ position: "relative" }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setOpen((p) => !p)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        data-exp1-icon-btn={exp1.active ? "" : undefined}
        style={{
          fontFamily: FONTS.mono, fontSize: "11px", fontWeight: 500,
          color: exp1.active
            ? (hover ? "rgba(212,168,83,0.9)" : COLORS.textSecondary)
            : (hover ? COLORS.textPrimary : COLORS.textSecondary),
          background: hover
            ? (exp1.active ? "rgba(212,168,83,0.06)" : isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)")
            : "transparent",
          border: `1px solid ${hover ? (exp1.active ? "rgba(212,168,83,0.15)" : COLORS.borderLight) : "transparent"}`,
          borderRadius: exp1.active ? "8px" : "6px", padding: "4px 10px",
          cursor: "pointer", transition: exp1.active ? `all 0.5s ${exp1.ease}` : "all 0.15s", outline: "none",
          whiteSpace: "nowrap",
        }}
      >
        {selected.label} ▾
      </button>

      {open && (
        <div
          data-exp1-popup={exp1.active ? "" : undefined}
          style={{
            position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)",
            background: exp1.active ? "rgba(18,18,24,0.85)" : COLORS.bg,
            border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.borderLight}`,
            borderRadius: exp1.active ? "14px" : "10px", padding: "4px", minWidth: "160px",
            boxShadow: exp1.active ? "0 8px 32px rgba(0,0,0,0.5), 0 0 1px rgba(212,168,83,0.1)" : "0 8px 32px rgba(0,0,0,0.5)",
            zIndex: 50,
            ...(exp1.active ? { backdropFilter: exp1.glass, WebkitBackdropFilter: exp1.glass } : {}),
          }}
        >
          {MODEL_OPTIONS.map((m) => {
            const isSelected = m.id === value
            const isUnsupported = !m.enabled
            const canSelect = !!onChange && !isUnsupported
            const optionLabel = isUnsupported ? `${m.label} (Coming soon)` : m.label
            return (
              <button
                key={m.id}
                onClick={() => {
                  if (!canSelect || !onChange) return
                  onChange(m.id)
                  setOpen(false)
                }}
                aria-disabled={!canSelect}
                title={isUnsupported ? "Coming soon" : undefined}
                style={{
                  display: "block", width: "100%", textAlign: "left",
                  fontFamily: FONTS.mono, fontSize: "12px",
                  color: isSelected
                    ? (exp1.active ? "rgba(212,168,83,0.9)" : COLORS.accent)
                    : isUnsupported ? COLORS.textTertiary : COLORS.textSecondary,
                  background: isSelected
                    ? (exp1.active ? "rgba(212,168,83,0.08)" : COLORS.accentDim)
                    : "transparent",
                  border: "none", borderRadius: exp1.active ? "8px" : "6px", padding: "7px 12px",
                  cursor: canSelect ? "pointer" : "not-allowed",
                  transition: exp1.active ? `all 0.3s ${exp1.ease}` : "background 0.1s",
                  outline: "none",
                  opacity: isUnsupported ? 0.55 : 1,
                }}
                onMouseEnter={(e) => { if (!isSelected && canSelect) e.currentTarget.style.background = exp1.active ? "rgba(212,168,83,0.04)" : isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)" }}
                onMouseLeave={(e) => { if (!isSelected && canSelect) e.currentTarget.style.background = "transparent" }}
              >
                {optionLabel}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
