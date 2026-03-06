const CALIBRATION_HEADER = "### SYSTEM INSTRUCTION: TOPIC CALIBRATION"
const CALIBRATION_QUESTION_MARKER = "User's question:"
const CALIBRATION_FALLBACK_MESSAGE =
  "Before we dive in, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing."
const OPENAI_CITATION_TOKEN_RE =
  /(?:\uE200cite\uE202([\s\S]*?)\uE201|\u{F0000}cite\u{F0002}([\s\S]*?)\u{F0001})/gu

/** Content-type instruction prefix injected by the backend. Must be stripped before display. */
const CONTENT_TYPE_PREFIX_RE = /^\[IMPORTANT\s*[—–-]\s*The user has specifically requested[\s\S]*?\]\s*/i

function extractCalibrationTopic(text: string): string {
  const match = text.match(/starting a new topic:\s*\*\*(.+?)\*\*/i)
  if (!match) return ""
  return match[1].replace(/\s+/g, " ").trim()
}

function extractCalibrationQuestion(text: string): string {
  const markerIndex = text.indexOf(CALIBRATION_QUESTION_MARKER)
  if (markerIndex < 0) return ""
  const raw = text.slice(markerIndex + CALIBRATION_QUESTION_MARKER.length).trim()
  if (!raw) return ""

  const responsesMatch = raw.match(/['"]text['"]\s*:\s*['"]([^'"]+)['"]/i)
  if (responsesMatch?.[1]) {
    return responsesMatch[1].replace(/\s+/g, " ").trim()
  }

  return raw.replace(/\s+/g, " ").trim()
}

function isCalibrationLeak(text: string): boolean {
  return text.startsWith(CALIBRATION_HEADER)
}

/** Strip backend-injected content-type instruction prefix from user messages. */
function stripContentTypeInstruction(text: string): string {
  return text.replace(CONTENT_TYPE_PREFIX_RE, "").trim()
}

function normalizeOpenAICitationTokens(text: string): string {
  return text.replace(OPENAI_CITATION_TOKEN_RE, (_match, payloadA, payloadB) => {
    const payload = String(payloadA || payloadB || "")
    const ids: number[] = []
    const seen = new Set<number>()
    for (const token of payload.matchAll(/turn\d+search(\d+)/gi)) {
      const raw = Number(token[1])
      if (!Number.isFinite(raw)) continue
      const oneBased = raw + 1
      if (seen.has(oneBased)) continue
      seen.add(oneBased)
      ids.push(oneBased)
    }
    return ids.length > 0 ? `[${ids.join(",")}]` : "[source]"
  })
}

export function normalizeSessionFacingText(value: unknown): string {
  if (typeof value !== "string") return ""
  const trimmed = value.trim()
  if (!trimmed) return ""

  if (isCalibrationLeak(trimmed)) {
    const question = extractCalibrationQuestion(trimmed)
    if (question) return normalizeOpenAICitationTokens(question)
    return normalizeOpenAICitationTokens(extractCalibrationTopic(trimmed))
  }

  return normalizeOpenAICitationTokens(stripContentTypeInstruction(trimmed))
}

export function sanitizeCalibrationLeakForDisplay(value: unknown): string {
  if (typeof value !== "string") return ""
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (!isCalibrationLeak(trimmed)) {
    return normalizeOpenAICitationTokens(stripContentTypeInstruction(trimmed))
  }

  const question = extractCalibrationQuestion(trimmed)
  if (question) {
    return normalizeOpenAICitationTokens(
      `Before we dive in, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing about "${question}".`,
    )
  }

  const topic = extractCalibrationTopic(trimmed)
  if (topic) {
    return normalizeOpenAICitationTokens(
      `Before we dive into ${topic}, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing.`,
    )
  }

  return CALIBRATION_FALLBACK_MESSAGE
}
