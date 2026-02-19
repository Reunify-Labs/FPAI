"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import { useChat } from "@/context/ChatContext"
import type { Conversation } from "@/types/chat"
import type { Session } from "@/types/block"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useLogoFilter, useIsDark } from "@/context/ThemeContext"
import { Markdownish } from "@/components/ui/RichText"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { continueBackendSession, startBackendSession } from "@/lib/api"
import { consumeLandingBootstrapQuestion } from "@/lib/landingBootstrap"
import { attachedToMessageFormat } from "@/lib/attachFiles"
import type { AttachedFile } from "@/types/file"
import { BlockChatInputBar } from "./SessionView"
import { MessageActionsBar } from "@/components/ui/MessageActionsBar"
import { useAuth } from "@/context/AuthContext"

/* pre-block state machine:
   idle → (optional clarification) → generating_block → navigate to SessionView
 */
type PreBlockStep =
  | "idle"
  | "clarification"
  | "generating_block"

/* Timeline items shown during the guided flow (before navigation) */
type TimelineItem =
  | { id: string; type: "user"; text: string; attachments?: { name: string; url: string; type: string }[] }
  | { id: string; type: "thinking"; label?: string }
  | { id: string; type: "response"; subtype: "clarification"; text: string }

function looksLikeMainBlockContent(text: string): boolean {
  const normalized = text.trim()
  if (!normalized) return false
  if (normalized.length < 600) return false

  const hasMarkdownSection = /(^|\n)\s{0,3}##\s+section\s+[a-z0-9]/i.test(normalized)
  const hasPlainSection = /(^|\n)\s{0,3}section\s+[a-z0-9]\s*:/i.test(normalized)
  const hasConclusion = /(^|\n)\s{0,3}(##\s+)?conclusion\b/i.test(normalized)
  const paragraphCount = normalized.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length

  return paragraphCount >= 4 && (hasMarkdownSection || hasPlainSection || hasConclusion)
}

/* ── ID helper ── */
let _gidCounter = 0
function gid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(++_gidCounter).toString(36)}`
}

/* ═══════════════════════════════════════════════════════════
 *  Sub-block content template.
 *  Used by SessionView when creating sub blocks.
 * ═══════════════════════════════════════════════════════════ */
export function buildSubBlockContent(concept: string, parentTitle: string, depth: number, length: "short" | "medium" | "long" = "medium"): string {
  if (length === "short") {
    return [
      `## ${concept}`,
      "",
      `Brief first-principles explanation of **"${concept}"** in the context of *${parentTitle}*.`,
      "",
      `**Key points:** 1) What it is 2) Why it matters 3) How it connects back.`,
      "",
      `*Sub block at depth ${depth}.*`,
    ].join("\n")
  }
  if (length === "long") {
    return [
      `## ${concept}`,
      "",
      `This is a deeper exploration of **"${concept}"** in the context of *${parentTitle}*.`,
      "",
      `### Section 1: What it is`,
      `A first-principles explanation of ${concept} — what it fundamentally means, stripped of jargon and assumptions.`,
      "",
      `### Section 2: Why it matters`,
      `Understanding ${concept} is critical because it connects directly to how the larger system works. Without it, the higher-level behavior cannot be fully understood.`,
      "",
      `### Section 3: How it connects back`,
      `${concept} feeds into the bigger picture of *${parentTitle}*. Here we trace the relationship and show how this piece fits into the whole.`,
      "",
      `### Section 4: Example / Diagram`,
      `| Aspect | Detail |`,
      `|--------|--------|`,
      `| Applied | Practical application in context |`,
      `| Diagram | *(Placeholder for diagram or table)* |`,
      "",
      `---`,
      `*Sub block at depth ${depth}. Use the local chat to ask questions, or create another Sub Block to go even deeper.*`,
    ].join("\n")
  }
  return [
    `## ${concept}`,
    "",
    `This is a deeper exploration of **"${concept}"** in the context of *${parentTitle}*.`,
    "",
    `### Section 1: What it is`,
    `A first-principles explanation of ${concept} — what it fundamentally means, stripped of jargon and assumptions.`,
    "",
    `### Section 2: Why it matters`,
    `Understanding ${concept} is critical because it connects directly to how the larger system works. Without it, the higher-level behavior cannot be fully understood.`,
    "",
    `### Section 3: How it connects back`,
    `${concept} feeds into the bigger picture of *${parentTitle}*. Here we trace the relationship and show how this piece fits into the whole.`,
    "",
    `---`,
    `*Sub block at depth ${depth}. Use the local chat to ask questions, or create another Sub Block to go even deeper.*`,
  ].join("\n")
}

