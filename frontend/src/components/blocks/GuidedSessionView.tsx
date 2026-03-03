"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useChat } from "@/context/ChatContext"
import type { Conversation } from "@/types/chat"
import type { Session } from "@/types/block"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useLogoFilter, useIsDark } from "@/context/ThemeContext"
import { Markdownish } from "@/components/ui/RichText"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { ApiError, continueBackendSession, getPresignedUrl, startBackendSession } from "@/lib/api"
import { consumeLandingBootstrapQuestion } from "@/lib/landingBootstrap"
import { attachedToMessageFormat } from "@/lib/attachFiles"
import type { AttachedFile } from "@/types/file"
import { BlockChatInputBar } from "./SessionView"
import { MessageActionsBar } from "@/components/ui/MessageActionsBar"
import { useAuth } from "@/context/AuthContext"
import { useStreamingDisplay } from "@/hooks/useStreamingDisplay"

/* pre-block state machine:
   idle → (optional clarification) → generating_block → navigate to SessionView
 */
type PreBlockStep =
  | "idle"
  | "clarification"
  | "generating_block"

/* Timeline items shown during the guided flow (before navigation) */
type TimelineItem =
  | { id: string; type: "user"; text: string; attachments?: { name: string; type: string; url?: string; size?: number }[] }
  | { id: string; type: "thinking"; label?: string }
  | { id: string; type: "response"; subtype: "clarification"; text: string }

type ApiFileRef = { name: string; type: string; s3_key: string; s3_bucket: string; size_bytes: number }

