import { ApiError } from "@/lib/api"

export type ErrorContext =
  | "sessions_list"
  | "session_load"
  | "chat_send"
  | "documents_list"
  | "document_index"
  | "share_link"
  | "shared_session"
  | "generic"

export const USER_ERROR_MESSAGE_TEMPLATES = {
  SESSION_EXPIRED: "Session expired, please sign in again.",
  PERMISSION_DENIED: "You do not have permission to perform this action.",
  RATE_LIMITED: "Too many requests right now. Please wait a moment and try again.",
  NETWORK_ISSUE: "Network issue detected. Please check your connection and try again.",
  SHARED_LINK_INVALID: "This share link is invalid or no longer exists.",
  SHARED_LINK_REVOKED: "This share link has been revoked by its owner.",
  SESSIONS_LOAD_FAILED: "We could not load your sessions right now. Please refresh and try again.",
  SESSION_LOAD_FAILED: "We could not load this session right now. Please try again shortly.",
  CHAT_SEND_FAILED: "I ran into a temporary backend issue. Please try again.",
  DOCUMENTS_LOAD_FAILED: "We could not load your documents right now. Please try again.",
  DOCUMENT_INDEX_FAILED: "We could not process this file. Please re-upload it and try again.",
  SHARE_LINK_FAILED: "Could not create a share link right now. Please try again.",
  GENERIC_FAILED: "Something went wrong. Please try again.",
} as const

interface ResolvedErrorInput {
  status?: number
  normalizedMessage: string
}

interface ErrorTemplateRule {
  id: string
  contexts?: ErrorContext[]
  message: string
  test: (input: ResolvedErrorInput) => boolean
}

export interface UserFacingErrorResult {
  templateId: string
  message: string
  rawMessage: string
  status?: number
}

function normalizeErrorMessage(error: unknown): { rawMessage: string; status?: number; normalizedMessage: string } {
  if (error instanceof ApiError) {
    const raw = (error.message || "").trim()
    return {
      rawMessage: raw,
      status: error.status,
      normalizedMessage: raw.toLowerCase(),
    }
  }

  if (error instanceof Error) {
    const raw = (error.message || "").trim()
    return {
      rawMessage: raw,
      normalizedMessage: raw.toLowerCase(),
    }
  }

  if (typeof error === "string") {
    const raw = error.trim()
    return {
      rawMessage: raw,
      normalizedMessage: raw.toLowerCase(),
    }
  }

  return { rawMessage: "", normalizedMessage: "" }
}

const SHARED_ERROR_HINT = /(share|shared|token|revoked|gone|not found|404|410)/
const NETWORK_ERROR_HINT = /(network|failed to fetch|timed out|timeout|connection|cors|gateway|502|503|504)/
const AUTH_ERROR_HINT = /(unauthorized|not authenticated|session expired|invalid token|token expired|401)/
const DOCUMENT_INDEX_HINT = /(vector store|file_ids or files must be provided|index(?:ing)? failed|embedding|document processing|preview unavailable)/

const TEMPLATE_RULES: ErrorTemplateRule[] = [
  {
    id: "session_expired",
    message: USER_ERROR_MESSAGE_TEMPLATES.SESSION_EXPIRED,
    test: ({ status, normalizedMessage }) => status === 401 || AUTH_ERROR_HINT.test(normalizedMessage),
  },
  {
    id: "permission_denied",
    message: USER_ERROR_MESSAGE_TEMPLATES.PERMISSION_DENIED,
    test: ({ status, normalizedMessage }) => status === 403 || /forbidden|not allowed|permission denied/.test(normalizedMessage),
  },
  {
    id: "rate_limited",
    message: USER_ERROR_MESSAGE_TEMPLATES.RATE_LIMITED,
    test: ({ status, normalizedMessage }) => status === 429 || /rate limit|too many requests/.test(normalizedMessage),
  },
  {
    id: "shared_link_invalid",
    contexts: ["shared_session"],
    message: USER_ERROR_MESSAGE_TEMPLATES.SHARED_LINK_INVALID,
    test: ({ status, normalizedMessage }) => status === 404 || (SHARED_ERROR_HINT.test(normalizedMessage) && /not found|invalid|missing|404/.test(normalizedMessage)),
  },
  {
    id: "shared_link_revoked",
    contexts: ["shared_session"],
    message: USER_ERROR_MESSAGE_TEMPLATES.SHARED_LINK_REVOKED,
    test: ({ status, normalizedMessage }) => status === 410 || (SHARED_ERROR_HINT.test(normalizedMessage) && /revoked|gone|410/.test(normalizedMessage)),
  },
  {
    id: "network_issue",
    message: USER_ERROR_MESSAGE_TEMPLATES.NETWORK_ISSUE,
    test: ({ normalizedMessage }) => NETWORK_ERROR_HINT.test(normalizedMessage),
  },
  {
    id: "document_index_failed",
    contexts: ["document_index"],
    message: USER_ERROR_MESSAGE_TEMPLATES.DOCUMENT_INDEX_FAILED,
    test: ({ normalizedMessage }) => !normalizedMessage || DOCUMENT_INDEX_HINT.test(normalizedMessage),
  },
]

const CONTEXT_DEFAULT_MESSAGE: Record<ErrorContext, string> = {
  sessions_list: USER_ERROR_MESSAGE_TEMPLATES.SESSIONS_LOAD_FAILED,
  session_load: USER_ERROR_MESSAGE_TEMPLATES.SESSION_LOAD_FAILED,
  chat_send: USER_ERROR_MESSAGE_TEMPLATES.CHAT_SEND_FAILED,
  documents_list: USER_ERROR_MESSAGE_TEMPLATES.DOCUMENTS_LOAD_FAILED,
  document_index: USER_ERROR_MESSAGE_TEMPLATES.DOCUMENT_INDEX_FAILED,
  share_link: USER_ERROR_MESSAGE_TEMPLATES.SHARE_LINK_FAILED,
  shared_session: USER_ERROR_MESSAGE_TEMPLATES.GENERIC_FAILED,
  generic: USER_ERROR_MESSAGE_TEMPLATES.GENERIC_FAILED,
}

export function toUserFacingError(error: unknown, options: { context: ErrorContext; fallback?: string }): UserFacingErrorResult {
  const { rawMessage, status, normalizedMessage } = normalizeErrorMessage(error)
  const resolvedInput: ResolvedErrorInput = { status, normalizedMessage }
  const rule = TEMPLATE_RULES.find((candidate) => {
    if (candidate.contexts && !candidate.contexts.includes(options.context)) return false
    return candidate.test(resolvedInput)
  })

  if (rule) {
    return {
      templateId: rule.id,
      message: rule.message,
      rawMessage,
      status,
    }
  }

  return {
    templateId: "context_default",
    message: options.fallback || CONTEXT_DEFAULT_MESSAGE[options.context] || USER_ERROR_MESSAGE_TEMPLATES.GENERIC_FAILED,
    rawMessage,
    status,
  }
}

export function logHiddenError(scope: string, error: unknown, extra?: Record<string, unknown>): void {
  console.error(`[${scope}]`, {
    error,
    ...(extra || {}),
  })
}
