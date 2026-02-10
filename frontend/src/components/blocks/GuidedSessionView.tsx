"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import type { Session, Block } from "@/types/block"
import { SessionView } from "./SessionView"
import { COLORS, FONTS, EASE_OUT } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  GuidedSessionView — Scripted interactive demo workflow.
 *
 *  State machine:
 *
 *    idle                → user types topic, presses send
 *    askFollowups        → AI asks 3 follow-up questions
 *    awaitFollowupAnswer → user types combined answer
 *    generatingBlock     → brief spinner (~1.2s), builds Main Block
 *    blockActive         → renders SessionView with the generated session
 *
 *  All content is deterministic / hard-coded but incorporates
 *  the user's actual typed text (topic + calibration answer)
 *  so it looks realistic on camera.
 *
 *  Reset: parent passes a new `key` to re-mount this component
 *  whenever the user clicks "New Block" again.
 * ═══════════════════════════════════════════════════════════ */

type DemoStep =
  | "idle"
  | "askFollowups"
  | "awaitFollowupAnswer"
  | "generatingBlock"
  | "blockActive"

/* Pre-block transcript message — simple chat bubble data */
interface TranscriptMsg {
  id: string
  role: "user" | "assistant" | "system"
  text: string
}

/* ── ID helper ── */
let _gidCounter = 0
function gid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(++_gidCounter).toString(36)}`
}

/* ═══════════════════════════════════════════════════════════
 *  Main Block content template.
 *  Builds a structured markdown overview from the user's topic.
 * ═══════════════════════════════════════════════════════════ */
function buildMainBlockContent(topic: string, calibration: string): string {
  /* Extract a short "noun form" from the topic for headings.
     e.g. "How does Clawdbot work?" → "Clawdbot" */
  const noun = topic
    .replace(/^(how|what|why|when|where|can|does|do|is|are|will|should)\s+/i, "")
    .replace(/\s*(work|function|operate|happen|exist)\??$/i, "")
    .replace(/\?$/, "")
    .trim() || topic.replace(/\?$/, "").trim()

  return [
    `## How ${noun} Works – High-Level Overview`,
    "",
    `This is your personalized Main Block for **"${topic}"**.`,
    calibration
      ? `Based on your background and goals, this overview is tailored to give you a solid first-principles understanding.`
      : `This overview breaks the topic into its fundamental components so you can build understanding from the ground up.`,
    "",
    `### 1. Core Architecture`,
    `Every system has a structural foundation. For ${noun}, this means understanding the key components, how they are organized, and why each one exists. We start here because structure determines behavior.`,
    "",
    `### 2. Operating Principles`,
    `Once you see the structure, the next question is: *how does it actually work?* This section covers the fundamental mechanisms — the physics, logic, or rules that make ${noun} function.`,
    "",
    `### 3. Key Subsystems`,
    `${noun} is not a monolith. It is made of interconnected subsystems, each responsible for a specific function. Understanding these parts individually is the first step to understanding the whole.`,
    "",
    `### 4. Integration and Control`,
    `How do the subsystems communicate and coordinate? This section covers the control flow — the "brain" that ties everything together and makes ${noun} behave as a unified system.`,
    "",
    `### What you'll learn`,
    `- The fundamental building blocks of ${noun}`,
    `- How each subsystem works at a first-principles level`,
    `- How the parts integrate into a working whole`,
    `- Where to go deeper (create Sub Blocks for any section)`,
    "",
    `---`,
    `*Base Main Block generated from your topic and follow-up answers. Click "+ Sub Block" on any section to dive deeper.*`,
  ].join("\n")
}

/* ═══════════════════════════════════════════════════════════
 *  Sub-block content template.
 *  Used by SessionView when creating sub blocks.
 * ═══════════════════════════════════════════════════════════ */
