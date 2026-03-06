"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { LengthBadge } from "@/components/blocks/SessionView"
import { UniverseBackground } from "./UniverseBackground"
import { NoiseTexture } from "./NoiseTexture"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { DARK_COLORS } from "@/context/ThemeContext"
import { FILE_INPUT_ACCEPT, isSupportedFile, isWithinSizeLimit } from "@/lib/fileUtils"
import { filesToAttached } from "@/lib/attachFiles"
import type { AttachedFile } from "@/types/file"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { useAuth } from "@/context/AuthContext"
import { MODEL_OPTIONS, MODEL_ID_TO_API, DEFAULT_MODEL_ID, type ModelOptionId, readStoredModel, writeStoredModel } from "@/lib/models"
import { startBackendSession, uploadLandingStashedFiles } from "@/lib/api"
import ContentTypePicker, { InlineContentChips, type ContentTypePickerKeyHandler } from "@/components/ui/ContentTypePicker"
import { readStoredContentTypes, writeStoredContentTypes } from "@/lib/contentTypes"

/* ——— Rotating placeholder questions ——— */
const PLACEHOLDERS = [
  /* AI / ML */
  "How to build an LLM from scratch?",
  "What do you want to learn?",
  "What is scaling law?",
  "How does backpropagation actually work?",
  "What is retrieval augmented generation?",
  "How do transformers process language?",
  "Why is RLHF important for alignment?",
  "How to fine-tune an open-source model?",
  "What makes diffusion models generate images?",
  "I want to create multiple voice agents.",
  "How does mixture of experts reduce compute?",
  "What is mechanistic interpretability?",
  "How do vision transformers see images?",
  "Explain chain-of-thought prompting.",
  "How does DPO differ from RLHF?",
  "What is test-time compute scaling?",
  "How do multimodal models fuse vision and text?",
  "What is KV-cache and why does it matter?",
  "How does LoRA make fine-tuning efficient?",
  "What are state space models like Mamba?",

  /* Computer Science / Engineering */
  "How does TCP/IP work under the hood?",
  "How to design a distributed database?",
  "What is the CAP theorem?",
  "How does a compiler turn code into machine instructions?",
  "What makes Rust memory-safe without a GC?",
  "How does a GPU parallelize computation?",
  "Explain MapReduce in simple terms.",
  "How does WebAssembly run near-native speed?",
  "What is the difference between HTTP/2 and HTTP/3?",
  "How do containers differ from virtual machines?",

  /* Physics */
  "Explain the physics of nuclear fusion.",
  "How to build Starship?",
  "Why are we building Data Centers in space?",
  "What is quantum entanglement really?",
  "How does general relativity bend spacetime?",
  "What is the Standard Model of particle physics?",
  "How do tokamaks confine plasma?",
  "What are gravitational waves and how do we detect them?",
  "Explain the double-slit experiment.",
  "Why can't anything travel faster than light?",

  /* Mathematics */
  "Explain quantum computing like I'm five.",
  "What is the Riemann Hypothesis?",
  "How does gradient descent find minimums?",
  "What are eigenvalues used for in real life?",
  "How does Fourier transform decompose signals?",
  "What is the P vs NP problem?",
  "How does topology connect to machine learning?",
  "What is information entropy?",

  /* Electrical Engineering */
  "How does a transistor actually switch?",
  "What is CMOS and why is it everywhere?",
  "How do phased array antennas steer beams?",
  "What makes GaN better than silicon for power?",
  "How does an FPGA differ from an ASIC?",
  "How do neuromorphic chips mimic the brain?",
  "What is RF signal processing?",

  /* Bioengineering / Biotech */
  "How does CRISPR-Cas9 edit genes?",
  "What are mRNA vaccines and how do they work?",
  "How do brain-computer interfaces read neurons?",
  "What is synthetic biology?",
  "How do AlphaFold predictions change drug discovery?",
  "What is optogenetics?",
  "How do organs-on-chips replace animal testing?",

  /* Aerospace / Space */
  "How does ion propulsion work?",
  "Why is orbital mechanics counterintuitive?",
  "What is the Oberth effect?",
  "How do we navigate in deep space?",
  "What makes reusable rockets economically viable?",
]