/* ── ID helper ── */
let _gidCounter = 0
function gid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(++_gidCounter).toString(36)}`
}

function deriveTopicFromPreBlock(preBlock?: Session["preBlockConversation"]): string {
  if (!preBlock || preBlock.length === 0) return ""
  const firstUser = preBlock.find((msg) => msg.role === "user" && msg.text.trim().length > 0)
  return firstUser?.text.trim() || ""
}

function toTimelineFromPreBlock(preBlock?: Session["preBlockConversation"]): TimelineItem[] {
  if (!preBlock || preBlock.length === 0) return []
  return preBlock.map((msg) =>
    msg.role === "user"
      ? {
        id: gid("u"),
        type: "user",
        text: msg.text,
        ...(msg.attachments ? { attachments: msg.attachments } : {}),
      }
      : {
        id: gid("r"),
        type: "response",
        subtype: "clarification",
        text: msg.text,
      },
  )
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
  /** Resume an existing backend session that is still in clarification flow */
  resumeSessionId?: string
  /** Previously exchanged messages before first block generation */
  resumePreBlockConversation?: Session["preBlockConversation"]
  /** Preferred topic/title when resuming */
  resumeTopic?: string
  /** Called when a resumed clarification session successfully creates its first block */
  onSessionHydrated?: (sessionId: string) => void | Promise<void>
}

export function GuidedSessionView({
  initialPrompt,
  onPromptConsumed,
  resumeSessionId,
  resumePreBlockConversation,
  resumeTopic,
  onSessionHydrated,
}: GuidedSessionViewProps) {
  const COLORS = useThemeColors()
  const logoFilter = useLogoFilter()
  const router = useRouter()
  const pathname = usePathname()
  const { user, loading, openLoginModal } = useAuth()
  const { dispatch } = useChat()
  const [step, setStep] = useState<PreBlockStep>(resumeSessionId ? "clarification" : "idle")
  const [timeline, setTimeline] = useState<TimelineItem[]>(() => toTimelineFromPreBlock(resumePreBlockConversation))
  const [inputValue, setInputValue] = useState("")

  /* Collected user inputs for template injection */
  const [userTopic, setUserTopic] = useState(() => (resumeTopic || deriveTopicFromPreBlock(resumePreBlockConversation)).trim())
  const [userBackground, setUserBackground] = useState("")
  const [userContext, setUserContext] = useState("")
  const [userObjective, setUserObjective] = useState("")
  const [userConstraints, setUserConstraints] = useState("")
  const [lengthPreset, setLengthPreset] = useState<"short" | "medium" | "long">("medium")
  const [backendSessionId, setBackendSessionId] = useState<string | null>(resumeSessionId ?? null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [liveAnswer, setLiveAnswer] = useState("")
  const [liveThinking, setLiveThinking] = useState("")
  const [stashedFiles, setStashedFiles] = useState<ApiFileRef[]>([])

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

  const addUserMsg = useCallback((text: string, attachments?: { name: string; type: string; url?: string; size?: number }[]): TimelineItem => {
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

  const upsertBackendConversation = useCallback((
    sessionId: string,
    title: string,
    makeActiveView?: string,
  ) => {
    const now = new Date().toISOString()
    const trimmedTitle = title.length > 78 ? `${title.slice(0, 75)}…` : title
    const conv: Conversation = {
      id: sessionId,
      kind: "block",
      backendSessionId: sessionId,
      title: trimmedTitle || "Learning session",
      createdAt: now,
      updatedAt: now,
      messages: [],
    }
    dispatch({ type: "UPSERT_CONVERSATION", conversation: conv, ...(makeActiveView ? { makeActiveView } : {}) })
  }, [dispatch])

  /** Navigate to SessionView after block generation succeeds.
   *  Uses refs to avoid stale closures from auto-submit effects. */
  const routerRef = useRef(router)
  routerRef.current = router
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname

  const navigateToSession = useCallback((
    sessionId: string,
    title: string,
    currentTimeline: TimelineItem[],
  ) => {
    const preBlockConversation: Session["preBlockConversation"] = currentTimeline
      .filter((t): t is TimelineItem & { type: "user" | "response" } => t.type === "user" || t.type === "response")
      .map((t) =>
        t.type === "user"
          ? { role: "user" as const, text: t.text, attachments: t.attachments }
          : { role: "assistant" as const, text: t.text }
      )

    sessionStorage.setItem(`fp-preblock-${sessionId}`, JSON.stringify(preBlockConversation))
    upsertBackendConversation(sessionId, title, `block-${sessionId}`)
    if (onSessionHydrated) {
      void Promise.resolve(onSessionHydrated(sessionId)).catch(() => {
        /* Best effort */
      })
    }
    const dest = `/session?id=${encodeURIComponent(sessionId)}`
    const currentPath = pathnameRef.current?.replace(/\/+$/, "") || ""
    if (currentPath !== "/session") {
      window.location.href = dest
    }
  }, [upsertBackendConversation, onSessionHydrated])

  const uploadAttachedFiles = useCallback(async (attachments: AttachedFile[] = []): Promise<ApiFileRef[]> => {
    return Promise.all(
      attachments.map(async (attachment) => {
        const sourceBlob =
          attachment.file
          || (attachment.url ? await fetch(attachment.url).then((resp) => resp.blob()) : null)
        if (!sourceBlob) throw new Error(`Missing file data for ${attachment.name}`)
        const fileType = attachment.type || sourceBlob.type || "application/octet-stream"
        const sizeBytes = Number(attachment.size || sourceBlob.size || 0)
        if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
          throw new Error(`Missing file size for ${attachment.name}`)
        }
        const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(attachment.name, fileType, sizeBytes)
        const uploadResp = await fetch(upload_url, {
          method: "PUT",
          body: sourceBlob,
          headers: { "Content-Type": fileType },
        })
        if (!uploadResp.ok) throw new Error(`S3 upload failed: ${uploadResp.statusText}`)
        return {
          name: attachment.name,
          type: fileType,
          s3_key,
          s3_bucket,
          size_bytes: sizeBytes,
        }
      }),
    )
  }, [])

  const uploadLandingStashedFiles = useCallback(async (): Promise<ApiFileRef[] | undefined> => {
    const stashed = sessionStorage.getItem("fp-landing-attachments")
    if (!stashed) return undefined
    sessionStorage.removeItem("fp-landing-attachments")

    let parsed: { name: string; type: string; base64?: string; size?: number }[] = []
    try {
      parsed = JSON.parse(stashed) as { name: string; type: string; base64?: string; size?: number }[]
    } catch {
      throw new Error("Failed to parse stashed attachments.")
    }
    const candidates = parsed.filter((f) => f.base64)
    if (!candidates.length) return undefined

    return Promise.all(
      candidates.map(async (f) => {
        try {
          const bin = atob(f.base64 as string)
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
          const fileType = f.type || "application/octet-stream"
          const blob = new Blob([bytes], { type: fileType })
          const sizeBytes = Number(f.size || blob.size || 0)
          if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
            throw new Error(`Missing file size for ${f.name}`)
          }
          const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(f.name, fileType, sizeBytes)
          const uploadResp = await fetch(upload_url, {
            method: "PUT",
            body: blob,
            headers: { "Content-Type": fileType },
          })
          if (!uploadResp.ok) throw new Error(`S3 upload failed: ${uploadResp.statusText}`)
          return {
            name: f.name,
            type: fileType,
            s3_key,
            s3_bucket,
            size_bytes: sizeBytes,
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : "Upload failed"
          throw new Error(`Attachment upload failed for ${f.name}: ${message}`)
        }
      }),
    )
  }, [])

  const generateMainBlock = useCallback(
    (
      question: string,
      background: string,
      context: string,
      objective: string,
      constraints: string,
      filesFromSend?: ApiFileRef[],
      preparedFromSend?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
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
      setLiveAnswer("")
      setLiveThinking("")

      const learnerContext = persistLearnerContext
        ? `Background: ${background}\nWhy learning: ${context}\nObjective: ${objective}\nConstraints: ${constraints}`
        : undefined

      void (async () => {
        try {
          /* Use files from current send, then stashed from idle/clarification, then landing page sessionStorage */
          const preparedUploadIds = preparedFromSend?.preparedUploadIds
          const preparedBundleId = preparedFromSend?.preparedBundleId || undefined
          let filesForApi: ApiFileRef[] | undefined = filesFromSend?.length ? filesFromSend : undefined
          if (!filesForApi?.length && !preparedUploadIds?.length && stashedFiles.length > 0) filesForApi = stashedFiles
          if (!filesForApi?.length && !preparedUploadIds?.length) {
            filesForApi = await uploadLandingStashedFiles()
          }
          setStashedFiles([])

          const run = existingSessionId
            ? await continueBackendSession({
              sessionId: existingSessionId,
              question,
              webSearch: webSearchEnabled,
              topicName: topicForBlock,
              explanationDepth: (lengthPreset.charAt(0).toUpperCase() + lengthPreset.slice(1)) as "Short" | "Medium" | "Long",
              files: filesForApi,
              preparedUploadIds,
              stream: {
                onAnswerDelta: (delta) => setLiveAnswer((prev) => prev + delta),
                onReasoningDelta: (delta) => setLiveThinking((prev) => prev + delta),
              },
            })
            : await startBackendSession({
              question,
              learnerContext,
              webSearch: webSearchEnabled,
              topicName: topicForBlock || question,
              explanationDepth: (lengthPreset.charAt(0).toUpperCase() + lengthPreset.slice(1)) as "Short" | "Medium" | "Long",
              files: filesForApi,
              preparedUploadIds,
              preparedBundleId,
              stream: {
                onAnswerDelta: (delta) => setLiveAnswer((prev) => prev + delta),
                onReasoningDelta: (delta) => setLiveThinking((prev) => prev + delta),
              },
            })

          const responseText = run.blockContent?.trim() || ""
          if (run.responseKind === "clarification") {
            const blockTopic = (topicForBlock || userTopic || question).trim() || "Learning session"
            setBackendSessionId(run.sessionId)
            addResponse(
              "clarification",
              responseText || "Could you clarify your request a bit more?",
            )
            upsertBackendConversation(run.sessionId, blockTopic)
            const curPath = pathnameRef.current?.replace(/\/+$/, "") || ""
            if (curPath !== "/session") {
              window.location.href = `/session?id=${encodeURIComponent(run.sessionId)}`
            }
            setStep("clarification")
            setLiveAnswer("")
            setLiveThinking("")
            return
          }

          /* Block generated — navigate directly to SessionView */
          const blockTopic = (topicForBlock || userTopic || question).trim() || "Learning session"
          navigateToSession(run.sessionId, blockTopic, timelineRef.current)
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Request failed"
          if (err instanceof ApiError && err.status === 401) {
            openLoginModal("Your session expired. Please sign in again.")
          }
          setApiError(msg)
          setLiveAnswer("")
          setLiveThinking("")
          setStep("idle")
        }
      })()
    },
    [addResponse, stashedFiles, userTopic, navigateToSession, upsertBackendConversation, lengthPreset, uploadLandingStashedFiles, openLoginModal],
  )


  const handleSubmit = useCallback(
    (
      textOverride?: string,
      files?: { name: string; type: string; url?: string; size?: number }[],
      filesFromSend?: ApiFileRef[],
      preparedFromSend?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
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
          preparedFromSend,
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
          preparedFromSend,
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

  const handleSend = useCallback(async (
    text?: string,
    attachments?: AttachedFile[],
    webSearchEnabled = false,
    prepared?: { preparedUploadIds?: string[]; preparedBundleId?: string | null },
  ): Promise<boolean> => {
    if (loading || !user) {
      openLoginModal("Sign in to continue.")
      return false
    }

    const msgAttachments = attachments?.length ? attachedToMessageFormat(attachments) : undefined
    let filesForApi: ApiFileRef[] | undefined
    const hasPreparedUploads = !!prepared?.preparedUploadIds?.length
    if (!hasPreparedUploads) {
      try {
        filesForApi = attachments?.length ? await uploadAttachedFiles(attachments) : undefined
      } catch (err) {
        const msg = err instanceof Error ? err.message : "File upload failed"
        setApiError(msg)
        return false
      }
    }

    void handleSubmit(text, msgAttachments, filesForApi, prepared, webSearchEnabled)
    return true
  }, [loading, user, openLoginModal, handleSubmit, uploadAttachedFiles])

  /* Landing-page handoff: ?q= or session storage bootstrap */
  useEffect(() => {
    if (resumeSessionId) return
    const bootQuestion = consumeLandingBootstrapQuestion()
    if (!bootQuestion) return
    void handleSubmit(bootQuestion)
  }, [handleSubmit, resumeSessionId])

  /* Auto-submit when arriving from landing page with ?q= */
  useEffect(() => {
    if (resumeSessionId) return
    if (initialPrompt && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true
      setInputValue(initialPrompt)
      handleSubmit(initialPrompt)
      onPromptConsumed?.()
    }
  }, [initialPrompt, handleSubmit, onPromptConsumed, resumeSessionId])

  const isInputDisabled = step === "generating_block"
  const isStreaming = step === "generating_block"
  const streamingAnswer = useStreamingDisplay(liveAnswer, isStreaming)
  const streamingThinking = useStreamingDisplay(liveThinking, isStreaming)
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
          <div style={{ maxWidth: "720px", width: "100%", margin: "0 auto", padding: "32px 40px 180px 40px", display: "flex", flexDirection: "column", gap: "20px" }}>
            {timeline.map((item) => (
              <TimelineItemRenderer key={item.id} item={item} sessionId={backendSessionId ?? undefined} />
            ))}
            {step === "generating_block" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "8px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Spinner />
                  <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, fontStyle: "italic" }}>
                    Building your Main Block…
                  </span>
                </div>
                {(liveAnswer || liveThinking) && (
                  <div
                    style={{
                      border: `1px solid ${COLORS.border}`,
                      borderRadius: "10px",
                      padding: "12px 14px",
                      background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                    }}
                  >
                    {streamingAnswer && (
                      <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65 }}>
                        <Markdownish content={streamingAnswer} variant="chat" />
                      </div>
                    )}
                    {streamingThinking && (
                      <details style={{ marginTop: streamingAnswer ? "10px" : 0 }}>
                        <summary style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, cursor: "pointer", userSelect: "none" }}>
                          Show thinking (live)
                        </summary>
                        <p style={{ margin: "8px 0 0", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textMuted, lineHeight: 1.6, whiteSpace: "pre-wrap", fontStyle: "italic" }}>
                          {streamingThinking}
                        </p>
                      </details>
                    )}
                  </div>
                )}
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
            prepareSessionId={backendSessionId}
            disabled={isInputDisabled}
            lengthPreset={lengthPreset}
            onLengthChange={setLengthPreset}
            placeholder={
              step === "idle" || step === "clarification"
                ? 'Type your topic, e.g. "How does machine learning work?"'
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
        <div
          style={{
            maxWidth: "80%",
            background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            borderRadius: "18px 18px 4px 18px",
            padding: "10px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            alignItems: "flex-end",
          }}
        >
          {/* File attachments on top */}
          {item.attachments && item.attachments.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end" }}>
              {item.attachments.map((a, i) => (
                <FileAttachmentCard
                  key={i}
                  file={{ id: `att-${i}`, name: a.name, type: a.type, dataUrl: a.url }}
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
        animation: "spin 0.8s linear infinite",
      }}
    />
  )
}
