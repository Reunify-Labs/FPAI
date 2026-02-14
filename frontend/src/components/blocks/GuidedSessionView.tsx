"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import { useChat } from "@/context/ChatContext"
import type { Conversation } from "@/types/chat"
import type { Block, Session } from "@/types/block"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useLogoFilter, useIsDark } from "@/context/ThemeContext"
import { Markdownish } from "@/components/ui/RichText"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { BlockContentRenderer } from "./BlockContentRenderer"
import { startBackendSession } from "@/lib/api"
import { consumeLandingBootstrapQuestion } from "@/lib/landingBootstrap"
import { attachedToMessageFormat } from "@/lib/attachFiles"
import type { AttachedFile } from "@/types/file"
import { BlockChatInputBar, ThinkingDropdown } from "./SessionView"
import { MessageActionsBar } from "@/components/ui/MessageActionsBar"

/* pre-block state machine per main.md:
   idle → (optional clarification) → mandatory background/context → generate main block (temp) → confirmation/edit → learning
 */
type PreBlockStep =
  | "idle"
  | "clarification"
  | "background_context"
  | "generating_block"
  | "confirm_gate"
  | "awaiting_edit_reply"

/* Timeline items: Response = conversational (clarification, background, confirm); Block = knowledge artifact */
type TimelineItem =
  | { id: string; type: "user"; text: string; attachments?: { name: string; url: string; type: string }[] }
  | { id: string; type: "thinking"; label?: string }
  | { id: string; type: "response"; subtype: "clarification" | "background" | "confirm"; text: string; thinking?: string }
  | { id: string; type: "block"; block: Block }
  | { id: string; type: "edit_instruction"; text: string }

/* Vague inputs that trigger clarification */
const VAGUE_PATTERNS = /^(ss|help|idk|idfk|what|huh|nothing|test|asdf|\.\.\.|\.)$/i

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

/* Block composition templates — short/med/long produce different structures */
type LengthPreset = "short" | "medium" | "long";

function buildMainBlockContent(
  topic: string,
  background: string,
  context: string,
  objective: string,
  constraints: string,
  editInstruction: string | null,
  lengthPresetOverride?: LengthPreset,
): string {
  const preset: LengthPreset =
    lengthPresetOverride ??
    (constraints.toLowerCase().includes("short")
      ? "short"
      : constraints.toLowerCase().includes("long")
      ? "long"
      : "medium");

  const templates: Record<LengthPreset, string[]> = {
    short: [
      `## ${topic}`,
      "",
      `### Overview`,
      `A concise first-principles breakdown of **${topic}** for your context (${background}).`,
      "",
      `### Core idea`,
      `The essential mechanism: what makes ${topic} work, stripped to fundamentals.`,
      "",
      `### Next steps`,
      `Use highlight → Dive deeper for specifics, or add a main block to continue.`,
    ],
    medium: [
      `## ${topic}`,
      "",
      `A first-principles explanation tailored to your context.`,
      "",
      `### Your context`,
      `- **Background**: ${background}`,
      `- **Why learning**: ${context}`,
      `- **Objective**: ${objective}`,
      `- **Constraints**: ${constraints}`,
      "",
      `### Overview`,
      `This block breaks down **${topic}** from first principles, building on your stated background and goals.`,
      "",
      `### Key concepts`,
      `1. **Foundation** — The core building blocks that make ${topic} work.`,
      `2. **Mechanisms** — How the pieces interact and produce the observable behavior.`,
      `3. **Connections** — How this ties to the broader picture.`,
      "",
      `---`,
      `*Use the input below to ask follow-up questions, create sub-blocks by highlighting text, or add another main block to continue the thread.*`,
    ],
    long: [
      `## ${topic}`,
      "",
      `A comprehensive first-principles exploration.`,
      "",
      `### Your context`,
      `- **Background**: ${background}`,
      `- **Why learning**: ${context}`,
      `- **Objective**: ${objective}`,
      `- **Constraints**: ${constraints}`,
      "",
      `### Introduction`,
      `This block provides a structured, in-depth treatment of **${topic}** from first principles.`,
      "",
      `### Section 1 — Foundation`,
      `The fundamental building blocks and assumptions.`,
      "",
      `### Section 2 — Mechanisms`,
      `How the pieces interact, step by step.`,
      "",
      `### Section 3 — Connections`,
      `How this ties to the broader picture and your goals.`,
      "",
      `### Section 4 — Summary`,
      `Key takeaways and where to go next.`,
      "",
      `---`,
      `*Highlight any section to dive deeper, or add a main block to continue the thread.*`,
    ],
  };

  const base = templates[preset].join("\n");
  if (editInstruction) {
    return base + `\n\n---\n*Revised based on your edit: "${editInstruction}"*\n`;
  }
  return base;
}

