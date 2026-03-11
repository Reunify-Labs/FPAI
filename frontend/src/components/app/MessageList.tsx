"use client"

import { memo, useRef, useEffect } from "react"
import type { Message } from "@/types/chat"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { UserIcon } from "./Icons"
import { InlineRich, Markdownish } from "@/components/ui/RichText"
import { MediaPlaceholder } from "@/components/blocks/MediaPlaceholder"
import { FileAttachmentCard } from "@/components/ui/FileAttachmentCard"
import { MessageActionsBar } from "@/components/ui/MessageActionsBar"
import { extractMediaFromText } from "@/lib/mediaFromText"
import { useStreamingDisplay } from "@/hooks/useStreamingDisplay"
import { AgentThinkingStatus, useAgentThinkingPhase } from "@/components/app/AgentThinkingStatus"

/* ═══════════════════════════════════════════════════════════
 *  MessageBubble — renders a single message.
 *  Memoized: only re-renders when content or streamStatus changes.
 *  Architecture is streaming-ready: when streamStatus === "streaming",
 *  the content updates token-by-token and the component re-renders
 *  only for the active message.
 * ═══════════════════════════════════════════════════════════ */
const MessageBubble = memo(
  function MessageBubble({ message, sessionId }: { message: Message; sessionId?: string }) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const exp1 = useExp1()
    const isUser = message.role === "user"
    const isStreaming = message.streamStatus === "streaming"
    const hasMeaningfulContent = Boolean((message.content || "").trim())
    const streamedDisplay = useStreamingDisplay(message.content ?? "", isStreaming)
    const shouldExtractMedia = message.role === "assistant" && !!message.content && !isStreaming
    const extracted = shouldExtractMedia ? extractMediaFromText(message.content, { idPrefix: message.id }) : null
    const displayText = message.content ? extracted?.text ?? message.content : isStreaming ? "" : "Thinking..."
    const streamingText = isStreaming ? streamedDisplay : displayText
    const media = extracted?.media ?? []
    const showThinkingCard = !isUser && isStreaming && !hasMeaningfulContent
    const thinkingPhase = useAgentThinkingPhase({
      active: isStreaming,
      hasStartedGenerating: hasMeaningfulContent,
    })

    return (
      <div
        data-exp1-message={exp1.active ? "" : undefined}
        style={{
          display: "flex",
          gap: "12px",
          opacity: message.streamStatus === "idle" && !message.content ? 0.5 : 1,
          transition: exp1.active ? `all 0.5s ${exp1.ease}` : "opacity 0.2s",
          ...(exp1.active ? {
            animation: "exp1FadeInUp 0.7s cubic-bezier(0.22,1,0.36,1) both",
          } : {}),
        }}
        role="article"
        aria-label={`${isUser ? "You" : "Assistant"} said`}
      >
        {/* Spacer — pushes user messages to the right */}
        {isUser && <div style={{ flex: 1, minWidth: 0 }} />}
        {/* Avatar */}
        <div
          data-exp1-avatar={exp1.active ? "" : undefined}
          style={{
            width: "32px",
            height: "32px",
            borderRadius: "50%",
            background: exp1.active
              ? (isUser ? "rgba(212,168,83,0.12)" : "rgba(212,168,83,0.08)")
              : (isUser ? (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)") : COLORS.accentDim),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: "2px",
            transition: exp1.active ? `all 0.4s ${exp1.ease}` : undefined,
            ...(exp1.active ? {
              border: "1px solid rgba(212,168,83,0.1)",
            } : {}),
          }}
        >
          {isUser ? (
            <UserIcon size={16} />
          ) : (
            <img
              src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"}
              alt=""
              width={16}
              height={16}
              style={isDark ? { filter: "brightness(0) invert(1)", opacity: 0.7 } : { opacity: 0.7 }}
            />
          )}
        </div>

        {/* Content — attachments on top (image 2 style), then text */}
        <div style={{ flex: 1, minWidth: 0, maxWidth: isUser ? "85%" : undefined, display: "flex", flexDirection: "column", gap: "4px", alignItems: isUser ? "flex-end" : "flex-start" }}>
          <div style={{ width: "100%" }}>
            {/* Attachments first (file box on top of input/message) */}
            {message.attachments && message.attachments.length > 0 && (
              <div style={{ display: "flex", gap: "8px", marginBottom: "8px", flexWrap: "wrap", justifyContent: isUser ? "flex-end" : "flex-start" }}>
                {message.attachments.map((a, i) => (
                  <FileAttachmentCard
                    key={i}
                    file={{ id: `att-${i}`, name: a.name, type: a.type, dataUrl: a.url }}
                    COLORS={COLORS}
                    removable={false}
                  />
                ))}
              </div>
            )}

            <div style={{ wordBreak: "break-word", textAlign: isUser ? "right" : "left" }}>
              {showThinkingCard ? (
                <AgentThinkingStatus phase={thinkingPhase} compact />
              ) : message.role === "assistant" && !isStreaming ? (
                <Markdownish content={displayText} variant="chat" />
              ) : (
                <p
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "15px",
                    color: COLORS.textPrimary,
                    margin: 0,
                    lineHeight: 1.65,
                    whiteSpace: "pre-wrap",
                    textAlign: isUser ? "right" : "left",
                  }}
                >
                  <InlineRich text={streamingText} variant="chat" />
                  {/* Streaming cursor */}
                  {isStreaming && (
                    <span
                      style={{
                        display: "inline-block",
                        width: exp1.active ? "3px" : "2px",
                        height: "16px",
                        background: COLORS.accent,
                        marginLeft: "2px",
                        verticalAlign: "text-bottom",
                        borderRadius: exp1.active ? "2px" : undefined,
                        animation: exp1.active
                          ? "exp1CursorGlow 1.2s ease-in-out infinite"
                          : "cursorBlink 0.8s step-end infinite",
                      }}
                    />
                  )}
                </p>
              )}
            </div>

            {/* Embedded media extracted from URLs in assistant content */}
            {message.role === "assistant" && media.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
                {media.map((item) => (
                  <MediaPlaceholder key={item.id} item={item} />
                ))}
              </div>
            )}

            {/* Model reasoning summary (displayable during and after stream) */}
            {message.role === "assistant" && message.thinking && (
              <details style={{ marginTop: "10px" }}>
                <summary
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    color: COLORS.textTertiary,
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  {isStreaming ? "Show thinking (live)" : "Show thinking"}
                </summary>
                <p
                  style={{
                    margin: "8px 0 0",
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    color: COLORS.textMuted,
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                    fontStyle: "italic",
                  }}
                >
                  {message.thinking}
                </p>
              </details>
            )}
          </div>

          {/* Copy + thumbs up/down — beneath the message content */}
          {!isStreaming && displayText && (
            <MessageActionsBar
              textToCopy={message.content ?? displayText}
              showThumbs={!isUser}
              align={isUser ? "right" : "left"}
              sessionId={sessionId}
              messageId={message.id}
            />
          )}
        </div>
      </div>
    )
  },
  /* Custom comparison — only re-render when content, status, or attachments change */
  (prev, next) =>
    prev.message.content === next.message.content &&
    prev.message.thinking === next.message.thinking &&
    prev.message.streamStatus === next.message.streamStatus &&
    (prev.message.attachments?.length ?? 0) === (next.message.attachments?.length ?? 0),
)

/* ═══════════════════════════════════════════════════════════
 *  MessageList — scrollable container that auto-scrolls to
 *  bottom on new messages or streaming updates.
 * ═══════════════════════════════════════════════════════════ */
const MessageList = memo(function MessageList({ messages, sessionId }: { messages: Message[]; sessionId?: string }) {
  const bottomRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  /* Auto-scroll: only if user is near the bottom (within 150px).
     This prevents annoying scroll jumps when the user is reading older messages. */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const { scrollTop, scrollHeight, clientHeight } = container
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 150
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages])

  if (messages.length === 0) return null

  return (
    <div
      ref={containerRef}
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "40px 40px 180px",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        maxWidth: "720px",
        margin: "0 auto",
        width: "100%",
      }}
      role="log"
      aria-label="Chat messages"
      aria-live="polite"
    >
      {messages.map((msg) => (
        <MessageBubble key={msg.id} message={msg} sessionId={sessionId} />
      ))}
      <div ref={bottomRef} />
    </div>
  )
})

export default MessageList
