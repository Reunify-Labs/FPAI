const CALIBRATION_HEADER = "### SYSTEM INSTRUCTION: TOPIC CALIBRATION"
const CALIBRATION_QUESTION_MARKER = "User's question:"
const CALIBRATION_FALLBACK_MESSAGE =
  "Before we dive in, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing."

/** Content-type instruction prefix injected by the backend. Must be stripped before display. */
const CONTENT_TYPE_PREFIX_RE = /^\[IMPORTANT\s*[—–-]\s*The user has specifically requested[\s\S]*?requested type\.\]\s*/i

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

export function normalizeSessionFacingText(value: unknown): string {
  if (typeof value !== "string") return ""
  const trimmed = value.trim()
  if (!trimmed) return ""

  if (isCalibrationLeak(trimmed)) {
    const question = extractCalibrationQuestion(trimmed)
    if (question) return question
    return extractCalibrationTopic(trimmed)
  }

  return stripContentTypeInstruction(trimmed)
}

export function sanitizeCalibrationLeakForDisplay(value: unknown): string {
  if (typeof value !== "string") return ""
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (!isCalibrationLeak(trimmed)) return stripContentTypeInstruction(trimmed)

  const question = extractCalibrationQuestion(trimmed)
  if (question) {
    return `Before we dive in, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing about "${question}".`
  }

  const topic = extractCalibrationTopic(trimmed)
  if (topic) {
    return `Before we dive into ${topic}, tell me your familiarity with this topic, why you are exploring it now, and what part feels most confusing.`
  }

  return CALIBRATION_FALLBACK_MESSAGE
}