function buildMainBlockFromInputs(
  topic: string,
  background: string,
  context: string,
  objective: string,
  constraints: string,
  editInstruction: string | null,
  lengthPresetOverride?: LengthPreset,
): Block {
  const content = buildMainBlockContent(topic, background, context, objective, constraints, editInstruction, lengthPresetOverride)
  return {
    id: gid("block"),
    title: topic.length > 78 ? `${topic.slice(0, 75)}…` : topic,
    depth: 0,
    parentId: null,
    threadId: "thread-main",
    status: "draft",
    originQuestion: topic,
    thinking: `Building a first-principles explanation of "${topic}" based on your background (${background}), context (${context}), and goals (${objective}).`,
    model: "Polaris Union",
    isEditable: true,
    summary: `First-principles breakdown of ${topic}.`,
    content,
    media: [],
    messages: [],
  }
}

interface GuidedSessionViewProps {
  /** Pre-filled prompt from landing page (via ?q= query param) */
  initialPrompt?: string | null
  /** Called once the initialPrompt has been consumed */
  onPromptConsumed?: () => void
  /** Called when user confirms block — creates session and navigates */
  onSessionComplete?: (session: Session) => void
}

export function GuidedSessionView({ initialPrompt, onPromptConsumed, onSessionComplete }: GuidedSessionViewProps) {
  const COLORS = useThemeColors()
  const logoFilter = useLogoFilter()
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
  const [tempBlock, setTempBlock] = useState<Block | null>(null)
  const [userEditInstruction, setUserEditInstruction] = useState<string | null>(null)
  const [backendSessionId, setBackendSessionId] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [stashedFiles, setStashedFiles] = useState<{ name: string; type: string; content: string }[]>([])

  const scrollRef = useRef<HTMLDivElement>(null)
  const autoSubmittedRef = useRef(false)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [timeline.length])

  const addUserMsg = useCallback((text: string, attachments?: { name: string; url: string; type: string }[]): TimelineItem => {
    const item: TimelineItem = { id: gid("u"), type: "user", text, attachments }
    setTimeline((p) => [...p, item])
    return item
  }, [])

  const addResponse = useCallback((
    subtype: "clarification" | "background" | "confirm",
    text: string,
    thinking?: string,
  ) => {
    const item: TimelineItem = { id: gid("r"), type: "response", subtype, text, thinking }
    setTimeline((p) => [...p, item])
  }, [])

  /** Add thinking spinner, then after delay replace with the actual response (smooth transition) */
  const addThinkingThenResponse = useCallback((
    subtype: "clarification" | "background" | "confirm",
    text: string,
    thinking?: string,
    label = "Gathering context…",
    delayMs = 1500,
  ) => {
    setTimeline((p) => [...p, { id: gid("t"), type: "thinking", label }])
    const responseItem: TimelineItem = { id: gid("r"), type: "response", subtype, text, thinking }
    const t = setTimeout(() => {
      setTimeline((p) => [...p.filter((x) => x.type !== "thinking"), responseItem])
    }, delayMs)
    return () => clearTimeout(t)
  }, [])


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
        if (!filesFromSend?.length && (VAGUE_PATTERNS.test(text) || text.length < 3)) {
          addThinkingThenResponse(
            "clarification",
            "What exactly do you want to learn? Could you give me a bit more detail — for example, a topic, a question, or a concept you'd like to explore?",
            "User input seems vague. I'll ask for clarification to narrow down the topic before gathering context.",
            "Thinking…",
          )
          setStep("clarification")
          return
        }
        addThinkingThenResponse(
          "background",
          "Before I create your first block, I need a bit of context:\n\n1. **Your background** — How familiar are you with this topic? (e.g. beginner, some experience, expert)\n2. **Why you're learning** — What's driving this? (project, exam, curiosity)\n3. **Objective** — What do you want to get out of it? (quick overview, deep dive, practical skills)\n4. **Constraints** — Any preferences? (short/medium/long, depth level, special focus)",
          "Topic provided. Next: gather background, context, objective, and constraints before generating the first block.",
          "Gathering context…",
        )
        setStep("background_context")
        return
      }

      if (step === "clarification") {
        addUserMsg(text, files)
        setUserTopic(text)
        if (filesFromSend?.length) setStashedFiles(filesFromSend)
        addThinkingThenResponse(
          "background",
          "Thanks! Before I create your first block:\n\n1. **Your background** — How familiar are you with this topic?\n2. **Why you're learning** — What's driving this?\n3. **Objective** — What do you want to get out of it?\n4. **Constraints** — Any preferences? (short/medium/long, depth level)",
          "Clarification received. Proceeding to gather context for the first block.",
          "Gathering context…",
        )
        setStep("background_context")
        return
      }

      if (step === "background_context") {
        addUserMsg(text, files)
        const lines = text.split(/\n/).map((s) => s.trim()).filter(Boolean)
        const bg = lines.length >= 4 ? lines[0] || "" : text
        const ctx = lines.length >= 4 ? lines[1] || "" : text
        const obj = lines.length >= 4 ? lines[2] || "" : text
        const cstr = lines.length >= 4 ? lines[3] || "" : "medium length"
        setUserBackground(bg)
        setUserContext(ctx)
        setUserObjective(obj)
        setUserConstraints(cstr)
        setStep("generating_block")
        setApiError(null)

        const learnerContext = `Background: ${bg}\nWhy learning: ${ctx}\nObjective: ${obj}\nConstraints: ${cstr}`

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
            const run = await startBackendSession({
              question: userTopic,
              learnerContext,
              webSearch: webSearchEnabled,
              files: filesForApi,
            })
            const content = run.blockContent?.trim() || buildMainBlockContent(userTopic, bg, ctx, obj, cstr, null, lengthPreset)
            const block: Block = {
              id: run.blockId || gid("block"),
              title: userTopic.length > 78 ? `${userTopic.slice(0, 75)}…` : userTopic,
              depth: 0,
              parentId: null,
              threadId: "thread-main",
              status: "draft",
              originQuestion: userTopic,
              thinking: `Building a first-principles explanation of "${userTopic}" based on your context.`,
              model: "Polaris Union",
              isEditable: true,
              summary: `First-principles breakdown of ${userTopic}.`,
              content,
              media: [],
              messages: [],
            }
            setBackendSessionId(run.sessionId)
            setTempBlock(block)
            setTimeline((p) => [...p, { id: block.id, type: "block", block }])
            addResponse(
              "confirm",
              "Here's your first Main Block. **Confirm** to lock it and start learning, or **request edits** with specific instructions.",
              "Block generated. Presenting for user confirmation before proceeding to learning mode.",
            )
            setStep("confirm_gate")
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Request failed"
            setApiError(msg)
            const block = buildMainBlockFromInputs(userTopic, bg, ctx, obj, cstr, null, lengthPreset)
            setTempBlock(block)
            setTimeline((p) => [...p, { id: block.id, type: "block", block }])
            addResponse(
              "confirm",
              "Here's your first Main Block (offline preview). **Confirm** to lock it, or **request edits**.",
              "Offline mode: block generated from template. Awaiting user confirmation.",
            )
            setStep("confirm_gate")
          }
        })()
        return
      }

      if (step === "confirm_gate") {
        addUserMsg(text)
        setUserEditInstruction(text)
        setStep("awaiting_edit_reply")
        setTimeline((p) => [...p, { id: gid("e"), type: "edit_instruction", text }])
        const topic = userTopic || "Your topic"
        const bg = userBackground || "general curiosity"
        const ctx = userContext || "exploration"
        const obj = userObjective || "understand the fundamentals"
        const cstr = userConstraints || "medium length"
        /* Regenerate block with edit applied */
        setTimeout(() => {
          const block = buildMainBlockFromInputs(topic, bg, ctx, obj, cstr, text, lengthPreset)
          setTempBlock(block)
          setTimeline((p) => {
            const without = p.filter((x) => x.type !== "block")
            return [...without, { id: block.id, type: "block", block }]
          })
          addResponse(
            "confirm",
            "I've updated the block based on your edits. **Confirm** to proceed, or request more changes.",
            "Edit applied. Presenting revised block for confirmation.",
          )
          setStep("confirm_gate")
        }, 600)
        return
      }
    },
    [step, inputValue, stashedFiles, userTopic, userBackground, userContext, userObjective, userConstraints, lengthPreset, addUserMsg, addResponse, addThinkingThenResponse],
  )

  const handleConfirm = useCallback(() => {
    if (!tempBlock || step !== "confirm_gate") return
    const title = (userTopic || tempBlock.title).slice(0, 78)
    const now = new Date().toISOString()

    /* Build pre-block conversation from timeline (user inputs + AI responses) */
    const preBlockConversation: Session["preBlockConversation"] = timeline
      .filter((t): t is TimelineItem & { type: "user" | "response" } => t.type === "user" || t.type === "response")
      .map((t) =>
        t.type === "user"
          ? { role: "user" as const, text: t.text, attachments: t.attachments }
          : { role: "assistant" as const, text: t.text }
      )

    if (backendSessionId) {
      const conv: Conversation = {
        id: backendSessionId,
        kind: "block",
        backendSessionId,
        title: title.length > 78 ? `${title.slice(0, 75)}…` : title,
        createdAt: now,
        updatedAt: now,
        messages: [],
      }
      dispatch({ type: "UPSERT_CONVERSATION", conversation: conv, makeActiveView: `block-${backendSessionId}` })
      /* Store preBlockConversation in sessionStorage for BackendBlockSessionView to pick up */
      sessionStorage.setItem(`fp-preblock-${backendSessionId}`, JSON.stringify(preBlockConversation))
    } else {
      const session: Session = {
        id: `demo-${gid("s")}`,
        question: userTopic || tempBlock.title,
        createdAt: now,
        blocks: [{ ...tempBlock, status: "confirmed" as const, isEditable: false }],
        activeBlockId: tempBlock.id,
        preBlockConversation,
      }
      const conv: Conversation = {
        id: session.id,
        kind: "block",
        title: title.length > 78 ? `${title.slice(0, 75)}…` : title,
        createdAt: session.createdAt,
        updatedAt: session.createdAt,
        messages: [],
      }
      dispatch({ type: "UPSERT_CONVERSATION", conversation: conv, makeActiveView: `block-demo-${session.id}` })
      onSessionComplete?.(session)
    }
  }, [tempBlock, step, userTopic, backendSessionId, timeline, dispatch, onSessionComplete])

  const handleSend = useCallback((text?: string, attachments?: AttachedFile[], webSearchEnabled = false) => {
    const msgAttachments = attachments?.length ? attachedToMessageFormat(attachments) : undefined
    const filesForApi = attachments?.length
      ? attachments.map((f) => ({ name: f.name, type: f.type, content: f.base64 ?? "" })).filter((f) => f.content)
      : undefined
    if (step === "confirm_gate") {
      void handleSubmit(text, msgAttachments, filesForApi, webSearchEnabled)
      return
    }
    void handleSubmit(text, msgAttachments, filesForApi, webSearchEnabled)
  }, [handleSubmit, step])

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

  const isInputDisabled = step === "generating_block" || step === "awaiting_edit_reply"
  const showConfirmBar = step === "confirm_gate" && tempBlock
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
              <TimelineItemRenderer key={item.id} item={item} />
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
            API unavailable ({apiError}). Showing offline preview.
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
                : step === "background_context"
                ? "Answer the 4 questions (background, why, objective, constraints)"
                : step === "confirm_gate"
                ? "Confirm or request edits?"
                : step === "awaiting_edit_reply"
                ? "Updating block…"
                : "Generating…"
            }
            showConfirmButton={!!showConfirmBar}
            onConfirm={handleConfirm}
          />
        </div>
      </div>
    </div>
  )
}