export function buildSubBlockContent(concept: string, parentTitle: string, depth: number): string {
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

export function GuidedSessionView() {
  const [step, setStep] = useState<DemoStep>("idle")
  const [topic, setTopic] = useState("")
  const [calibration, setCalibration] = useState("")
  const [transcript, setTranscript] = useState<TranscriptMsg[]>([])
  const [inputValue, setInputValue] = useState("")
  const [session, setSession] = useState<Session | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  /* Auto-scroll transcript to bottom when messages change */
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [transcript.length])

  /* Auto-focus input when step changes */
  useEffect(() => {
    if (step === "idle" || step === "awaitFollowupAnswer") {
      /* Small delay so DOM is ready */
      const t = setTimeout(() => inputRef.current?.focus(), 120)
      return () => clearTimeout(t)
    }
  }, [step])

  /* ════════════ Step 1: User types the main question ════════════ */
  const handleTopicSubmit = useCallback(() => {
    const text = inputValue.trim()
    if (!text) return

    setTopic(text)
    setInputValue("")

    /* Add user message to transcript */
    const userMsg: TranscriptMsg = { id: gid("t"), role: "user", text }
    setTranscript((prev) => [...prev, userMsg])

    /* Transition: show follow-up questions after a brief delay */
    setStep("askFollowups")

    setTimeout(() => {
      const aiMsg: TranscriptMsg = {
        id: gid("t"),
        role: "assistant",
        text: [
          `Great — **"${text}"** is a fantastic topic to break down from first principles.`,
          "",
          "Before I build your Main Block, I want to tailor it for you:",
          "",
          "1. **What's your background** with this topic? (beginner, some experience, expert)",
          "2. **What's your goal?** (exam prep, building a project, pure curiosity, etc.)",
          "3. **How deep should we go?** (high-level overview vs. full first-principles breakdown)",
          "",
          "Just give me a quick combined answer and I'll generate your personalized starting block.",
        ].join("\n"),
      }
      setTranscript((prev) => [...prev, aiMsg])
      setStep("awaitFollowupAnswer")
    }, 600)
  }, [inputValue])

  /* ════════════ Step 2: User answers follow-up questions ════════════ */
  const handleFollowupSubmit = useCallback(() => {
    const text = inputValue.trim()
    if (!text) return

    setCalibration(text)
    setInputValue("")

    /* Add user's answer to transcript */
    const userMsg: TranscriptMsg = { id: gid("t"), role: "user", text }
    setTranscript((prev) => [...prev, userMsg])

    /* Transition: generating Main Block */
    setStep("generatingBlock")

    /* System message */
    setTimeout(() => {
      const sysMsg: TranscriptMsg = {
        id: gid("t"),
        role: "system",
        text: "Generating your Main Block…",
      }
      setTranscript((prev) => [...prev, sysMsg])
    }, 300)

    /* After a short delay, create the Main Block and transition */
    setTimeout(() => {
      const mainBlockId = gid("block")
      const threadId = gid("thread")

      const mainBlock: Block = {
        id: mainBlockId,
        title: `${topic} – High-Level Overview`,
        depth: 0,
        parentId: null,
        threadId,
        status: "confirmed",
        summary: `First-principles overview of "${topic}", tailored to your background and goals.`,
        content: buildMainBlockContent(topic, text),
        media: [
          { id: gid("m"), type: "diagram", source: "", label: `${topic} — System Diagram` },
          { id: gid("m"), type: "image", source: "", label: `${topic} — Key Components` },
        ],
        messages: [],
      }

      const newSession: Session = {
        id: gid("session"),
        question: topic,
        createdAt: new Date().toISOString(),
        blocks: [mainBlock],
        activeBlockId: mainBlockId,
      }

      setSession(newSession)
      setStep("blockActive")
    }, 1200)
  }, [inputValue, topic])

  /* ════════════ Input handler ════════════ */
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== "Enter") return
      if (step === "idle") handleTopicSubmit()
      else if (step === "awaitFollowupAnswer") handleFollowupSubmit()
    },
    [step, handleTopicSubmit, handleFollowupSubmit],
  )

  const handleSend = useCallback(() => {
    if (step === "idle") handleTopicSubmit()
    else if (step === "awaitFollowupAnswer") handleFollowupSubmit()
  }, [step, handleTopicSubmit, handleFollowupSubmit])

  /* ════════════════════════════════════════════
   *  Once the Main Block is generated, hand off
   *  to SessionView for the full block experience.
   * ════════════════════════════════════════════ */
  if (step === "blockActive" && session) {
    return <SessionView initialSession={session} />
  }

  /* ════════════ Pre-block guided chat UI ════════════ */
  const isInputDisabled = step === "askFollowups" || step === "generatingBlock"
  const hasInput = inputValue.trim().length > 0

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: COLORS.bg }}>
      {/* Scrollable transcript area */}
      <div
        ref={scrollRef}
        style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}
      >
        {/* ── Empty / idle state ── */}
        {transcript.length === 0 && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", padding: "40px" }}>
            <img
              src="/assets/logo.svg"
              alt=""
              width={44}
              height={44}
              style={{ filter: "brightness(0) invert(1)", opacity: 0.15 }}
              draggable={false}
            />
            <p style={{ fontFamily: FONTS.sans, fontSize: "18px", fontWeight: 400, color: COLORS.textDimmed }}>
              What do you want to explore?
            </p>
          </div>
        )}

        {/* ── Transcript messages ── */}
        {transcript.length > 0 && (
          <div style={{ maxWidth: "720px", width: "100%", margin: "0 auto", padding: "32px 40px 20px", display: "flex", flexDirection: "column", gap: "20px" }}>
            {transcript.map((msg) => (
              <TranscriptBubble key={msg.id} msg={msg} />
            ))}

            {/* Generating spinner */}
            {step === "generatingBlock" && (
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

      {/* ── Bottom input ── */}
      <div style={{ flexShrink: 0, padding: "12px 40px 16px", borderTop: `1px solid ${COLORS.border}` }}>
        <div style={{ maxWidth: "720px", margin: "0 auto", display: "flex", gap: "8px", alignItems: "center" }}>
          <input
            ref={inputRef}
            type="text"
            placeholder={
              step === "idle"
                ? "Type your topic, e.g. \"How does Clawdbot work?\""
                : step === "awaitFollowupAnswer"
                ? "Answer the questions above…"
                : "Generating…"
            }
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isInputDisabled}
            style={{
              flex: 1,
              background: "rgba(255,255,255,0.03)",
              border: `1px solid ${COLORS.border}`,
              borderRadius: "10px",
              padding: "10px 14px",
              color: COLORS.textPrimary,
              fontSize: "14px",
              fontFamily: FONTS.sans,
              outline: "none",
              transition: "border-color 0.15s",
              opacity: isInputDisabled ? 0.5 : 1,
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)")}
            onBlur={(e) => (e.currentTarget.style.borderColor = COLORS.border)}
          />
          <button
            onClick={handleSend}
            disabled={isInputDisabled || !hasInput}
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "10px",
              border: "none",
              background: hasInput && !isInputDisabled ? COLORS.textPrimary : "rgba(255,255,255,0.04)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: hasInput && !isInputDisabled ? "pointer" : "default",
              transition: "all 0.15s",
              flexShrink: 0,
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke={hasInput && !isInputDisabled ? "#000" : COLORS.textTertiary}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  Transcript bubble — matches existing chat message styling.
 *  Supports user / assistant / system roles.
 * ═══════════════════════════════════════════════════════════ */
function TranscriptBubble({ msg }: { msg: TranscriptMsg }) {
  if (msg.role === "system") {
    return (
      <div style={{ textAlign: "center", padding: "8px 0" }}>
        <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, fontStyle: "italic" }}>
          {msg.text}
        </span>
      </div>
    )
  }

  const isUser = msg.role === "user"

  return (
    <div style={{ display: "flex", gap: "12px" }}>
      {/* Avatar — matches MessageBubble in the existing chat */}
      <div
        style={{
          width: "32px",
          height: "32px",
          borderRadius: "50%",
          background: isUser ? "rgba(255,255,255,0.08)" : COLORS.accentDim,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          marginTop: "2px",
        }}
      >
        {isUser ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        ) : (
          <img
            src="/assets/logo.svg"
            alt=""
            width={16}
            height={16}
            style={{ filter: "brightness(0) invert(1)", opacity: 0.7 }}
          />
        )}
      </div>

      {/* Content — render simple markdown (bold, line breaks, numbered lists) */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: "15px",
            color: COLORS.textPrimary,
            lineHeight: 1.65,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          <TranscriptMarkdown text={msg.text} />
        </div>
      </div>
    </div>
  )
}

/* Simple inline markdown renderer for transcript messages.
   Handles: **bold**, line breaks, numbered lists (1. 2. 3.) */
function TranscriptMarkdown({ text }: { text: string }) {
  const lines = text.split("\n")
  return (
    <>
      {lines.map((line, i) => {
        if (line.trim() === "") return <br key={i} />
        return (
          <React.Fragment key={i}>
            {i > 0 && lines[i - 1].trim() !== "" && <br />}
            <TranscriptInline text={line} />
          </React.Fragment>
        )
      })}
    </>
  )
}

function TranscriptInline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/).map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} style={{ fontWeight: 600, color: COLORS.textPrimary }}>
              {part.slice(2, -2)}
            </strong>
          )
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}

/* ── Spinner ── */
function Spinner() {
  return (
    <div
      style={{
        width: "16px",
        height: "16px",
        border: `2px solid ${COLORS.border}`,
        borderTopColor: COLORS.accent,
        borderRadius: "50%",
        animation: "guidedSpin 0.8s linear infinite",
      }}
    >
      <style>{`@keyframes guidedSpin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
