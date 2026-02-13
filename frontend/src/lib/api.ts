import type { UploadedTextAttachment } from "@/types/chat"

const DEFAULT_API_BASE = "https://sfc3x4krb1.execute-api.us-east-1.amazonaws.com/prod"
const POLL_TIMEOUT_MS = 15 * 60 * 1000

function pollIntervalMs(elapsedMs: number): number {
  if (elapsedMs < 30_000) return 1200
  if (elapsedMs < 2 * 60_000) return 2000
  if (elapsedMs < 8 * 60_000) return 5000
  return 8000
}

const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_API_BASE).replace(/\/+$/, "")

interface BackendImage {
  title?: string
  url?: string
  mime?: string
}

export interface BackendToolResult {
  tool_name?: string
  images?: BackendImage[]
  video_url?: string
  result?: Record<string, unknown>
  [key: string]: unknown
}

export interface BackendBlockNode {
  id?: string
  content?: string
  block_type?: string
  subblocks?: BackendBlockNode[]
  metadata?: {
    user_message?: string
    tool_results?: BackendToolResult[]
    [key: string]: unknown
  }
  created_at?: string
}

export interface BackendSession {
  id?: string
  blocks?: BackendBlockNode[]
  messages?: Record<string, unknown>[]
  created_at?: string
  updated_at?: string
  user_profile?: Record<string, unknown>
}

interface StartRequestResponse {
  success?: boolean
  session_id?: string
  job_id?: string
  status?: string
  block?: BackendBlockNode
  parent_block_id?: string
  error?: string
}

interface JobStatusResponse {
  status?: string
  result?: BackendResult | string
  error?: string
}

interface BackendResult {
  success?: boolean
  session_id?: string
  block?: BackendBlockNode
  parent_block_id?: string
  user_profile?: Record<string, unknown>
  error?: string
}

interface SessionResponse {
  success?: boolean
  session?: BackendSession
  error?: string
}

export interface AssistantReply {
  sessionId?: string
  content: string
}

interface RequestAssistantReplyInput {
  question: string
  sessionId?: string
  attachments?: UploadedTextAttachment[]
  signal?: AbortSignal
}

interface StartBackendSessionInput {
  question: string
  learnerContext?: string
  attachments?: UploadedTextAttachment[]
  signal?: AbortSignal
}

interface ContinueBackendSessionInput {
  sessionId: string
  question: string
  parentBlockId?: string
  highlightContext?: string
  attachments?: UploadedTextAttachment[]
  signal?: AbortSignal
}

export interface BackendRunResult {
  sessionId: string
  blockId?: string
  blockContent?: string
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init)
  const text = await response.text()
  let data: Record<string, unknown> = {}
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>
    } catch {
      data = {}
    }
  }

  if (!response.ok) {
    const message = typeof data?.error === "string" ? data.error : `Request failed (${response.status})`
    throw new Error(message)
  }

  return data as T
}

function toAssistantReply(result: BackendResult, fallbackSessionId?: string): AssistantReply {
  if (result.success === false) {
    throw new Error(result.error || "Backend returned an error")
  }

  const sessionId = result.session_id || fallbackSessionId
  const content = result.block?.content?.trim() || "No response from assistant."
  return { sessionId, content }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)

    const onAbort = () => {
      clearTimeout(timer)
      cleanup()
      reject(new Error("Request cancelled"))
    }

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort)
    }

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true })
    }
  })
}

async function pollJobResult(jobId: string, signal?: AbortSignal): Promise<BackendResult> {
  const startedAt = Date.now()

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    const elapsedMs = Date.now() - startedAt
    const job = await fetchJson<JobStatusResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
      method: "GET",
      signal,
    })

    const status = String(job.status || "").toUpperCase()

    if (status === "COMPLETED") {
      if (job.result && typeof job.result === "object") {
        return job.result as BackendResult
      }
      throw new Error("Job completed without result")
    }

    if (status === "FAILED") {
      throw new Error(job.error || "Backend job failed")
    }

    await wait(pollIntervalMs(elapsedMs), signal)
  }

  throw new Error("Timed out waiting for backend response")
}

async function requestJobResult(
  endpoint: "/chat" | "/continue",
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<BackendResult> {
  const started = await fetchJson<StartRequestResponse>(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })

  if (started.success === false) {
    throw new Error(started.error || "Backend rejected request")
  }

  if (started.job_id) {
    return pollJobResult(started.job_id, signal)
  }

  return started
}

export async function requestAssistantReply({
  question,
  sessionId,
  attachments,
  signal,
}: RequestAssistantReplyInput): Promise<AssistantReply> {
  const payload: Record<string, unknown> = sessionId ? { session_id: sessionId, question } : { question }
  if (attachments?.length) {
    payload.attachments = attachments.map((attachment) => ({
      name: attachment.name,
      type: attachment.type,
      content: attachment.content,
    }))
  }

  const result = await requestJobResult(
    sessionId ? "/continue" : "/chat",
    payload,
    signal,
  )
  return toAssistantReply(result, sessionId)
}

export async function startBackendSession({
  question,
  learnerContext,
  attachments,
  signal,
}: StartBackendSessionInput): Promise<BackendRunResult> {
  const payload: Record<string, unknown> = { question }
  if (learnerContext?.trim()) {
    payload.user_profile = { other_context: learnerContext.trim() }
  }
  if (attachments?.length) {
    payload.attachments = attachments.map((attachment) => ({
      name: attachment.name,
      type: attachment.type,
      content: attachment.content,
    }))
  }

  const result = await requestJobResult("/chat", payload, signal)
  if (!result.session_id) {
    throw new Error("Backend did not return a session id")
  }

  return {
    sessionId: result.session_id,
    blockId: result.block?.id,
    blockContent: result.block?.content,
  }
}

export async function continueBackendSession({
  sessionId,
  question,
  parentBlockId,
  highlightContext,
  attachments,
  signal,
}: ContinueBackendSessionInput): Promise<BackendRunResult> {
  const payload: Record<string, unknown> = {
    session_id: sessionId,
    question,
  }
  if (parentBlockId) payload.parent_block_id = parentBlockId
  if (highlightContext) payload.highlight_context = highlightContext
  if (attachments?.length) {
    payload.attachments = attachments.map((attachment) => ({
      name: attachment.name,
      type: attachment.type,
      content: attachment.content,
    }))
  }

  const result = await requestJobResult("/continue", payload, signal)
  if (!result.session_id) {
    throw new Error("Backend did not return a session id")
  }

  return {
    sessionId: result.session_id,
    blockId: result.block?.id,
    blockContent: result.block?.content,
  }
}

export async function fetchBackendSession(sessionId: string, signal?: AbortSignal): Promise<BackendSession> {
  const data = await fetchJson<SessionResponse>(`/session?id=${encodeURIComponent(sessionId)}`, {
    method: "GET",
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to load session")
  }

  if (!data.session) {
    throw new Error("Session data missing from backend response")
  }

  return data.session
}