function TimelineItemRenderer({ item }: { item: TimelineItem }) {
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
            {item.thinking && <ThinkingDropdown thinking={item.thinking} model="Polaris Union" />}
            <div style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, lineHeight: 1.65 }}>
              <Markdownish content={item.text} variant="chat" />
            </div>
          </div>
          <MessageActionsBar textToCopy={item.text} showThumbs align="left" />
        </div>
      </div>
    )
  }

  if (item.type === "edit_instruction") {
    return (
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
        <div style={{ maxWidth: "80%", background: "rgba(255,255,255,0.08)", borderRadius: "18px 18px 4px 18px", padding: "10px 16px" }}>
          <p style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, margin: 0 }}>
            Edit: &ldquo;{item.text}&rdquo;
          </p>
        </div>
      </div>
    )
  }

  if (item.type === "block") {
    const block = item.block
    return (
      <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "4px" }}>
        <div style={{ padding: "16px", borderRadius: "12px", background: "rgba(255,255,255,0.03)", border: `1px solid ${COLORS.border}` }}>
          <div style={{ marginBottom: "12px" }}>
            {block.thinking && <ThinkingDropdown thinking={block.thinking} model={block.model} />}
            <span style={{ fontFamily: FONTS.mono, fontSize: "11px", fontWeight: 600, color: COLORS.textSecondary, background: "rgba(255,255,255,0.06)", padding: "3px 10px", borderRadius: "5px" }}>
              Main Block (draft)
            </span>
            <h2 style={{ fontFamily: FONTS.sans, fontSize: "20px", fontWeight: 600, color: COLORS.textPrimary, margin: "10px 0 8px", lineHeight: 1.35 }}>
              {block.title}
            </h2>
            {block.summary && (
              <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textMuted, margin: 0, lineHeight: 1.55 }}>
                {block.summary}
              </p>
            )}
          </div>
          <div style={{ fontFamily: FONTS.sans, fontSize: "15px", lineHeight: 1.75 }}>
            <BlockContentRenderer block={block} variant="view" />
          </div>
        </div>
        {block.content && (
          <MessageActionsBar textToCopy={block.content} showThumbs align="left" />
        )}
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
