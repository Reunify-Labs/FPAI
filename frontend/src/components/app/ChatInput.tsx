"use client"

import { memo, useState, useRef, useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"
import { useChat } from "@/context/ChatContext"
import { useTypewriter } from "@/hooks/useTypewriter"
import { useAutoResize } from "@/hooks/useAutoResize"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { FONTS, ROW_HEIGHT } from "@/lib/constants"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { LengthBadge, ModelBadge } from "@/components/blocks/SessionView"
import { DEFAULT_MODEL_ID, type ModelOptionId } from "@/lib/models"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { FILE_INPUT_ACCEPT, isSupportedFile, isWithinSizeLimit } from "@/lib/fileUtils"
import { attachedToMessageFormat } from "@/lib/attachFiles"
import { usePreparedAttachments } from "@/hooks/usePreparedAttachments"
import { useAuth } from "@/context/AuthContext"
import ContentTypePicker, { InlineContentChips, type ContentTypePickerKeyHandler } from "@/components/ui/ContentTypePicker"
import { readStoredModel, writeStoredModel } from "@/lib/models"
import { readStoredContentTypes, writeStoredContentTypes, buildContentTypeAutoPrompt } from "@/lib/contentTypes"

/* ═══════════════════════════════════════════════════════════
 *  ChatInput — memoized input component with typewriter,
 *  auto-resize, speech recognition, attach, web search, send.
 *  Reads/writes input value via ChatContext to persist across views.
 * ═══════════════════════════════════════════════════════════ */

const ChatInput = memo(function ChatInput() {
  const router = useRouter()
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const { user, loading, openLoginModal } = useAuth()
  const { state, setInputValue, setInputFeatures, addConversation, deleteConversation, sendMessage } = useChat()
  const bg = exp1.active ? "rgba(18,18,24,0.6)" : isDark ? "#0A0A0A" : COLORS.modalBg
  const border = exp1.active ? "rgba(255,255,255,0.08)" : isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.18)"
  const borderFocused = exp1.active ? "rgba(212,168,83,0.3)" : isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.28)"
  const borderHover = exp1.active ? "rgba(255,255,255,0.12)" : isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.24)"
  const bgHover = exp1.active ? "rgba(22,22,30,0.7)" : isDark ? "#0E0E0E" : COLORS.sidebarBg
  const { inputValue, inputFeatures, activeView, isSending } = state

  /* Restore model + content types from localStorage on mount */
  const initializedRef = useRef(false)
  if (!initializedRef.current) {
    initializedRef.current = true
    if (typeof window !== "undefined") {
      const storedModel = readStoredModel()
      if (storedModel !== (inputFeatures.selectedModel ?? DEFAULT_MODEL_ID)) {
        // defer to avoid dispatch during render
        queueMicrotask(() => setInputFeatures({ selectedModel: storedModel }))
      }
      const storedTypes = readStoredContentTypes()
      if (storedTypes.length > 0 && !inputFeatures.requestedContentTypes?.length) {
        queueMicrotask(() => setInputFeatures({ requestedContentTypes: storedTypes }))
      }
    }
  }

  /* Detect @mention trigger in input text */
  const atMention = useMemo(() => {
    const match = inputValue.match(/@(\w*)$/)
    return match ? { search: match[1], fullMatch: match[0] } : null
  }, [inputValue])

  const handleTriggerConsumed = useCallback(() => {
    if (atMention) {
      setInputValue(inputValue.slice(0, inputValue.length - atMention.fullMatch.length).trimEnd())
    }
  }, [atMention, inputValue, setInputValue])

  const [inputFocused, setInputFocused] = useState(false)
  const [attachHover, setAttachHover] = useState(false)
  const [globeHover, setGlobeHover] = useState(false)
  const [micHover, setMicHover] = useState(false)
  const [sendHover, setSendHover] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pickerKeyRef = useRef<ContentTypePickerKeyHandler | null>(null)
  const localSendInFlightRef = useRef(false)
  const {
    attachments,
    setAttachments,
    addFiles,
    removeAttachment,
    retryAttachment,
    clearAttachments,
    isPreparing,
    hasFailed,
    canSend,
    preparedUploadIds,
    preparedBundleId,
  } = usePreparedAttachments()

  /* Typewriter — paused when focused or has input */
  const typedText = useTypewriter(!!inputValue || inputFocused)

  /* Auto-resize textarea */
  const { textareaRef, handleChange, inputHeight } = useAutoResize(setInputValue, inputValue)

  /* Speech recognition */
  const onTranscript = useCallback(
    (text: string) => setInputValue(inputValue + text),
    [inputValue, setInputValue],
  )
  const mic = useSpeechRecognition(onTranscript)

  const handleAttachClick = useCallback(() => fileInputRef.current?.click(), [])

  const hasContentTypes = (inputFeatures.requestedContentTypes?.length ?? 0) > 0
  const hasInput = inputValue.length > 0 || attachments.length > 0 || hasContentTypes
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
    const supported = files.filter((f) => isSupportedFile(f) && isWithinSizeLimit(f))
    if (supported.length === 0) return
    await addFiles(supported)
  }, [addFiles])

  const getConversationTitle = useCallback(
    (text: string) => (text.length > 44 ? `${text.slice(0, 44).trimEnd()}...` : text),
    [],
  )

  const handleSend = useCallback(async () => {
    if (loading || !user) {
      openLoginModal("Sign in to send messages.")
      return
    }

    if (localSendInFlightRef.current || isSending) return

    const content = inputValue.trim()
    if (!content && attachments.length === 0 && !hasContentTypes) return
    if (!canSend) return

    // Auto-generate prompt when user selected content types but typed nothing
    const messageText = content
      || (hasContentTypes ? buildContentTypeAutoPrompt(inputFeatures.requestedContentTypes!) : "See attached files.")
    const msgAttachments = attachments.length > 0 ? attachedToMessageFormat(attachments) : undefined
    const previousInputValue = inputValue
    const previousAttachments = attachments

    localSendInFlightRef.current = true
    let createdConversationId: string | null = null
    try {
      let conversationId: string
      if (activeView.startsWith("chat-")) {
        conversationId = activeView.replace("chat-", "")
      } else {
        const created = addConversation(getConversationTitle(messageText))
        conversationId = created.id
        createdConversationId = created.id
      }
      const existingConversation = state.conversations.find((c) => c.id === conversationId)

      // Optimistically clear input; restore if send was rejected as a no-op.
      setInputValue("")
      clearAttachments()

      const result = await sendMessage(conversationId, messageText, msgAttachments, {
        preparedUploadIds: preparedUploadIds.length ? preparedUploadIds : undefined,
        preparedBundleId,
      })
      if (!result.started) {
        setInputValue(previousInputValue)
        setAttachments(previousAttachments)
        if (createdConversationId) deleteConversation(createdConversationId)
        return
      }

      const sessionId = result.sessionId
      if (
        sessionId &&
        (sessionId !== existingConversation?.backendSessionId || existingConversation?.kind !== "block")
      ) {
        router.push(`/session?id=${encodeURIComponent(sessionId)}`)
      }
    } finally {
      localSendInFlightRef.current = false
    }
  }, [
    inputValue,
    attachments,
    isSending,
    activeView,
    state.conversations,
    addConversation,
    deleteConversation,
    getConversationTitle,
    setInputValue,
    setAttachments,
    sendMessage,
    preparedUploadIds,
    preparedBundleId,
    clearAttachments,
    canSend,
    router,
    loading,
    user,
    openLoginModal,
  ])

  const effectiveBorder = inputFocused ? borderFocused : border

  return (
    <div
      style={{
        width: "720px",
        maxWidth: "85vw",
        background: inputFocused ? bgHover : bg,
        border: `1px solid ${effectiveBorder}`,
        borderRadius: exp1.active ? "28px" : "24px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: exp1.active ? "20px 26px" : "18px 24px",
        gap: "12px",
        transition: exp1.active
          ? `border-color 0.5s ${exp1.ease}, background 0.5s ${exp1.ease}, box-shadow 0.5s ${exp1.ease}`
          : "border-color 0.3s, background 0.3s",
        ...(exp1.active ? {
          backdropFilter: exp1.glass,
          WebkitBackdropFilter: exp1.glass,
          boxShadow: inputFocused
            ? "0 0 0 1px rgba(212,168,83,0.12), 0 8px 32px rgba(0,0,0,0.3)"
            : exp1.shadow,
        } : {}),
      }}
      data-exp1-input={exp1.active ? "" : undefined}
      data-exp1-glow={exp1.active ? "" : undefined}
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
        accept={FILE_INPUT_ACCEPT}
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {/* Attachments row — top-left, horizontal scroll when overflow */}
      {attachments.length > 0 && (
        <div style={{ display: "flex", flexDirection: "row", gap: "8px", overflowX: "auto", overflowY: "hidden", maxWidth: "100%", paddingBottom: "4px" }}>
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

      {/* Row 1: inline content chips + input area + typewriter placeholder */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", minHeight: `${ROW_HEIGHT}px`, width: "100%", minWidth: 0 }}>
        <InlineContentChips
          selected={inputFeatures.requestedContentTypes ?? []}
          onRemove={(id) => {
            const next = (inputFeatures.requestedContentTypes ?? []).filter((t) => t !== id)
            setInputFeatures({ requestedContentTypes: next })
            writeStoredContentTypes(next)
          }}
          isDark={isDark}
        />
        <div style={{ position: "relative", flex: 1, minWidth: "100px", height: `${inputHeight}px`, minHeight: `${ROW_HEIGHT}px`, overflow: "hidden" }}>
          <textarea
            ref={textareaRef}
            value={inputValue}
            onChange={handleChange}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (atMention && pickerKeyRef.current?.handleKeyDown(e.key)) { e.preventDefault(); return }
              if (e.key === "Backspace" && !inputValue && (inputFeatures.requestedContentTypes?.length ?? 0) > 0) {
                e.preventDefault()
                const next = (inputFeatures.requestedContentTypes ?? []).slice(0, -1)
                setInputFeatures({ requestedContentTypes: next })
                writeStoredContentTypes(next)
                return
              }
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
              lineHeight: `${ROW_HEIGHT}px`,
              padding: 0,
              margin: 0,
              height: `${inputHeight}px`,
              maxHeight: `${ROW_HEIGHT * 2}px`,
              overflowX: "hidden",
              overflowY: "hidden",
              overflowWrap: "break-word",
              wordBreak: "break-word",
              whiteSpace: "pre-wrap",
              position: "relative",
              zIndex: 2,
            }}
          />

          {/* Typewriter placeholder */}
          {!inputValue && !inputFocused && (inputFeatures.requestedContentTypes ?? []).length === 0 && (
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
      </div>

      {/* Row 2: Action buttons — preventDefault keeps focus on textarea when tapping icons */}
      <div
        onMouseDown={(e) => e.preventDefault()}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: `${ROW_HEIGHT}px`,
          flexShrink: 0,
        }}
      >
        {/* Left: Attach + @ + Web search */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {/* Attach */}
          <button
            onClick={handleAttachClick}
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
            selected={inputFeatures.requestedContentTypes ?? []}
            onChange={(ids) => { setInputFeatures({ requestedContentTypes: ids }); writeStoredContentTypes(ids) }}
            isDark={isDark}
            COLORS={COLORS}
            triggerSearch={atMention?.search}
            onTriggerConsumed={handleTriggerConsumed}
            keyHandlerRef={pickerKeyRef}
          />
          {/* Web search toggle */}
          <button
            onClick={() => setInputFeatures({ webSearch: !inputFeatures.webSearch })}
            onMouseEnter={() => setGlobeHover(true)}
            onMouseLeave={() => setGlobeHover(false)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "25px",
              background: inputFeatures.webSearch
                ? (exp1.active ? "rgba(212,168,83,0.7)" : isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)")
                : "transparent",
              border: inputFeatures.webSearch
                ? `1px solid ${exp1.active ? "rgba(212,168,83,0.5)" : COLORS.textPrimary}`
                : "1px solid transparent",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : "background 0.2s, border 0.2s",
            }}
            aria-label="Toggle web search"
            aria-pressed={inputFeatures.webSearch}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={inputFeatures.webSearch ? (isDark ? "#000" : "#FFF") : globeHover ? COLORS.iconActive : COLORS.iconDefault} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transition: "stroke 0.2s" }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
          </button>
        </div>

        {/* Right: Model + Length + Mic + Send */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {/* Model selector */}
          <ModelBadge value={(inputFeatures.selectedModel as ModelOptionId) ?? DEFAULT_MODEL_ID} onChange={(v) => { setInputFeatures({ selectedModel: v }); writeStoredModel(v) }} />
          {/* Length preset */}
          <LengthBadge value={inputFeatures.lengthPreset ?? "medium"} onChange={(v) => setInputFeatures({ lengthPreset: v })} />
          {/* Mic */}
          <button
            onClick={mic.toggle}
            onMouseEnter={() => setMicHover(true)}
            onMouseLeave={() => setMicHover(false)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              filter: mic.active
                ? `drop-shadow(0 0 6px ${exp1.active ? "rgba(212,168,83,0.7)" : COLORS.accent})`
                : "none",
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : "filter 0.2s",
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
            disabled={!hasInput || isSending || !canSend}
            data-exp1-send={exp1.active ? "" : undefined}
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "50%",
              background: exp1.active
                ? (hasInput && !isSending && canSend ? "rgba(212,168,83,0.85)" : "rgba(255,255,255,0.15)")
                : (isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)"),
              border: "none",
              outline: "none",
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: hasInput && !isSending && canSend ? "pointer" : "default",
              opacity: hasInput && !isSending && canSend ? 1 : 0.25,
              boxShadow: exp1.active
                ? (hasInput && !isSending && canSend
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
