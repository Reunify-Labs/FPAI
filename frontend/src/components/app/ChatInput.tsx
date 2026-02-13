"use client"

import { memo, useState, useRef, useCallback, type ChangeEvent } from "react"
import { useChat } from "@/context/ChatContext"
import { useTypewriter } from "@/hooks/useTypewriter"
import { useAutoResize } from "@/hooks/useAutoResize"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { FONTS, ROW_HEIGHT } from "@/lib/constants"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { LengthBadge } from "@/components/blocks/SessionView"
import type { MessageAttachment, UploadedTextAttachment } from "@/types/chat"
import { parseTextAttachments, TEXT_FILE_INPUT_ACCEPT } from "@/lib/textAttachments"

/* ═══════════════════════════════════════════════════════════
 *  ChatInput — memoized input component with typewriter,
 *  auto-resize, speech recognition, attach, web search, send.
 *  Reads/writes input value via ChatContext to persist across views.
 * ═══════════════════════════════════════════════════════════ */

const ChatInput = memo(function ChatInput() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const { state, setInputValue, setInputFeatures, addConversation, sendMessage } = useChat()
  const bg = isDark ? "#0A0A0A" : COLORS.modalBg
  const border = isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.18)"
  const borderFocused = isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.28)"
  const borderHover = isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.24)"
  const bgHover = isDark ? "#0E0E0E" : COLORS.sidebarBg
  const { inputValue, inputFeatures, activeView, isSending } = state

  const [inputFocused, setInputFocused] = useState(false)
  const [attachHover, setAttachHover] = useState(false)
  const [globeHover, setGlobeHover] = useState(false)
  const [micHover, setMicHover] = useState(false)
  const [sendHover, setSendHover] = useState(false)
  const [pendingAttachments, setPendingAttachments] = useState<UploadedTextAttachment[]>([])
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /* Typewriter — paused when focused or has input */
  const typedText = useTypewriter(!!inputValue || inputFocused)

  /* Auto-resize textarea */
  const { textareaRef, handleChange } = useAutoResize(setInputValue)

  /* Speech recognition */
  const onTranscript = useCallback(
    (text: string) => setInputValue(inputValue + text),
    [inputValue, setInputValue],
  )
  const mic = useSpeechRecognition(onTranscript)

  const handleAttachClick = useCallback(() => fileInputRef.current?.click(), [])

  const hasInput = inputValue.length > 0
  const lit = hasInput && sendHover
  const getConversationTitle = useCallback(
    (text: string) => (text.length > 44 ? `${text.slice(0, 44).trimEnd()}...` : text),
    [],
  )

  const handleFileInputChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files
    const files = fileList ? Array.from(fileList) : []
    event.target.value = ""
    if (!files.length) return

    const { accepted, rejectedNames } = await parseTextAttachments(files)
    if (accepted.length > 0) {
      setPendingAttachments((prev) => {
        const byKey = new Map(prev.map((item) => [`${item.name}:${item.type}`, item]))
        for (const item of accepted) {
          byKey.set(`${item.name}:${item.type}`, item)
        }
        return Array.from(byKey.values())
      })
    }

    if (rejectedNames.length > 0) {
      const preview = rejectedNames.slice(0, 3).join(", ")
      const suffix = rejectedNames.length > 3 ? ` +${rejectedNames.length - 3} more` : ""
      setAttachmentNotice(`Skipped unsupported files: ${preview}${suffix}`)
    } else {
      setAttachmentNotice(null)
    }
  }, [])

  const removePendingAttachment = useCallback((name: string, type: string) => {
    setPendingAttachments((prev) => prev.filter((item) => !(item.name === name && item.type === type)))
  }, [])

  const handleSend = useCallback(async () => {
    const content = inputValue.trim()
    if (!content || isSending) return

    const textAttachments = pendingAttachments.length > 0 ? pendingAttachments : undefined
    const messageAttachments: MessageAttachment[] | undefined =
      pendingAttachments.length > 0
        ? pendingAttachments.map((attachment) => ({
            name: attachment.name,
            type: attachment.type,
            url: "",
          }))
        : undefined

    let conversationId: string
    if (activeView.startsWith("chat-")) {
      conversationId = activeView.replace("chat-", "")
    } else {
      conversationId = addConversation(getConversationTitle(content)).id
    }

    setInputValue("")
    setPendingAttachments([])
    setAttachmentNotice(null)
    await sendMessage(conversationId, content, messageAttachments, textAttachments)
  }, [
    inputValue,
    isSending,
    pendingAttachments,
    activeView,
    addConversation,
    getConversationTitle,
    setInputValue,
    sendMessage,
  ])

  const effectiveBorder = inputFocused ? borderFocused : border

  return (
    <div
      style={{
        width: "720px",
        maxWidth: "85vw",
        background: inputFocused ? bgHover : bg,
        border: `1px solid ${effectiveBorder}`,
        borderRadius: "24px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: "18px 24px",
        gap: "12px",
        transition: "border-color 0.3s, background 0.3s",
      }}
      onMouseEnter={(e) => {
        if (!inputFocused) {
          e.currentTarget.style.borderColor = borderHover
          e.currentTarget.style.background = bgHover
        }
      }}
      onMouseLeave={(e) => {
        if (!inputFocused) {
          e.currentTarget.style.borderColor = border
          e.currentTarget.style.background = bg
        }
      }}
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={TEXT_FILE_INPUT_ACCEPT}
        style={{ display: "none" }}
        onChange={(e) => {
          void handleFileInputChange(e)
        }}
      />

      {/* Row 1: Input area + typewriter placeholder */}
      <div style={{ position: "relative", height: `${ROW_HEIGHT}px`, minHeight: `${ROW_HEIGHT}px` }}>
        <textarea
          ref={textareaRef}
          value={inputValue}
          onChange={handleChange}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              void handleSend()
            }
          }}
          onFocus={() => setInputFocused(true)}
          onBlur={() => setInputFocused(false)}
          rows={1}
          aria-label="Message input"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            outline: "none",
            resize: "none",
            fontFamily: FONTS.sans,
            fontSize: "16px",
            fontWeight: 400,
            color: COLORS.textPrimary,
            lineHeight: `${ROW_HEIGHT}px`,
            padding: 0,
            margin: 0,
            height: `${ROW_HEIGHT}px`,
            maxHeight: `${ROW_HEIGHT * 2}px`,
            overflowY: "hidden",
            position: "relative",
            zIndex: 2,
          }}
        />

        {/* Typewriter placeholder */}
        {!inputValue && !inputFocused && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              fontFamily: FONTS.sans,
              fontSize: "16px",
              fontWeight: 400,
              color: COLORS.textDimmed,
              lineHeight: `${ROW_HEIGHT}px`,
              height: `${ROW_HEIGHT}px`,
              pointerEvents: "none",
              zIndex: 1,
              whiteSpace: "nowrap",
              display: "flex",
              alignItems: "center",
            }}
          >
            {typedText}
            <span
              style={{
                display: "inline-block",
                width: "1.5px",
                height: "22px",
                background: COLORS.textDimmed,
                marginLeft: "1px",
                animation: "cursorBlink 0.8s step-end infinite",
              }}
            />
          </span>
        )}
      </div>

      {(pendingAttachments.length > 0 || attachmentNotice) && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          {pendingAttachments.length > 0 && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {pendingAttachments.map((attachment) => (
                <button
                  key={`${attachment.name}:${attachment.type}`}
                  type="button"
                  onClick={() => removePendingAttachment(attachment.name, attachment.type)}
                  style={{
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: "8px",
                    background: "transparent",
                    color: COLORS.textSecondary,
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    padding: "4px 8px",
                    cursor: "pointer",
                  }}
                  aria-label={`Remove ${attachment.name}`}
                >
                  {attachment.name} ×
                </button>
              ))}
            </div>
          )}
          {attachmentNotice && (
            <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
              {attachmentNotice}
            </p>
          )}
        </div>
      )}

      {/* Row 2: Action buttons */}
      <div
        onMouseDown={(e) => {
          const t = e.target as HTMLElement
          if (t.closest?.("select") || t.closest?.("button")) return
          e.preventDefault()
        }}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: `${ROW_HEIGHT}px`,
          flexShrink: 0,
        }}
      >
        {/* Left: Attach + Web search */}
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          {/* Attach */}
          <button
            onClick={handleAttachClick}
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
            onClick={() => setInputFeatures({ webSearch: !inputFeatures.webSearch })}
            onMouseEnter={() => setGlobeHover(true)}
            onMouseLeave={() => setGlobeHover(false)}
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "25px",
              background: inputFeatures.webSearch ? "rgba(255, 255, 255, 0.7)" : "transparent",
              border: inputFeatures.webSearch ? "1px solid #FFFFFF" : "1px solid transparent",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "background 0.2s, border 0.2s",
            }}
            aria-label="Toggle web search"
            aria-pressed={inputFeatures.webSearch}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={inputFeatures.webSearch ? "#000000" : globeHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
          </button>
        </div>

        {/* Right: Length + Mic + Send */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {/* Length preset — left of mic, same popup style as model selector */}
          <LengthBadge value={inputFeatures.lengthPreset ?? "medium"} onChange={(v) => setInputFeatures({ lengthPreset: v })} />
          {/* Mic */}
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
              filter: mic.active ? `drop-shadow(0 0 6px ${COLORS.accent})` : "none",
              transition: "filter 0.2s",
            }}
            aria-label={mic.active ? "Stop recording" : "Start voice input"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={mic.active ? COLORS.accent : micHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <rect x="9" y="1" width="6" height="12" rx="3" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
          </button>

          {/* Send */}
          <button
            onClick={() => void handleSend()}
            onMouseEnter={() => setSendHover(true)}
            onMouseLeave={() => setSendHover(false)}
            disabled={!hasInput || isSending}
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "50%",
              background: isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)",
              border: "none",
              outline: "none",
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: hasInput && !isSending ? "pointer" : "default",
              opacity: hasInput && !isSending ? 1 : 0.25,
              boxShadow: lit
                ? isDark
                  ? "0px 0px 0px 4px rgba(255,255,255,0.5), inset 0px 0px 2px 4px #FFFFFF"
                  : "0px 0px 0px 4px rgba(0,0,0,0.3), inset 0px 0px 2px 4px rgba(0,0,0,0.6)"
                : hasInput
                ? isDark
                  ? "0px 0px 0px 4px rgba(255,255,255,0.25), inset 0px 0px 2px 3px rgba(255,255,255,0.8)"
                  : "0px 0px 0px 4px rgba(0,0,0,0.15), inset 0px 0px 2px 3px rgba(0,0,0,0.4)"
                : "none",
              transition: "opacity 0.2s, box-shadow 0.2s",
            }}
            aria-label={isSending ? "Sending message" : "Send message"}
          >
            <img
              src={isDark ? (lit ? "/assets/send_white.svg" : "/assets/send_black.svg") : (lit ? "/assets/send_black.svg" : "/assets/send_white.svg")}
              alt=""
              width={12}
              height={16}
              style={{ display: "block", transition: "opacity 0.2s" }}
            />
          </button>
        </div>
      </div>
    </div>
  )
})

export default ChatInput