function HeroModelBadge({ value, onChange }: { value: ModelOptionId; onChange?: (v: ModelOptionId) => void }) {
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const selected = MODEL_OPTIONS.find((o) => o.id === value) ?? MODEL_OPTIONS[0]

  return (
    <div style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((p) => !p)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onMouseDown={(e) => e.preventDefault()}
        style={{
          fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
          fontSize: "11px", fontWeight: 500,
          color: hover ? "#FFFFFF" : "rgba(255,255,255,0.6)",
          background: hover ? "rgba(255,255,255,0.06)" : "transparent",
          border: `1px solid ${hover ? "rgba(255,255,255,0.1)" : "transparent"}`,
          borderRadius: "6px", padding: "4px 10px",
          cursor: "pointer", transition: "all 0.15s", outline: "none",
          whiteSpace: "nowrap",
        }}
      >
        {selected.label} ▾
      </button>

      {open && (
        <div style={{
          position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)",
          background: "rgba(0,0,0,0.9)", border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: "10px", padding: "4px", minWidth: "180px",
          boxShadow: "0 8px 32px rgba(0,0,0,0.5)", zIndex: 50,
        }}>
          {MODEL_OPTIONS.map((m) => {
            const isSelected = m.id === value
            const isUnsupported = !m.enabled
            const canSelect = !!onChange && !isUnsupported
            const optionLabel = isUnsupported ? `${m.label} (Coming soon)` : m.label
            return (
              <button
                key={m.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!canSelect || !onChange) return
                  onChange(m.id)
                  setOpen(false)
                }}
                aria-disabled={!canSelect}
                title={isUnsupported ? "Coming soon" : undefined}
                style={{
                  display: "block", width: "100%", textAlign: "left",
                  fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                  fontSize: "12px",
                  color: isSelected ? "#C47500" : isUnsupported ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.6)",
                  background: isSelected ? "rgba(196,117,0,0.12)" : "transparent",
                  border: "none", borderRadius: "6px", padding: "7px 12px",
                  cursor: canSelect ? "pointer" : "not-allowed",
                  transition: "background 0.1s", outline: "none",
                  opacity: isUnsupported ? 0.55 : 1,
                }}
                onMouseEnter={(e) => { if (!isSelected && canSelect) e.currentTarget.style.background = "rgba(255,255,255,0.04)" }}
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

function ChatBox({ active, onActiveChange, onSubmit }: { active: boolean; onActiveChange: (v: boolean) => void; onSubmit: (text: string, files?: AttachedFile[]) => void }) {
  const [inputValue, setInputValue] = useState("")
  const [typedText, setTypedText] = useState("")
  const [model, setModel] = useState<ModelOptionId>(() => readStoredModel())
  const [contentTypes, setContentTypes] = useState<string[]>(() => readStoredContentTypes())

  /* Detect @mention trigger in input text */
  const atMention = useMemo(() => {
    const match = inputValue.match(/@(\w*)$/)
    return match ? { search: match[1], fullMatch: match[0] } : null
  }, [inputValue])

  const handleTriggerConsumed = useCallback(() => {
    if (atMention) {
      setInputValue(inputValue.slice(0, inputValue.length - atMention.fullMatch.length).trimEnd())
    }
  }, [atMention, inputValue])

  const [attachHover, setAttachHover] = useState(false)
  const [globeHover, setGlobeHover] = useState(false)
  const [micHover, setMicHover] = useState(false)
  const pickerKeyRef = useRef<ContentTypePickerKeyHandler | null>(null)
  const [inputFocused, setInputFocused] = useState(false)
  const [webSearchOn, setWebSearchOn] = useState(true)
  const [lengthPreset, setLengthPreset] = useState<"short" | "medium" | "long">("medium")
  const [sendHover, setSendHover] = useState(false)
  const [attachments, setAttachments] = useState<AttachedFile[]>([])
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const idxRef = useRef(0)

  /* ——— Typewriter effect ———
     Types out each question at random speed over ~2s,
     displays for 3s (5s total), then moves to next.
     Pauses when focused or has input. Restarts fresh on blur.
  */
  useEffect(() => {
    /* Pause when typing or focused — clear placeholder text */
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    if (inputValue || inputFocused) { setTypedText(""); return }

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout>

    /* Pick a new random question to start fresh */
    let next: number
    do { next = Math.floor(Math.random() * PLACEHOLDERS.length) } while (next === idxRef.current)
    idxRef.current = next

    const typeQuestion = async () => {
      while (!cancelled) {
        const text = PLACEHOLDERS[idxRef.current]
        const charCount = text.length
        const baseDelay = 2000 / charCount

        for (let i = 1; i <= charCount; i++) {
          if (cancelled) return
          const jitter = baseDelay * (0.4 + Math.random() * 1.2)
          await new Promise<void>((r) => { timeout = setTimeout(r, jitter) })
          if (cancelled) return
          setTypedText(text.slice(0, i))
        }

        await new Promise<void>((r) => { timeout = setTimeout(r, 3000) })
        if (cancelled) return

        setTypedText("")

        await new Promise<void>((r) => { timeout = setTimeout(r, 400) })
        if (cancelled) return

        let n: number
        do { n = Math.floor(Math.random() * PLACEHOLDERS.length) } while (n === idxRef.current)
        idxRef.current = n
      }
    }

    typeQuestion()
    return () => { cancelled = true; clearTimeout(timeout) }
  }, [inputValue, inputFocused])

  /* Shared line height for consistent row sizing (font 18 × lineHeight 1.6 ≈ 29 → round to 30) */
  const ROW_H = 30

  /* Auto-resize textarea, max 2 visible lines then scroll */
  /* Microphone */
  const onTranscript = useCallback((text: string) => {
    setInputValue((prev) => prev + text)
  }, [])
  const mic = useSpeechRecognition(onTranscript)

  /* Resize + update active state whenever input changes (typing or speech) */
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return

    /* 1. Resize */
    ta.style.height = `${ROW_H}px`
    const maxH = ROW_H * 2
    const raw = ta.scrollHeight
    const needed = Math.max(ROW_H, Math.min(raw, maxH))
    ta.style.height = `${needed}px`
    ta.style.overflowY = raw > maxH ? "auto" : "hidden"

    /* Resize wrapper too */
    const wrapper = ta.parentElement
    if (wrapper) wrapper.style.height = `${needed}px`

    /* 2. Update active state (only if focused or typing) */
    /* If focused, state depends on content. If not focused, usually false (handled by onBlur). */
    if (inputFocused) {
      onActiveChange(inputValue.length > 0)
    }
  }, [inputValue, inputFocused, onActiveChange])

  /* Auto-resize textarea, max 2 visible lines then scroll */
  const handleInput = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value)
  }, [])

  /* File upload handler */
  const handleAttachClick = () => { fileInputRef.current?.click() }

  /* ——— Send → call parent onSubmit (stash + navigate to /app) ——— */
  const handleSend = useCallback(() => {
    const text = inputValue.trim()
    if (!text && attachments.length === 0) return
    const messageText = text || "See attached files."
    onSubmit(messageText, attachments.length > 0 ? attachments : undefined)
    setInputValue("")
    setAttachments([])
    const ta = textareaRef.current
    if (ta) {
      ta.style.height = `${ROW_H}px`
      ta.style.overflowY = "hidden"
      const wrapper = ta.parentElement
      if (wrapper) wrapper.style.height = `${ROW_H}px`
    }
    setAttachments([])
  }, [inputValue, attachments, onSubmit])

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files?.length) return
    const supported = Array.from(files).filter((f) => isSupportedFile(f) && isWithinSizeLimit(f))
    if (supported.length === 0) return
    const attached = await filesToAttached(supported)
    setAttachments((prev) => [...prev, ...attached])
    e.target.value = ""
  }, [])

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
    const supported = files.filter((f) => isSupportedFile(f) && isWithinSizeLimit(f))
    if (supported.length === 0) return
    const attached = await filesToAttached(supported)
    setAttachments((prev) => [...prev, ...attached])
  }, [])

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
  }, [])

  const iconColor = "rgba(255,255,255,0.5)"
  const iconColorActive = "#FFFFFF"

  return (
    <div
      data-chat-wrapper
      style={{
        width: "800px",
        maxWidth: "90vw",
        background: active ? "rgba(0, 0, 0, 0.75)" : "rgba(0, 0, 0, 0.5)",
        border: "1px solid #FFFFFF",
        borderRadius: "35px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: "20px 28px",
        gap: "12px",
        boxShadow: active
          ? "0 12px 40px rgba(0,0,0,0.6), 0 0 16px rgba(255,255,255,0.08)"
          : "none",
        transition: "background 0.4s ease-out, box-shadow 0.4s ease-out",
      }}
    >
      {/* Hidden file input for attach */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={FILE_INPUT_ACCEPT}
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {/* Attachments row — top-left, horizontal scroll when overflow */}
      {attachments.length > 0 && (
        <div style={{ display: "flex", flexDirection: "row", gap: "8px", overflowX: "auto", overflowY: "hidden", maxWidth: "100%", paddingBottom: "4px", marginBottom: "4px" }}>
          {attachments.map((f) => (
            <div key={f.id} style={{ flexShrink: 0 }}>
              <FileAttachmentCard file={f} COLORS={DARK_COLORS} onRemove={() => removeAttachment(f.id)} removable />
            </div>
          ))}
        </div>
      )}

      {/* Row 1: inline content chips + input area + typewriter placeholder */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", minHeight: `${ROW_H}px` }}>
        <InlineContentChips
          selected={contentTypes}
          onRemove={(id) => { const next = contentTypes.filter((t) => t !== id); setContentTypes(next); writeStoredContentTypes(next) }}
          isDark={true}
        />
        <div style={{ position: "relative", flex: 1, minWidth: "100px", height: `${ROW_H}px`, minHeight: `${ROW_H}px` }}>
          <textarea
            id="hero-chat-input"
            ref={textareaRef}
            value={inputValue}
            onChange={handleInput}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (atMention && pickerKeyRef.current?.handleKeyDown(e.key)) { e.preventDefault(); return }
              if (e.key === "Backspace" && !inputValue && contentTypes.length > 0) {
                e.preventDefault()
                const next = contentTypes.slice(0, -1)
                setContentTypes(next)
                writeStoredContentTypes(next)
                return
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            onFocus={() => {
              setInputFocused(true)
              if (inputValue) onActiveChange(true)
            }}
            onBlur={() => {
              setInputFocused(false)
              onActiveChange(false)
            }}
            rows={1}
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              outline: "none",
              resize: "none",
              fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
              fontSize: "18px",
              fontWeight: 400,
              color: "#FFFFFF",
              lineHeight: `${ROW_H}px`,
              padding: 0,
              margin: 0,
              height: `${ROW_H}px`,
              maxHeight: `${ROW_H * 2}px`,
              overflowY: "hidden",
              position: "relative",
              zIndex: 2,
            }}
          />

          {/* Typewriter placeholder — hidden when textarea is focused or has text */}
          {!inputValue && !inputFocused && contentTypes.length === 0 && (
            <span
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                fontSize: "18px",
                fontWeight: 400,
                color: "rgba(255, 255, 255, 0.4)",
                lineHeight: `${ROW_H}px`,
                height: `${ROW_H}px`,
                pointerEvents: "none",
                zIndex: 1,
                whiteSpace: "nowrap",
                display: "flex",
                alignItems: "center",
                boxSizing: "border-box",
              }}
            >
              {typedText}
              <span
                style={{
                  display: "inline-block",
                  width: "1.5px",
                  height: "26px",
                  background: "rgba(255,255,255,0.4)",
                  marginLeft: "1px",
                  animation: "cursorBlink 0.8s step-end infinite",
                }}
              />
            </span>
          )}
        </div>
      </div>

      {/* Row 2: buttons — same row height as text lines */}
      {/* onMouseDown preventDefault keeps focus on the textarea so onBlur doesn't fire
          when the user taps web search, attach, mic, length, or send while lifted */}
      <div
        onMouseDown={(e) => e.preventDefault()}
        style={{
          display: "flex",
          alignItems: "center",
          height: `${ROW_H}px`,
          flexShrink: 0,
        }}
      >
        {/* Left icons */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: 0, justifyContent: "flex-start" }}>
          {/* Attach — hover white, click opens file picker */}
          <button
            onClick={handleAttachClick}
            onMouseEnter={() => setAttachHover(true)}
            onMouseLeave={() => setAttachHover(false)}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex" }}
            aria-label="Attach file"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={attachHover ? iconColorActive : iconColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
          </button>
          {/* @ Content type picker */}
          <ContentTypePicker
            selected={contentTypes}
            onChange={(ids) => { setContentTypes(ids); writeStoredContentTypes(ids) }}
            isDark={true}
            COLORS={DARK_COLORS}
            triggerSearch={atMention?.search}
            onTriggerConsumed={handleTriggerConsumed}
            keyHandlerRef={pickerKeyRef}
          />
          {/* Web Search Toggle — pill button, toggles on/off */}
          <button
            onClick={() => setWebSearchOn((prev) => !prev)}
            onMouseEnter={() => setGlobeHover(true)}
            onMouseLeave={() => setGlobeHover(false)}
            style={{
              width: "33px",
              height: "34px",
              borderRadius: "25px",
              background: webSearchOn ? "rgba(255, 255, 255, 0.7)" : "transparent",
              border: webSearchOn ? "1px solid #FFFFFF" : "1px solid transparent",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "background 0.2s, border 0.2s",
            }}
            aria-label="Web search"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={webSearchOn ? "#000000" : globeHover ? iconColorActive : iconColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
          </button>
        </div>

        {/* Center: Model selector */}
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <HeroModelBadge value={model} onChange={(v) => { setModel(v); writeStoredModel(v) }} />
        </div>

        {/* Right icons */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: 0, justifyContent: "flex-end" }}>
          {/* Length preset — left of mic, same popup style as model selector */}
          <LengthBadge value={lengthPreset} onChange={setLengthPreset} />
          {/* Microphone — hover white, active = red glow when recording */}
          <button
            onClick={mic.toggle}
            onMouseEnter={() => setMicHover(true)}
            onMouseLeave={() => setMicHover(false)}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              filter: mic.active ? "drop-shadow(0 0 6px #C47500)" : "none",
              transition: "filter 0.2s",
            }}
            aria-label="Voice input"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke={mic.active ? "#C47500" : micHover ? iconColorActive : iconColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transition: "stroke 0.2s" }}
            >
              <rect x="9" y="1" width="6" height="12" rx="3" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          </button>
          {/* Send button — dimmed when empty, lights up when input has text */}
          {(() => {
            const hasInput = inputValue.length > 0 || attachments.length > 0
            const lit = hasInput && sendHover
            return (
              <button
                onClick={handleSend}
                onMouseEnter={() => setSendHover(true)}
                onMouseLeave={() => setSendHover(false)}
                disabled={!hasInput}
                style={{
                  width: "35px",
                  height: "35px",
                  borderRadius: "50%",
                  background: "rgba(255, 255, 255, 0.7)",
                  border: "none",
                  outline: "none",
                  padding: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: hasInput ? "pointer" : "default",
                  opacity: hasInput ? 1 : 0.3,
                  boxShadow: lit
                    ? "0px 0px 0px 4px rgba(255, 255, 255, 0.5), inset 0px 0px 2px 4px #FFFFFF"
                    : hasInput
                      ? "0px 0px 0px 4px rgba(255, 255, 255, 0.25), inset 0px 0px 2px 3px rgba(255, 255, 255, 0.8)"
                      : "none",
                  transition: "opacity 0.2s, box-shadow 0.2s",
                }}
                aria-label="Send"
              >
                {/* Polygon arrow from assets — black default, white on hover */}
                <img
                  src={lit ? "/assets/send_white.svg" : "/assets/send_black.svg"}
                  alt="Send"
                  width={14}
                  height={19}
                  style={{
                    display: "block",
                    transition: "opacity 0.2s",
                  }}
                />
              </button>
            )
          })()}
        </div>
      </div>
    </div>
  )
}