interface GuidedSessionViewProps {
  /** Pre-filled prompt from landing page (via ?q= query param) */
  initialPrompt?: string | null
  /** Called once the initialPrompt has been consumed */
  onPromptConsumed?: () => void
  /** Called when user confirms block — creates session and navigates */
  onSessionComplete?: (session: Session) => void
}

export function GuidedSessionView({ initialPrompt, onPromptConsumed }: GuidedSessionViewProps) {
  const COLORS = useThemeColors()
  const logoFilter = useLogoFilter()
  const { user, loading, openLoginModal } = useAuth()
  const { dispatch } = useChat()
  const [step, setStep] = useState<PreBlockStep>("idle")
  const [timeline, setTimeline] = useState<TimelineItem[]>([])
  const [inputValue, setInputValue] = useState("")

  /* Collected user inputs for template injection */
  const [userTopic, setUserTopic] = useState("")
  const [userBackground, setUserBackground] = useState("")
  const [userContext, setUserContext] = useState("")
  const [userObjective, setUserObjective] = useState("")
  const [userConstraints, setUserConstraints] = useState("")
  const [lengthPreset, setLengthPreset] = useState<"short" | "medium" | "long">("medium")
  const [backendSessionId, setBackendSessionId] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [stashedFiles, setStashedFiles] = useState<{ name: string; type: string; content: string }[]>([])

  const scrollRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<TimelineItem[]>([])
  const autoSubmittedRef = useRef(false)

  useEffect(() => {
    timelineRef.current = timeline
  }, [timeline])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [timeline.length])

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to create a new learning session.")
    }
  }, [loading, user, openLoginModal])

  const addUserMsg = useCallback((text: string, attachments?: { name: string; url: string; type: string }[]): TimelineItem => {
    const item: TimelineItem = { id: gid("u"), type: "user", text, attachments }
    setTimeline((p) => [...p, item])
    return item
  }, [])

  const addResponse = useCallback((
    subtype: "clarification",
    text: string,
  ) => {
    const item: TimelineItem = { id: gid("r"), type: "response", subtype, text }
    setTimeline((p) => [...p, item])
  }, [])

  /** Navigate to SessionView after block generation succeeds */
  const navigateToSession = useCallback((
    sessionId: string,
    title: string,
    currentTimeline: TimelineItem[],
  ) => {
    const now = new Date().toISOString()
    const trimmedTitle = title.length > 78 ? `${title.slice(0, 75)}…` : title

    /* Build pre-block conversation from timeline (user inputs + AI responses) */
    const preBlockConversation: Session["preBlockConversation"] = currentTimeline
      .filter((t): t is TimelineItem & { type: "user" | "response" } => t.type === "user" || t.type === "response")
      .map((t) =>
        t.type === "user"
          ? { role: "user" as const, text: t.text, attachments: t.attachments }
          : { role: "assistant" as const, text: t.text }
      )

    const conv: Conversation = {
      id: sessionId,
      kind: "block",
      backendSessionId: sessionId,
      title: trimmedTitle,
      createdAt: now,
      updatedAt: now,
      messages: [],
    }
    /* Store preBlockConversation in sessionStorage for BackendBlockSessionView to pick up */
    sessionStorage.setItem(`fp-preblock-${sessionId}`, JSON.stringify(preBlockConversation))
    dispatch({ type: "UPSERT_CONVERSATION", conversation: conv, makeActiveView: `block-${sessionId}` })
  }, [dispatch])

  const generateMainBlock = useCallback(
    (
      question: string,
      background: string,
      context: string,
      objective: string,
      constraints: string,
      filesFromSend?: { name: string; type: string; content: string }[],
      webSearchEnabled = false,
      persistLearnerContext = false,
      existingSessionId?: string,
      topicForBlock?: string,
    ) => {
      setUserBackground(background)
      setUserContext(context)
      setUserObjective(objective)
      setUserConstraints(constraints)
      setStep("generating_block")
      setApiError(null)

      const learnerContext = persistLearnerContext
        ? `Background: ${background}\nWhy learning: ${context}\nObjective: ${objective}\nConstraints: ${constraints}`
        : undefined

      /* Use files from current send, then stashed from idle/clarification, then landing page sessionStorage */
      let filesForApi: { name: string; type: string; content: string }[] | undefined = filesFromSend?.length ? filesFromSend : undefined
      if (!filesForApi?.length && stashedFiles.length > 0) filesForApi = stashedFiles
      if (!filesForApi?.length) {
        try {
          const stashed = sessionStorage.getItem("fp-landing-attachments")
          if (stashed) {
            sessionStorage.removeItem("fp-landing-attachments")
            const parsed = JSON.parse(stashed) as { name: string; type: string; base64?: string }[]
            filesForApi = parsed.filter((f) => f.base64).map((f) => ({ name: f.name, type: f.type, content: f.base64! }))
          }
        } catch {
          /* Ignore */
        }
      }
      setStashedFiles([])

      void (async () => {
        try {
          const run = existingSessionId
            ? await continueBackendSession({
                sessionId: existingSessionId,
                question,
                webSearch: webSearchEnabled,
                files: filesForApi,
              })
            : await startBackendSession({
                question,
                learnerContext,
                webSearch: webSearchEnabled,
                files: filesForApi,
              })

          const responseText = run.blockContent?.trim() || ""
          if (run.responseKind === "clarification") {
            if (looksLikeMainBlockContent(responseText)) {
              const blockTopic = (topicForBlock || userTopic || question).trim() || "Learning session"
              navigateToSession(run.sessionId, blockTopic, timelineRef.current)
              return
            }
            setBackendSessionId(run.sessionId)
            addResponse(
              "clarification",
              responseText || "Could you clarify your request a bit more?",
            )
            setStep("clarification")
            return
          }

          /* Block generated — navigate directly to SessionView */
          const blockTopic = (topicForBlock || userTopic || question).trim() || "Learning session"
          navigateToSession(run.sessionId, blockTopic, timelineRef.current)
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Request failed"
          setApiError(msg)
          setStep("idle")
        }
      })()
    },
    [addResponse, stashedFiles, userTopic, navigateToSession],
  )


  const handleSubmit = useCallback(
    (
      textOverride?: string,
      files?: { name: string; url: string; type: string }[],
      filesFromSend?: { name: string; type: string; content: string }[],
      webSearchEnabled = false,
    ) => {
      const text = (textOverride ?? inputValue).trim()
      if (!text && !filesFromSend?.length) return

      setInputValue("")

      if (step === "idle") {
        addUserMsg(text || "See attached files.", files)
        setUserTopic(text || "Attached files")
        if (filesFromSend?.length) setStashedFiles(filesFromSend)
        generateMainBlock(
          text || "Attached files",
          "Not specified",
          "General learning",
          "Understand the fundamentals",
          `${lengthPreset} length`,
          filesFromSend,
          webSearchEnabled,
          false,
          undefined,
          text || "Attached files",
        )
        return
      }

      if (step === "clarification") {
        addUserMsg(text, files)
        if (filesFromSend?.length) setStashedFiles(filesFromSend)
        generateMainBlock(
          text,
          userBackground || "Not specified",
          userContext || "General learning",
          userObjective || "Understand the fundamentals",
          userConstraints || `${lengthPreset} length`,
          filesFromSend,
          webSearchEnabled,
          false,
          backendSessionId || undefined,
          userTopic || "Learning session",
        )
        return
      }
    },
    [step, inputValue, userTopic, userBackground, userContext, userObjective, userConstraints, lengthPreset, backendSessionId, addUserMsg, generateMainBlock],
  )

  const handleSend = useCallback((text?: string, attachments?: AttachedFile[], webSearchEnabled = false) => {
    if (loading || !user) {
      openLoginModal("Sign in to continue.")
      return
    }

    const msgAttachments = attachments?.length ? attachedToMessageFormat(attachments) : undefined
    const filesForApi = attachments?.length
      ? attachments.map((f) => ({ name: f.name, type: f.type, content: f.base64 ?? "" })).filter((f) => f.content)
      : undefined
    void handleSubmit(text, msgAttachments, filesForApi, webSearchEnabled)
  }, [loading, user, openLoginModal, handleSubmit])

  /* Landing-page handoff: ?q= or session storage bootstrap */
  useEffect(() => {
    const bootQuestion = consumeLandingBootstrapQuestion()
    if (!bootQuestion) return
    void handleSubmit(bootQuestion)
  }, [handleSubmit])

  /* Auto-submit when arriving from landing page with ?q= */
  useEffect(() => {
    if (initialPrompt && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true
      setInputValue(initialPrompt)
      handleSubmit(initialPrompt)
      onPromptConsumed?.()
    }
  }, [initialPrompt, onPromptConsumed])

  const isInputDisabled = step === "generating_block"
  const isDark = useIsDark()

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", flex: 1, minHeight: 0, background: COLORS.bg }}>
      <div
        ref={scrollRef}
        style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}
      >
        {timeline.length === 0 && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", padding: "40px" }}>
            <img src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="" width={44} height={44} style={{ ...(isDark ? logoFilter : {}), opacity: 0.15 }} draggable={false} />
            <p style={{ fontFamily: FONTS.sans, fontSize: "18px", fontWeight: 400, color: COLORS.textDimmed }}>
              What do you want to explore?
            </p>
          </div>
        )}

        {timeline.length > 0 && (
          <div style={{ maxWidth: "720px", width: "100%", margin: "0 auto", padding: "32px 40px 120px 40px", display: "flex", flexDirection: "column", gap: "20px" }}>
            {timeline.map((item) => (
              <TimelineItemRenderer key={item.id} item={item} sessionId={backendSessionId ?? undefined} />
            ))}
            {step === "generating_block" && (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 0" }}>
                <Spinner />
                <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, fontStyle: "italic" }}>
                  Building your Main Block…
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {apiError && (
        <div style={{ padding: "0 40px 8px", display: "flex", justifyContent: "center" }}>
          <p style={{ maxWidth: "720px", width: "100%", margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
            API unavailable ({apiError}). Please try again.
          </p>
        </div>
      )}
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div style={{ pointerEvents: "auto" }}>
          <BlockChatInputBar
            value={inputValue}
            onChange={setInputValue}
            onSend={handleSend}
            disabled={isInputDisabled}
            lengthPreset={lengthPreset}
            onLengthChange={setLengthPreset}
            placeholder={
              step === "idle" || step === "clarification"
                ? 'Type your topic, e.g. "How does Clawdbot work?"'
                : "Generating…"
            }
          />
        </div>
      </div>
    </div>
  )
}

function TimelineItemRenderer({ item, sessionId }: { item: TimelineItem; sessionId?: string }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const logoFilter = useLogoFilter()

  if (item.type === "thinking") {
    return (
      <div style={{ display: "flex", gap: "12px" }}>
        <div
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "50%",
            background: COLORS.accentDim,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: "2px",
          }}
        >
          <img src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="" width={16} height={16} style={{ ...(isDark ? logoFilter : {}), opacity: 0.7 }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 0" }}>
          <Spinner />
          <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, fontStyle: "italic" }}>
            {item.label ?? "Thinking…"}
          </span>
        </div>
      </div>
    )
  }

  if (item.type === "user") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
        <div style={{ maxWidth: "80%", background: "rgba(255,255,255,0.08)", borderRadius: "18px 18px 4px 18px", padding: "10px 16px", display: "flex", flexDirection: "column", gap: "10px", alignItems: "flex-end" }}>
          {/* File attachments on top (image 2 style) */}
          {item.attachments && item.attachments.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end" }}>
              {item.attachments.map((a, i) => (
                <FileAttachmentCard
                  key={i}
                  file={{ id: `att-${i}`, name: a.name, type: a.type, dataUrl: a.url?.startsWith("data:") ? a.url : undefined }}
                  COLORS={COLORS}
                  removable={false}
                />
              ))}
            </div>
          )}
          <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65, textAlign: "right", width: "100%" }}>
            <Markdownish content={item.text} variant="chat" />
          </div>
        </div>
        <MessageActionsBar textToCopy={item.text} showThumbs={false} align="right" />
      </div>
    )
  }

  if (item.type === "response") {
    return (
      <div style={{ display: "flex", gap: "12px" }}>
        <div
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "50%",
            background: COLORS.accentDim,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: "2px",
          }}
        >
          <img src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="" width={16} height={16} style={{ ...(isDark ? logoFilter : {}), opacity: 0.7 }} />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "4px" }}>
          <div>
            <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65 }}>
              <Markdownish content={item.text} variant="chat" />
            </div>
          </div>
          <MessageActionsBar textToCopy={item.text} showThumbs align="left" sessionId={sessionId} messageId={item.id} />
        </div>
      </div>
    )
  }

  return null
}

function Spinner() {
  const COLORS = useThemeColors()
  return (
    <div
      style={{
        width: "16px",
        height: "16px",
        borderWidth: "2px",
        borderStyle: "solid",
        borderTopColor: COLORS.accent,
        borderRightColor: COLORS.border,
        borderBottomColor: COLORS.border,
        borderLeftColor: COLORS.border,
        borderRadius: "50%",
        animation: "guidedSpin 0.8s linear infinite",
      }}
    >
      <style>{`@keyframes guidedSpin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