export function Hero() {
  const router = useRouter()
  const { user, loading, openLoginModal } = useAuth()
  /* ——— Chat active state (hover OR typing OR textarea focused) ——— */
  const [chatActive, setChatActive] = useState(false)
  const [creatingSession, setCreatingSession] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const pendingSubmitRef = useRef<{ text: string; files?: AttachedFile[] } | null>(null)

  const doSubmit = useCallback((text: string, files?: AttachedFile[]) => {
    const question = text.trim()
    if (!question && !files?.length) return

    const messageText = question || "See attached files."
    setChatActive(false)
    setCreateError(null)

    if (files?.length) {
      try {
        sessionStorage.setItem(
          "fp-landing-attachments",
          JSON.stringify(files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, dataUrl: f.dataUrl, base64: f.base64 }))),
        )
      } catch {
        /* Ignore quota errors */
      }
    }

    setCreatingSession(true)
    void (async () => {
      try {
        const filesForApi = await uploadLandingStashedFiles()
        const heroModel = readStoredModel()
        const heroContentTypes = readStoredContentTypes()
        const run = await startBackendSession({
          question: messageText,
          webSearch: true,
          explanationDepth: "Medium",
          topicName: messageText,
          model: MODEL_ID_TO_API[heroModel],
          files: filesForApi ?? undefined,
          requestedContentTypes: heroContentTypes.length > 0 ? heroContentTypes : undefined,
        })
        if (run.sessionId) {
          window.location.href = `/session?id=${encodeURIComponent(run.sessionId)}`
          return
        }
      } catch {
        setCreatingSession(false)
        setCreateError("Could not start session. Try again.")
        router.push(`/app?q=${encodeURIComponent(messageText)}`)
      }
    })()
  }, [router])

  /* After user logs in, auto-submit any pending message */
  useEffect(() => {
    if (!loading && user && pendingSubmitRef.current) {
      const { text, files } = pendingSubmitRef.current
      pendingSubmitRef.current = null
      doSubmit(text, files)
    }
  }, [loading, user, doSubmit])

  const handleHeroSubmit = useCallback((text: string, files?: AttachedFile[]) => {
    if (loading) return
    if (!user) {
      pendingSubmitRef.current = { text, files }
      openLoginModal("Sign in to start a chat session.")
      return
    }
    doSubmit(text, files)
  }, [loading, user, openLoginModal, doSubmit])

  /* ——— Mouse parallax — direct DOM refs for performance (no React re-renders) ——— */
  const sectionRef = useRef<HTMLDivElement>(null)
  const circleRef = useRef<HTMLDivElement>(null)
  const triangleRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    let raf: number
    const target = { x: 0, y: 0 }
    const current = { x: 0, y: 0 }

    const handleMove = (e: MouseEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1
      target.y = (e.clientY / window.innerHeight) * 2 - 1
    }

    const tick = () => {
      current.x += (target.x - current.x) * 0.04
      current.y += (target.y - current.y) * 0.04
      /* Direct DOM writes — no setState, no re-renders */
      if (circleRef.current) {
        circleRef.current.style.transform =
          `translate(calc(-50% + ${current.x * 8}px), calc(-35% + ${current.y * 6}px))`
      }
      if (triangleRef.current) {
        triangleRef.current.style.transform =
          `translateX(calc(-50% + ${current.x * -5}px)) translateY(${current.y * -4}px)`
      }
      raf = requestAnimationFrame(tick)
    }

    window.addEventListener("mousemove", handleMove)
    raf = requestAnimationFrame(tick)

    return () => {
      window.removeEventListener("mousemove", handleMove)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <section
      ref={sectionRef}
      className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden bg-black"
    >
      {/* ——— CSS Keyframes ——— */}
      <style>{`
        @keyframes starBreathe {
          0%, 100% { transform: scale(1); opacity: 1; }
          50%      { transform: scale(1.04); opacity: 0.92; }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.7; }
          50%      { transform: scale(1.1); opacity: 1; }
        }
        @keyframes flareSpin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes flareSpinReverse {
          from { transform: rotate(360deg); }
          to   { transform: rotate(0deg); }
        }
        @keyframes horizonPulse {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.85; }
        }
        @keyframes cursorBlink {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0; }
        }
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(30px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* 
        Main Background Gradient
        - First gradient: The "Diamond/Horizon" eye shape. 
        - Second gradient: The "Core/Sun" perfect circle.
      */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background: `
            radial-gradient(85% 25% at 50% 50%, rgba(140, 90, 26, 0.4) 30%, transparent 100%), 
            radial-gradient(circle 150px at 50% 50%, #FEF2C2 13%, #FFE88A 24.05%, #8C5A1A 35.45%, #000000 100%)
          `,
          backgroundBlendMode: "screen, normal",
          filter: "blur(1px)",
          width: "100%",
          height: "100%",
          animation: "horizonPulse 8s ease-in-out infinite",
        }}
      />

      {/* Dynamic Universe Noise Layer */}
      <UniverseBackground />

      {/* Static Noise Texture Overlay */}
      <NoiseTexture />

      {/* Geometric Elements (Circle & Triangle) */}
      {/* Circle — subtle mouse parallax (ref-driven, no re-renders) */}
      <div
        ref={circleRef}
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(890px, 90vh)",
          height: "min(890px, 90vh)",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -35%)",
          border: "8px solid #C47500",
          borderRadius: "50%",
          boxSizing: "border-box",
          filter: "blur(50px)",
          willChange: "transform",
        }}
      />

      {/* Triangle — subtle mouse parallax (ref-driven, opposite direction) */}
      <svg
        ref={triangleRef}
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(1100px, 140vh)",
          height: "min(1000px, 140vh)",
          left: "50%",
          bottom: "0",
          transform: "translateX(-50%)",
          filter: "blur(35px)",
          willChange: "transform",
        }}
        viewBox="0 0 1313 1313"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMax meet"
      >
        <path
          d="M656.5 0 L1313 1313 L0 1313 Z"
          stroke="#C47500"
          strokeWidth="8"
          fill="none"
        />
      </svg>

      {/* The Star - Central Visual Anchor */}
      <div className="relative w-[180px] h-[180px] flex items-center justify-center z-10">

        {/* Star Core — breathing animation */}
        <div
          className="absolute w-full h-full rounded-full z-10"
          style={{
            background: "radial-gradient(50% 50% at 50% 50%, #C47500 0%, #E9C386 100%)",
            boxShadow: "inset 0px 0px 15px 2px rgba(255, 255, 255, 0.7)",
            filter: "blur(1px)",
            /* No animation — star core stays solid */
          }}
        />

        {/* Flare / Lava Layer 1 — slow clockwise rotation */}
        <div
          className="absolute z-[15] pointer-events-none"
          style={{
            width: "180px",
            height: "180px",
            borderRadius: "50%",
            overflow: "hidden",
            animation: "flareSpin 35s linear infinite",
          }}
        >
          <svg
            width="180"
            height="180"
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: "blur(15px)" }}
          >
            <defs>
              <clipPath id="starClip1">
                <circle cx="90" cy="90" r="85" />
              </clipPath>
            </defs>
            <g clipPath="url(#starClip1)">
              {/* Dots */}
              <circle cx="72" cy="58" r="6" fill="#C9C9C9" opacity="0.7" />
              <circle cx="110" cy="75" r="4" fill="#C9C9C9" opacity="0.5" />
              <circle cx="55" cy="100" r="5" fill="#C9C9C9" opacity="0.6" />
              <circle cx="125" cy="105" r="7" fill="#C9C9C9" opacity="0.55" />
              <circle cx="90" cy="62" r="3" fill="#C9C9C9" opacity="0.8" />
              <circle cx="68" cy="125" r="5" fill="#C9C9C9" opacity="0.45" />
              {/* Lava veins */}
              <path d="M50 65 Q65 55 80 70 T110 68" stroke="#C9C9C9" strokeWidth="2.5" opacity="0.5" fill="none" />
              <path d="M65 95 Q80 80 100 90 T130 85" stroke="#C9C9C9" strokeWidth="2" opacity="0.45" fill="none" />
              <path d="M40 88 Q58 100 75 92 T105 100" stroke="#C9C9C9" strokeWidth="1.8" opacity="0.4" fill="none" />
              <path d="M70 110 Q90 95 110 108 T140 100" stroke="#C9C9C9" strokeWidth="2.2" opacity="0.35" fill="none" />
              {/* Blobs */}
              <ellipse cx="78" cy="82" rx="12" ry="8" fill="#C9C9C9" opacity="0.2" transform="rotate(-25 78 82)" />
              <ellipse cx="108" cy="92" rx="10" ry="14" fill="#C9C9C9" opacity="0.18" transform="rotate(15 108 92)" />
              <ellipse cx="95" cy="68" rx="14" ry="6" fill="#C9C9C9" opacity="0.22" transform="rotate(30 95 68)" />
              {/* Sparks */}
              <circle cx="48" cy="92" r="1.5" fill="#C9C9C9" opacity="0.85" />
              <circle cx="132" cy="78" r="1.5" fill="#C9C9C9" opacity="0.8" />
              <circle cx="88" cy="50" r="2" fill="#C9C9C9" opacity="0.6" />
            </g>
          </svg>
        </div>

        {/* Flare / Lava Layer 2 — slow counter-clockwise, different patterns */}
        <div
          className="absolute z-[14] pointer-events-none"
          style={{
            width: "180px",
            height: "180px",
            borderRadius: "50%",
            overflow: "hidden",
            animation: "flareSpinReverse 45s linear infinite",
            opacity: 0.6,
          }}
        >
          <svg
            width="180"
            height="180"
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: "blur(14px)" }}
          >
            <defs>
              <clipPath id="starClip2">
                <circle cx="90" cy="90" r="85" />
              </clipPath>
            </defs>
            <g clipPath="url(#starClip2)">
              {/* Different pattern set — offset positions for organic feel */}
              <circle cx="100" cy="65" r="5" fill="#C9C9C9" opacity="0.6" />
              <circle cx="60" cy="85" r="4" fill="#C9C9C9" opacity="0.55" />
              <circle cx="120" cy="115" r="6" fill="#C9C9C9" opacity="0.5" />
              <circle cx="80" cy="130" r="3" fill="#C9C9C9" opacity="0.7" />
              <circle cx="45" cy="70" r="4" fill="#C9C9C9" opacity="0.45" />
              {/* Veins */}
              <path d="M60 70 Q78 60 95 75 T125 72" stroke="#C9C9C9" strokeWidth="2" opacity="0.45" fill="none" />
              <path d="M45 105 Q65 90 85 100 T120 95" stroke="#C9C9C9" strokeWidth="1.8" opacity="0.4" fill="none" />
              <path d="M75 50 Q90 65 82 80" stroke="#C9C9C9" strokeWidth="2.2" opacity="0.5" fill="none" />
              <path d="M105 120 Q118 108 130 120" stroke="#C9C9C9" strokeWidth="1.5" opacity="0.4" fill="none" />
              {/* Blobs */}
              <ellipse cx="70" cy="95" rx="10" ry="7" fill="#C9C9C9" opacity="0.18" transform="rotate(20 70 95)" />
              <ellipse cx="115" cy="80" rx="8" ry="12" fill="#C9C9C9" opacity="0.15" transform="rotate(-35 115 80)" />
              <ellipse cx="90" cy="115" rx="11" ry="5" fill="#C9C9C9" opacity="0.2" transform="rotate(10 90 115)" />
              {/* Sparks */}
              <circle cx="135" cy="95" r="1.5" fill="#C9C9C9" opacity="0.75" />
              <circle cx="55" cy="55" r="1" fill="#C9C9C9" opacity="0.8" />
              <circle cx="110" cy="45" r="1.5" fill="#C9C9C9" opacity="0.65" />
              <circle cx="70" cy="140" r="1" fill="#C9C9C9" opacity="0.7" />
            </g>
          </svg>
        </div>

        {/* Internal Glow Ring — pulse animation */}
        <div
          className="absolute w-[120px] h-[126px] rounded-full z-20"
          style={{
            border: "2px solid #C9C9C9",
            filter: "blur(7.5px)",
            animation: "ringPulse 4s ease-in-out infinite",
          }}
        />
      </div>

      {/* ——— Hero Text: "First Principle" + subtitle ———
          "First Principle" is vertically centered (same as star / HOME indicator).
          Subtitle sits below it with 7px gap, left-aligned.
      */}
      <div
        style={{
          position: "absolute",
          left: "80px",
          /* Center only the title (80px tall) at 50% — subtitle hangs below */
          top: "calc(50% - 40px)",
          zIndex: 30,
          animation: "fadeSlideUp 0.8s ease-out both",
          animationDelay: "0.3s",
        }}
      >
        <h1
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "80px",
            fontWeight: 600,
            color: "#FFFFFF",
            lineHeight: "1",
            margin: 0,
          }}
        >
          First Principle
        </h1>
        <p
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "25px",
            fontWeight: 400,
            color: "#FFFFFF",
            lineHeight: "1.4",
            margin: 0,
            marginTop: "7px",
            whiteSpace: "nowrap",
          }}
        >
          Think like a scientist. Learn anything from<br />
          the fundamental truth.
        </p>
      </div>

      {/* ——— Dark scrim overlay when chatbox area is active ———
          Covers everything including "First Principle" text (z-30).
          Simple color overlay — no blur on stars/geometry.
      */}
      <div
        onClick={() => {
          /* Click outside → blur textarea → exits lifted view but keeps text */
          const ta = document.querySelector<HTMLTextAreaElement>("#hero-chat-input")
          if (ta) ta.blur()
        }}
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(0, 0, 0, 0.45)",
          zIndex: 35,
          opacity: chatActive ? 1 : 0,
          transition: "opacity 0.4s ease-out",
          pointerEvents: chatActive ? "auto" : "none",
          cursor: "default",
        }}
      />

      {/* ——— Heading + ChatBox wrapper ———
          Bottom-anchored. Hover lifts entire group up + shows overlay.
          Stays active while typing or textarea focused.
      */}
      <div
        onClick={(e) => {
          /* Only focus textarea if clicking the chatbox background/input area,
             NOT if clicking a button, icon, or other interactive element */
          const target = e.target as HTMLElement
          if (
            target.closest("[data-chat-wrapper]") &&
            !target.closest("button") &&
            !target.closest("a") &&
            !target.closest("svg")
          ) {
            const ta = document.querySelector<HTMLTextAreaElement>("#hero-chat-input")
            if (ta) ta.focus()
          }
        }}
        style={{
          position: "absolute",
          left: "50%",
          bottom: "calc(50% - 317px)",
          transform: `translateX(-50%) translateY(${chatActive ? -100 : 0}px)`,
          zIndex: 40,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "30px",
          transition: "transform 0.4s ease-out",
        }}
      >
        <div style={{ animation: "fadeSlideUp 0.8s ease-out both", animationDelay: "0.6s" }}>
          <span
            style={{
              fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
              fontSize: "35px",
              fontWeight: 600,
              color: "#FFFFFF",
              whiteSpace: "nowrap",
              textAlign: "center",
              display: "block",
              opacity: chatActive ? 0 : 1,
              transition: "opacity 0.4s ease-out",
            }}
          >
            How does everything work?
          </span>
        </div>
        <div style={{ animation: "fadeSlideUp 0.8s ease-out both", animationDelay: "0.9s" }}>
          <ChatBox active={chatActive} onActiveChange={setChatActive} onSubmit={handleHeroSubmit} />
        </div>
      </div>

      {/* Full-screen overlay while creating session → direct navigate to /session?id=... */}
      {creatingSession && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(0,0,0,0.85)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 20,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              border: "3px solid rgba(255,255,255,0.2)",
              borderTopColor: "#fff",
              borderRadius: "50%",
              animation: "flareSpin 0.8s linear infinite",
            }}
          />
          <p
            style={{
              fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
              fontSize: 16,
              fontWeight: 500,
              color: "#fff",
              margin: 0,
            }}
          >
            Creating your exploration…
          </p>
          {createError && (
            <p style={{ fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif", fontSize: 14, color: "rgba(255,255,255,0.8)", margin: 0 }}>
              {createError}
            </p>
          )}
        </div>
      )}

    </section>
  )
}
