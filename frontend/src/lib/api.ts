import { firebaseAuth } from "@/lib/firebaseClient"
import { emitAuthExpired } from "@/lib/authEvents"

const POLL_TIMEOUT_MS = 15 * 60 * 1000
const STREAM_WAIT_MS = 25_000
const STREAM_PAGE_LIMIT = 200
const ENABLE_JOB_EVENT_STREAMING =
  String(process.env.NEXT_PUBLIC_ENABLE_JOB_EVENT_STREAMING || "").trim().toLowerCase() === "true"

function pollIntervalMs(elapsedMs: number): number {
  if (elapsedMs < 30_000) return 1200
  if (elapsedMs < 2 * 60_000) return 2000
  if (elapsedMs < 8 * 60_000) return 5000
  return 8000
}

const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "")

function getApiBase(): string {
  if (!API_BASE) {
    throw new Error("Frontend API endpoint is not configured. Set NEXT_PUBLIC_API_URL.")
  }
  return API_BASE
}

export class ApiError extends Error {
  status: number
  code?: string
  betaAccess?: boolean
  reasonCode?: string

  constructor(
    message: string,
    opts: {
      status: number
      code?: string
      betaAccess?: boolean
      reasonCode?: string
    },
  ) {
    super(message)
    this.name = "ApiError"
    this.status = opts.status
    this.code = opts.code
    this.betaAccess = opts.betaAccess
    this.reasonCode = opts.reasonCode
  }
}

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
    thinking?: string
    reasoning_summary?: string
    model?: string
    tool_results?: BackendToolResult[]
    [key: string]: unknown
  }
  created_at?: string
}

export interface BackendAnalysisRecord {
  analysis_id: string
  source_block_id: string
  component_type: string
  action: string
  content: string
  updated_at?: string
}

export interface BackendItemChangeRecord {
  change_id: string
  event_type: string
  action: string
  source_block_id?: string
  target_block_id?: string
  component_type?: string
  update_mode?: string
  instruction?: string
  session_id?: string
  job_id?: string
  metadata?: Record<string, unknown>
  updated_at?: string
}

export interface BackendSession {
  id?: string
  blocks?: BackendBlockNode[]
  messages?: Record<string, unknown>[]
  analysis_records?: BackendAnalysisRecord[]
  item_change_records?: BackendItemChangeRecord[]
  created_at?: string
  updated_at?: string
  title?: string
  user_profile?: Record<string, unknown>
}

interface StartRequestResponse {
  success?: boolean
  session_id?: string
  job_id?: string
  status?: string
  stream_supported?: boolean
  stream_protocol?: string
  block?: BackendBlockNode
  parent_block_id?: string
  error?: string
}

interface JobStatusResponse {
  status?: string
  result?: BackendResult | string
  error?: string
}

interface JobEvent {
  id?: string
  type?: string
  delta?: string
  created_at?: string
}

interface JobEventsResponse {
  success?: boolean
  job_id?: string
  events?: JobEvent[]
  next_cursor?: string | null
  done?: boolean
  status?: string
  error?: string
}

interface BackendResult {
  success?: boolean
  session_id?: string
  block?: BackendBlockNode
  parent_block_id?: string
  update_mode?: "replace" | "append" | string
  target_block_id?: string
  strict_selection_applied?: boolean
  user_profile?: Record<string, unknown>
  error?: string
}

interface SessionResponse {
  success?: boolean
  session?: BackendSession
  error?: string
}

interface UpdateSessionResponse {
  success?: boolean
  session_id?: string
  title?: string
  updated_at?: string
  error?: string
}

interface DeleteSessionResponse {
  success?: boolean
  deleted?: boolean
  session_id?: string
  error?: string
}

interface CreateSessionShareResponse {
  success?: boolean
  share_id?: string
  session_id?: string
  created_at?: string
  revoked?: boolean
  share_url?: string
  error?: string
}

interface ListSessionSharesResponse {
  success?: boolean
  items?: SharedSessionSummary[]
  error?: string
}

interface RevokeSessionShareResponse {
  success?: boolean
  revoked?: boolean
  error?: string
}

interface SharedSessionFetchResponse {
  success?: boolean
  access_level?: "preview" | "full"
  share?: SharedSessionSummary
  payload?: SharedSessionPreviewPayload | SharedSessionFullPayload
  error?: string
}

interface MemoryResponse {
  success?: boolean
  user_id?: string
  memory?: Record<string, unknown>
  has_memory?: boolean
  cleared?: boolean
  error?: string
}

interface AccessStatusResponse {
  success?: boolean
  beta_access?: boolean
  reason_code?: string
  source?: string
  code?: string
  error?: string
}

interface RedeemInviteResponse {
  success?: boolean
  beta_access?: boolean
  redeemed?: boolean
  invite_id?: string
  reason_code?: string
  code?: string
  error?: string
}

interface WaitlistSubmitResponse {
  success?: boolean
  entry_id?: string
  created_at?: string
  code?: string
  error?: string
}

export interface AssistantReply {
  sessionId?: string
  content: string
  thinking?: string
}

export interface JobStreamHandlers {
  onAnswerDelta?: (delta: string) => void
  onReasoningDelta?: (delta: string) => void
  onDone?: () => void
  onError?: (message: string) => void
}

interface RequestAssistantReplyInput {
  question: string
  sessionId?: string
  webSearch?: boolean
  explanationDepth?: "Short" | "Medium" | "Long"
  model?: string
  /** File references sent to backend for retrieval/indexing. */
  files?: { name: string; type: string; content?: string; s3_key?: string; s3_bucket?: string; size_bytes?: number }[]
  preparedUploadIds?: string[]
  preparedBundleId?: string
  topicName?: string
  requestedContentTypes?: string[]
  stream?: JobStreamHandlers
  signal?: AbortSignal
}

interface PresignedUrlResponse {
  success: boolean
  upload_url: string
  s3_key: string
  s3_bucket: string
  error?: string
}

export interface PrepareUploadRef {
  name: string
  type: string
  s3_key: string
  s3_bucket: string
  size_bytes: number
}

export interface PreparedUploadStatusRow {
  upload_id: string
  name: string
  type: string
  s3_key: string
  s3_bucket: string
  size_bytes: number
  status: "ready" | "failed"
  file_search_file_id?: string
  index_error?: string
}

interface PrepareUploadsResponse {
  success?: boolean
  bundle_id?: string
  vector_store_id?: string
  prepared_uploads?: PreparedUploadStatusRow[]
  error?: string
}

interface FrontendEventsIngestResponse {
  success?: boolean
  accepted?: number
  rejected?: number
  errors?: Array<{ index?: number; code?: string; message?: string }>
  error?: string
}

export interface FrontendEventIngestItem {
  name: string
  occurred_at: string
  page_path: string
  surface?: string
  session_id?: string
  job_id?: string
  outcome?: string
  duration_ms?: number
  model?: string
  props?: Record<string, string | number | boolean | null>
}

export async function getPresignedUrl(
  filename: string,
  fileType: string,
  sizeBytes: number,
  signal?: AbortSignal,
): Promise<PresignedUrlResponse> {
  const data = await fetchJson<PresignedUrlResponse>("/uploads/presigned", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, file_type: fileType, size_bytes: sizeBytes }),
    signal,
  })

  if (!data.success) {
    throw new Error(data.error || "Failed to get presigned URL")
  }

  return data
}

/** File ref shape used when starting a session with uploaded files. */
export type ApiFileRef = { name: string; type: string; s3_key: string; s3_bucket: string; size_bytes: number }

const LANDING_ATTACHMENTS_KEY = "fp-landing-attachments"

/**
 * Upload stashed landing-page attachments (from sessionStorage) to S3 and return
 * file refs for startBackendSession. Safe to call from client only; returns undefined on server.
 */
export async function uploadLandingStashedFiles(signal?: AbortSignal): Promise<ApiFileRef[] | undefined> {
  if (typeof window === "undefined") return undefined
  const stashed = sessionStorage.getItem(LANDING_ATTACHMENTS_KEY)
  if (!stashed) return undefined
  sessionStorage.removeItem(LANDING_ATTACHMENTS_KEY)

  let parsed: { name: string; type: string; base64?: string; size?: number }[] = []
  try {
    parsed = JSON.parse(stashed) as { name: string; type: string; base64?: string; size?: number }[]
  } catch {
    throw new Error("Failed to parse stashed attachments.")
  }
  const candidates = parsed.filter((f) => f.base64)
  if (!candidates.length) return undefined

  return Promise.all(
    candidates.map(async (f) => {
      const bin = atob(f.base64 as string)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const fileType = f.type || "application/octet-stream"
      const blob = new Blob([bytes], { type: fileType })
      const sizeBytes = Number(f.size || blob.size || 0)
      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
        throw new Error(`Missing file size for ${f.name}`)
      }
      const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(f.name, fileType, sizeBytes, signal)
      const uploadResp = await fetch(upload_url, {
        method: "PUT",
        body: blob,
        headers: { "Content-Type": fileType },
        signal,
      })
      if (!uploadResp.ok) throw new Error(`S3 upload failed: ${uploadResp.statusText}`)
      return {
        name: f.name,
        type: fileType,
        s3_key,
        s3_bucket,
        size_bytes: sizeBytes,
      }
    }),
  )
}

export async function prepareUploads(
  uploads: PrepareUploadRef[],
  opts?: { sessionId?: string; bundleId?: string; signal?: AbortSignal },
): Promise<{ bundleId: string | null; vectorStoreId: string | null; preparedUploads: PreparedUploadStatusRow[] }> {
  const payload: Record<string, unknown> = { uploads }
  if (opts?.sessionId) payload.session_id = opts.sessionId
  if (opts?.bundleId) payload.bundle_id = opts.bundleId

  const data = await fetchJson<PrepareUploadsResponse>("/uploads/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: opts?.signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to prepare uploads")
  }

  return {
    bundleId: typeof data.bundle_id === "string" && data.bundle_id.trim() ? data.bundle_id : null,
    vectorStoreId: typeof data.vector_store_id === "string" && data.vector_store_id.trim() ? data.vector_store_id : null,
    preparedUploads: Array.isArray(data.prepared_uploads) ? data.prepared_uploads : [],
  }
}

export async function sendFrontendEventsBatch(
  events: FrontendEventIngestItem[],
  signal?: AbortSignal,
): Promise<{ success: boolean; accepted: number; rejected: number; errors: Array<{ index?: number; code?: string; message?: string }> }> {
  const payload = { events }
  const data = await fetchJson<FrontendEventsIngestResponse>("/events/frontend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  }, { suppressAuthExpired: true })
  return {
    success: data.success !== false,
    accepted: Number(data.accepted || 0),
    rejected: Number(data.rejected || 0),
    errors: Array.isArray(data.errors) ? data.errors : [],
  }
}

interface StartBackendSessionInput {
  question: string
  learnerContext?: string
  webSearch?: boolean
  explanationDepth?: "Short" | "Medium" | "Long"
  model?: string
  /** File references sent to backend for retrieval/indexing. */
  files?: { name: string; type: string; content?: string; s3_key?: string; s3_bucket?: string; size_bytes?: number }[]
  preparedUploadIds?: string[]
  preparedBundleId?: string
  topicName?: string
  requestedContentTypes?: string[]
  stream?: JobStreamHandlers
  signal?: AbortSignal
}

interface ContinueBackendSessionInput {
  sessionId: string
  question: string
  parentBlockId?: string
  /** For threaded response from sub-block: block whose context to use (parent_block_id = tree attach point) */
  contextBlockId?: string
  highlightContext?: string
  webSearch?: boolean
  explanationDepth?: "Short" | "Medium" | "Long"
  model?: string
  /** File references sent to backend for retrieval/indexing. */
  files?: { name: string; type: string; content?: string; s3_key?: string; s3_bucket?: string; size_bytes?: number }[]
  preparedUploadIds?: string[]
  topicName?: string
  requestedContentTypes?: string[]
  componentEdit?: {
    component_type: string
    instruction: string
    operation?: "update" | "replace" | "extend"
    target_graph_type?: string
    source_block_id?: string
    target_path?: string
    existing_data?: Record<string, unknown>
    selection?: {
      mode: "text_match" | "text_range" | "path"
      selected_text?: string
      start?: number
      end?: number
      occurrence?: number
      path?: string
    }
  }
  stream?: JobStreamHandlers
  signal?: AbortSignal
}

export interface BackendRunResult {
  sessionId: string
  blockId?: string
  blockContent?: string
  blockThinking?: string
  blockModel?: string
  responseKind?: string
  block?: BackendBlockNode
  updateMode?: string
  targetBlockId?: string
  strictSelectionApplied?: boolean
}

function extractThinking(metadata?: BackendBlockNode["metadata"]): string | undefined {
  if (!metadata) return undefined
  if (typeof metadata.thinking === "string" && metadata.thinking.trim()) return metadata.thinking
  if (typeof metadata.reasoning_summary === "string" && metadata.reasoning_summary.trim()) {
    return metadata.reasoning_summary
  }
  return undefined
}

function extractModel(metadata?: BackendBlockNode["metadata"]): string | undefined {
  if (typeof metadata?.model !== "string") return undefined
  return metadata.model.trim() ? metadata.model : undefined
}

async function fetchJson<T>(
  path: string,
  init?: RequestInit,
  opts?: { suppressAuthExpired?: boolean },
): Promise<T> {
  const perform = async (forceRefreshToken: boolean): Promise<{ response: Response; data: Record<string, unknown> }> => {
    const headers = new Headers(init?.headers)
    const token = await (firebaseAuth?.currentUser?.getIdToken(forceRefreshToken).catch(() => null) ?? null)
    if (token) headers.set("Authorization", `Bearer ${token}`)

    const response = await fetch(`${getApiBase()}${path}`, {
      ...init,
      headers,
    })
    const text = await response.text()
    let data: Record<string, unknown> = {}
    if (text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>
      } catch {
        data = {}
      }
    }
    return { response, data }
  }

  let { response, data } = await perform(false)

  // Retry once on auth failure in case the cached Firebase ID token is stale.
  if (response.status === 401 && firebaseAuth?.currentUser) {
    const retried = await perform(true)
    response = retried.response
    data = retried.data
  }

  if (!response.ok) {
    if (response.status === 401 && firebaseAuth?.currentUser && !opts?.suppressAuthExpired) {
      emitAuthExpired("Session expired, please sign in again.")
    }
    const message = typeof data?.error === "string" ? data.error : `Request failed (${response.status})`
    throw new ApiError(message, {
      status: response.status,
      code: typeof data?.code === "string" ? data.code : undefined,
      betaAccess: typeof data?.beta_access === "boolean" ? data.beta_access : undefined,
      reasonCode: typeof data?.reason_code === "string" ? data.reason_code : undefined,
    })
  }

  return data as T
}

export interface AccessStatus {
  betaAccess: boolean
  reasonCode: string | null
  source: string | null
}

export async function fetchAccessStatus(signal?: AbortSignal): Promise<AccessStatus> {
  const data = await fetchJson<AccessStatusResponse>("/access", {
    method: "GET",
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to fetch access status")
  }

  return {
    betaAccess: Boolean(data.beta_access),
    reasonCode: typeof data.reason_code === "string" ? data.reason_code : null,
    source: typeof data.source === "string" ? data.source : null,
  }
}

export interface RedeemInviteResult {
  betaAccess: boolean
  redeemed: boolean
  inviteId: string | null
  reasonCode: string | null
}

export async function redeemInviteToken(token: string, signal?: AbortSignal): Promise<RedeemInviteResult> {
  const normalized = token.trim()
  if (!normalized) {
    throw new Error("Invite token is required")
  }

  const data = await fetchJson<RedeemInviteResponse>("/invites/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: normalized }),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Invite redemption failed")
  }

  return {
    betaAccess: Boolean(data.beta_access),
    redeemed: Boolean(data.redeemed),
    inviteId: typeof data.invite_id === "string" && data.invite_id.trim() ? data.invite_id : null,
    reasonCode: typeof data.reason_code === "string" ? data.reason_code : null,
  }
}

export interface WaitlistSignupInput {
  name: string
  email: string
  field: string
  isStudent: boolean
  source?: string
  pagePath?: string
  signal?: AbortSignal
}

export async function submitWaitlistSignup({
  name,
  email,
  field,
  isStudent,
  source,
  pagePath,
  signal,
}: WaitlistSignupInput): Promise<{ entryId: string | null; createdAt: string | null }> {
  const data = await fetchJson<WaitlistSubmitResponse>("/waitlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim(),
      field: field.trim(),
      is_student: Boolean(isStudent),
      source: source?.trim() || undefined,
      page_path: pagePath?.trim() || undefined,
    }),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to submit waitlist signup")
  }

  return {
    entryId: typeof data.entry_id === "string" && data.entry_id.trim() ? data.entry_id : null,
    createdAt: typeof data.created_at === "string" && data.created_at.trim() ? data.created_at : null,
  }
}

function toAssistantReply(result: BackendResult, fallbackSessionId?: string): AssistantReply {
  if (result.success === false) {
    throw new Error(result.error || "Backend returned an error")
  }

  const sessionId = result.session_id || fallbackSessionId
  const content = result.block?.content?.trim() || "No response from assistant."
  const thinking = extractThinking(result.block?.metadata)
  return { sessionId, content, thinking }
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

async function fetchJobStatus(jobId: string, signal?: AbortSignal): Promise<JobStatusResponse> {
  return fetchJson<JobStatusResponse>(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
    signal,
  })
}

async function streamJobEvents(
  jobId: string,
  handlers: JobStreamHandlers | undefined,
  signal?: AbortSignal,
): Promise<void> {
  let cursor: string | undefined
  const seen = new Set<string>()
  const startedAt = Date.now()

  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    const params = new URLSearchParams()
    if (cursor) params.set("after", cursor)
    params.set("limit", String(STREAM_PAGE_LIMIT))
    params.set("wait_ms", String(STREAM_WAIT_MS))

    const payload = await fetchJson<JobEventsResponse>(
      `/jobs/${encodeURIComponent(jobId)}/events?${params.toString()}`,
      {
        method: "GET",
        signal,
      },
    )

    const events = Array.isArray(payload.events) ? payload.events : []
    let sawDoneEvent = false
    for (const event of events) {
      const eventId = typeof event.id === "string" ? event.id : ""
      if (eventId && seen.has(eventId)) continue
      if (eventId) seen.add(eventId)
      if (eventId) cursor = eventId

      const eventType = typeof event.type === "string" ? event.type : ""
      const delta = typeof event.delta === "string" ? event.delta : ""
      if (eventType === "answer_delta" && delta) {
        handlers?.onAnswerDelta?.(delta)
      } else if (eventType === "reasoning_delta" && delta) {
        handlers?.onReasoningDelta?.(delta)
      } else if (eventType === "error") {
        handlers?.onError?.(delta || "Backend job failed")
        throw new Error(delta || "Backend job failed")
      } else if (eventType === "done") {
        handlers?.onDone?.()
        sawDoneEvent = true
      }
    }

    if (typeof payload.next_cursor === "string" && payload.next_cursor.trim()) {
      cursor = payload.next_cursor
    }

    if (sawDoneEvent) {
      return
    }

    const status = String(payload.status || "").toUpperCase()
    if (payload.done || status === "COMPLETED") {
      handlers?.onDone?.()
      return
    }
    if (status === "FAILED") {
      handlers?.onError?.(payload.error || "Backend job failed")
      throw new Error(payload.error || "Backend job failed")
    }
  }

  throw new Error("Timed out waiting for backend stream events")
}

async function requestJobResult(
  endpoint: "/chat" | "/continue",
  body: Record<string, unknown>,
  streamHandlers?: JobStreamHandlers,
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
    const streamEligible =
      ENABLE_JOB_EVENT_STREAMING &&
      started.stream_supported === true &&
      started.stream_protocol === "job-events-v1"

    let streamCompleted = false
    if (streamEligible) {
      try {
        await streamJobEvents(started.job_id, streamHandlers, signal)
        streamCompleted = true
      } catch (error) {
        if (signal?.aborted) {
          throw (error instanceof Error ? error : new Error("Request cancelled"))
        }
        // Auto-fallback to canonical polling path.
      }
    }

    let result: BackendResult
    if (streamCompleted) {
      const finalStatus = await fetchJobStatus(started.job_id, signal)
      const status = String(finalStatus.status || "").toUpperCase()
      if (status === "COMPLETED" && finalStatus.result && typeof finalStatus.result === "object") {
        result = finalStatus.result as BackendResult
      } else if (status === "FAILED") {
        throw new Error(finalStatus.error || "Backend job failed")
      } else {
        result = await pollJobResult(started.job_id, signal)
      }
    } else {
      result = await pollJobResult(started.job_id, signal)
    }

    if (!result.session_id && started.session_id) {
      return { ...result, session_id: started.session_id }
    }
    return result
  }

  return started
}

export async function requestAssistantReply({
  question,
  sessionId,
  webSearch,
  explanationDepth,
  model,
  files,
  preparedUploadIds,
  preparedBundleId,
  topicName,
  requestedContentTypes,
  stream,
  signal,
}: RequestAssistantReplyInput): Promise<AssistantReply> {
  const body: Record<string, unknown> = sessionId ? { session_id: sessionId, question } : { question }
  if (webSearch) body.web_search = true
  if (model) body.model = model
  if (explanationDepth) {
    if (sessionId) {
      body.update_profile = { explanation_depth: explanationDepth }
    } else {
      body.user_profile = { explanation_depth: explanationDepth }
    }
  }
  if (files?.length) body.files = files
  if (preparedUploadIds?.length) body.prepared_upload_ids = preparedUploadIds
  if (!sessionId && preparedBundleId) body.prepared_bundle_id = preparedBundleId
  if (topicName) body.topic_name = topicName
  if (requestedContentTypes?.length) body.requested_content_types = requestedContentTypes
  const result = await requestJobResult(
    sessionId ? "/continue" : "/chat",
    body,
    stream,
    signal,
  )
  return toAssistantReply(result, sessionId)
}

export async function startBackendSession({
  question,
  learnerContext,
  webSearch,
  explanationDepth,
  model,
  files,
  preparedUploadIds,
  preparedBundleId,
  topicName,
  requestedContentTypes,
  stream,
  signal,
}: StartBackendSessionInput): Promise<BackendRunResult> {
  const payload: Record<string, unknown> = { question }
  if (webSearch) payload.web_search = true
  if (model) payload.model = model
  if (topicName) payload.topic_name = topicName

  const userProfile: Record<string, unknown> = {}
  if (learnerContext?.trim()) {
    userProfile.other_context = learnerContext.trim()
  }
  if (explanationDepth) {
    userProfile.explanation_depth = explanationDepth
  }
  if (Object.keys(userProfile).length > 0) {
    payload.user_profile = userProfile
  }

  if (files?.length) payload.files = files
  if (preparedUploadIds?.length) payload.prepared_upload_ids = preparedUploadIds
  if (preparedBundleId) payload.prepared_bundle_id = preparedBundleId
  if (requestedContentTypes?.length) payload.requested_content_types = requestedContentTypes

  const result = await requestJobResult("/chat", payload, stream, signal)
  if (!result.session_id) {
    throw new Error("Backend did not return a session id")
  }

  return {
    sessionId: result.session_id,
    blockId: result.block?.id,
    blockContent: result.block?.content,
    blockThinking: extractThinking(result.block?.metadata),
    blockModel: extractModel(result.block?.metadata),
    responseKind:
      typeof result.block?.metadata?.response_kind === "string"
        ? result.block.metadata.response_kind
        : undefined,
  }
}

export async function continueBackendSession({
  sessionId,
  question,
  parentBlockId,
  contextBlockId,
  highlightContext,
  webSearch,
  explanationDepth,
  model,
  files,
  preparedUploadIds,
  topicName,
  requestedContentTypes,
  componentEdit,
  stream,
  signal,
}: ContinueBackendSessionInput): Promise<BackendRunResult> {
  const payload: Record<string, unknown> = {
    session_id: sessionId,
    question,
  }
  if (webSearch) payload.web_search = true
  if (model) payload.model = model
  if (topicName) payload.topic_name = topicName
  if (parentBlockId) payload.parent_block_id = parentBlockId
  if (contextBlockId) payload.context_block_id = contextBlockId
  if (highlightContext) payload.highlight_context = highlightContext

  if (explanationDepth) payload.update_profile = { explanation_depth: explanationDepth }

  if (files?.length) payload.files = files
  if (preparedUploadIds?.length) payload.prepared_upload_ids = preparedUploadIds
  if (requestedContentTypes?.length) payload.requested_content_types = requestedContentTypes
  if (componentEdit) payload.component_edit = componentEdit

  const result = await requestJobResult("/continue", payload, stream, signal)
  if (!result.session_id) {
    throw new Error("Backend did not return a session id")
  }

  return {
    sessionId: result.session_id,
    blockId: result.block?.id,
    blockContent: result.block?.content,
    blockThinking: extractThinking(result.block?.metadata),
    blockModel: extractModel(result.block?.metadata),
    responseKind:
      typeof result.block?.metadata?.response_kind === "string"
        ? result.block.metadata.response_kind
        : undefined,
    block: result.block,
    updateMode: result.update_mode,
    targetBlockId: result.target_block_id,
    strictSelectionApplied: result.strict_selection_applied,
  }
}

interface SessionAnalysisResponse {
  success?: boolean
  analysis_id?: string
  source_block_id?: string
  component_type?: string
  action?: string
  content?: string
  cached?: boolean
  updated_at?: string
  error?: string
}

interface SessionItemChangesResponse {
  success?: boolean
  session_id?: string
  item_change_records?: BackendItemChangeRecord[]
  error?: string
}

export interface RequestSessionComponentAnalysisInput {
  sessionId: string
  sourceBlockId: string
  componentType: "table" | "graph" | "image"
  action: "analyze"
  instruction: string
  componentData?: Record<string, unknown>
  model?: string
  signal?: AbortSignal
}

export interface SessionComponentAnalysisResult {
  analysisId: string
  sourceBlockId: string
  componentType: string
  action: string
  content: string
  cached: boolean
  updatedAt?: string
}

export interface FetchSessionItemChangesInput {
  sessionId: string
  sourceBlockId?: string
  targetBlockId?: string
  componentType?: string
  eventType?: string
  action?: string
  limit?: number
  signal?: AbortSignal
}

export async function fetchSessionItemChanges({
  sessionId,
  sourceBlockId,
  targetBlockId,
  componentType,
  eventType,
  action,
  limit,
  signal,
}: FetchSessionItemChangesInput): Promise<BackendItemChangeRecord[]> {
  const params = new URLSearchParams({ id: sessionId })
  if (sourceBlockId) params.set("source_block_id", sourceBlockId)
  if (targetBlockId) params.set("target_block_id", targetBlockId)
  if (componentType) params.set("component_type", componentType)
  if (eventType) params.set("event_type", eventType)
  if (action) params.set("action", action)
  if (typeof limit === "number" && Number.isFinite(limit)) params.set("limit", String(Math.max(1, Math.floor(limit))))

  const data = await fetchJson<SessionItemChangesResponse>(`/session/changes?${params.toString()}`, {
    method: "GET",
    signal,
  })
  if (data.success === false) {
    throw new Error(data.error || "Failed to fetch session item changes")
  }
  return Array.isArray(data.item_change_records) ? data.item_change_records : []
}

export async function requestSessionComponentAnalysis({
  sessionId,
  sourceBlockId,
  componentType,
  action,
  instruction,
  componentData,
  model,
  signal,
}: RequestSessionComponentAnalysisInput): Promise<SessionComponentAnalysisResult> {
  const data = await fetchJson<SessionAnalysisResponse>("/session/analysis", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      source_block_id: sourceBlockId,
      component_type: componentType,
      action,
      instruction,
      component_data: componentData,
      model,
    }),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to analyze component")
  }

  if (!data.analysis_id || !data.source_block_id || !data.component_type || !data.action) {
    throw new Error("Component analysis payload missing required fields")
  }

  return {
    analysisId: data.analysis_id,
    sourceBlockId: data.source_block_id,
    componentType: data.component_type,
    action: data.action,
    content: data.content || "",
    cached: Boolean(data.cached),
    updatedAt: data.updated_at,
  }
}

export interface BackendSessionSummary {
  id: string
  title?: string
  created_at?: string
  updated_at?: string
  user_profile?: Record<string, unknown>
}

interface ListSessionsResponse {
  success?: boolean
  sessions?: BackendSessionSummary[]
  next_cursor?: string | null
  error?: string
}

export interface FetchUserSessionsOptions {
  limit?: number
  cursor?: string
  signal?: AbortSignal
}

export interface FetchUserSessionsResult {
  sessions: BackendSessionSummary[]
  nextCursor: string | null
}

export async function fetchUserSessions(
  opts: FetchUserSessionsOptions = {},
): Promise<FetchUserSessionsResult> {
  const { limit = 20, cursor, signal } = opts
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor) params.set("cursor", cursor)
  const data = await fetchJson<ListSessionsResponse>(`/sessions?${params.toString()}`, {
    method: "GET",
    signal,
  })
  if (data.success === false) {
    throw new Error(data.error || "Failed to list sessions")
  }
  return {
    sessions: data.sessions ?? [],
    nextCursor: data.next_cursor ?? null,
  }
}

export interface UserDocument {
  name: string
  type: string
  size_bytes?: number | null
  session_id?: string | null
  session_title?: string | null
  updated_at?: string | null
  s3_key?: string | null
  s3_bucket?: string | null
  index_status?: string | null
  index_error?: string | null
  file_search_file_id?: string | null
  preview_text?: string | null
}

interface ListDocumentsResponse {
  success?: boolean
  documents?: UserDocument[]
  error?: string
}

interface DocumentDownloadResponse {
  success?: boolean
  download_url?: string
  error?: string
}

interface DeleteDocumentResponse {
  success?: boolean
  deleted?: boolean
  storage?: UserStorageUsage
  error?: string
}

export interface FetchUserDocumentsOptions {
  limit?: number
  includePreview?: boolean
  signal?: AbortSignal
}

export async function fetchUserDocuments(opts: FetchUserDocumentsOptions = {}): Promise<UserDocument[]> {
  const { limit = 100, includePreview = true, signal } = opts
  const params = new URLSearchParams({
    limit: String(limit),
    include_preview: includePreview ? "true" : "false",
  })

  const data = await fetchJson<ListDocumentsResponse>(`/documents?${params.toString()}`, {
    method: "GET",
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to list documents")
  }

  return Array.isArray(data.documents) ? data.documents : []
}

export async function fetchDocumentDownloadUrl(params: {
  s3_key: string
  s3_bucket?: string
  session_id?: string
  name?: string
  type?: string
  disposition?: "attachment" | "inline"
}): Promise<string> {
  const query = new URLSearchParams({
    s3_key: params.s3_key,
    disposition: params.disposition ?? "attachment",
  })
  if (params.s3_bucket) query.set("s3_bucket", params.s3_bucket)
  if (params.session_id) query.set("session_id", params.session_id)
  if (params.name) query.set("name", params.name)
  if (params.type) query.set("type", params.type)

  const data = await fetchJson<DocumentDownloadResponse>(`/documents/download?${query.toString()}`, {
    method: "GET",
  })

  if (data.success === false || !data.download_url) {
    throw new Error(data.error || "Failed to generate document download link")
  }
  return data.download_url
}

export async function deleteUserDocument(params: {
  s3_key: string
  s3_bucket?: string
  session_id?: string
}): Promise<{ deleted: boolean; storage: UserStorageUsage }> {
  const query = new URLSearchParams({
    s3_key: params.s3_key,
  })
  if (params.s3_bucket) query.set("s3_bucket", params.s3_bucket)
  if (params.session_id) query.set("session_id", params.session_id)

  const data = await fetchJson<DeleteDocumentResponse>(`/documents?${query.toString()}`, {
    method: "DELETE",
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to delete document")
  }

  return {
    deleted: Boolean(data.deleted),
    storage: normalizeStorageUsage(data.storage),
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

/** Fetch only the session title (lightweight — reuses fetchBackendSession). */
export async function fetchSessionTitle(sessionId: string, signal?: AbortSignal): Promise<string> {
  const session = await fetchBackendSession(sessionId, signal)
  return (session.title ?? "").trim()
}

export async function updateBackendSessionTitle(
  sessionId: string,
  title: string,
  signal?: AbortSignal,
): Promise<{ sessionId: string; title: string; updatedAt?: string }> {
  const data = await fetchJson<UpdateSessionResponse>(`/session?id=${encodeURIComponent(sessionId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to update session")
  }

  return {
    sessionId: data.session_id || sessionId,
    title: typeof data.title === "string" && data.title.trim() ? data.title : title,
    updatedAt: data.updated_at,
  }
}

export async function deleteBackendSession(sessionId: string, signal?: AbortSignal): Promise<void> {
  const data = await fetchJson<DeleteSessionResponse>(`/session?id=${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    signal,
  })

  if (data.success === false || data.deleted === false) {
    throw new Error(data.error || "Failed to delete session")
  }
}

export interface SharedPreviewBlock {
  block_id: string
  title: string
  snippet: string
  created_at?: string
}

export interface SharedSessionPreviewPayload {
  session_id: string
  title: string
  created_at?: string
  updated_at?: string
  block_count?: number
  top_blocks: SharedPreviewBlock[]
}

export interface SharedSessionFullBlock {
  id: string
  content: string
  block_type?: string
  created_at?: string
  metadata?: Record<string, unknown>
  subblocks?: SharedSessionFullBlock[]
}

export interface SharedSessionFullPayload {
  session: {
    id: string
    title: string
    created_at?: string
    updated_at?: string
    messages?: Array<{ role: "user" | "assistant"; content: string }>
    blocks?: SharedSessionFullBlock[]
  }
}

export interface SharedSessionSummary {
  share_id: string
  session_id: string
  owner_user_id: string
  created_at: string
  revoked: boolean
  revoked_at?: string
  version?: string
  title?: string
}

export interface SharedSessionResult {
  accessLevel: "preview" | "full"
  share: SharedSessionSummary
  payload: SharedSessionPreviewPayload | SharedSessionFullPayload
}

export async function createSessionShareLink(sessionId: string, signal?: AbortSignal): Promise<{
  shareId: string
  shareUrl: string
  createdAt?: string
  revoked: boolean
}> {
  const data = await fetchJson<CreateSessionShareResponse>("/session/shares", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to create session share link")
  }

  if (!data.share_id || !data.share_url) {
    throw new Error("Session share link data missing from backend response")
  }

  return {
    shareId: data.share_id,
    shareUrl: data.share_url,
    createdAt: data.created_at,
    revoked: Boolean(data.revoked),
  }
}

export async function listSessionShareLinks(sessionId: string, signal?: AbortSignal): Promise<SharedSessionSummary[]> {
  const data = await fetchJson<ListSessionSharesResponse>(`/session/shares?session_id=${encodeURIComponent(sessionId)}`, {
    method: "GET",
    signal,
  })
  if (data.success === false) {
    throw new Error(data.error || "Failed to list session share links")
  }
  return Array.isArray(data.items) ? data.items : []
}

export async function revokeSessionShareLink(token: string, signal?: AbortSignal): Promise<void> {
  const data = await fetchJson<RevokeSessionShareResponse>(`/session/shares/${encodeURIComponent(token)}`, {
    method: "DELETE",
    signal,
  })
  if (data.success === false || data.revoked === false) {
    throw new Error(data.error || "Failed to revoke session share link")
  }
}

export async function fetchSharedSession(token: string, signal?: AbortSignal): Promise<SharedSessionResult> {
  let data: SharedSessionFetchResponse
  try {
    // Prefer query-form endpoint so share reads still work when `{token}` path routes are not deployed.
    data = await fetchJson<SharedSessionFetchResponse>(`/session/shares?token=${encodeURIComponent(token)}`, {
      method: "GET",
      signal,
    })
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
      data = await fetchJson<SharedSessionFetchResponse>(`/session/shares/${encodeURIComponent(token)}`, {
        method: "GET",
        signal,
      })
    } else {
      throw error
    }
  }
  if (data.success === false) {
    throw new Error(data.error || "Failed to load shared session")
  }
  if (!data.access_level || !data.share || !data.payload) {
    throw new Error("Shared session payload missing from backend response")
  }
  return {
    accessLevel: data.access_level,
    share: data.share,
    payload: data.payload,
  }
}

export interface UserMemory {
  memory: Record<string, unknown>
  hasMemory: boolean
}

export interface UpdateUserMemoryInput {
  first_name?: string
  last_name?: string
  nickname?: string
  preferred_name?: string
  onboarding_goals?: string[]
  discovery_source?: string
  discovery_source_other?: string
  user_role?: string
  background_level?: string
  complete_onboarding?: boolean
  // Legacy payload compatibility
  name?: string
  dob?: string
  interest?: string
}

export async function fetchUserMemory(signal?: AbortSignal): Promise<UserMemory> {
  const data = await fetchJson<MemoryResponse>("/memory", {
    method: "GET",
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to load memory")
  }

  return {
    memory: data.memory ?? {},
    hasMemory: Boolean(data.has_memory && data.memory && Object.keys(data.memory).length > 0),
  }
}

export interface UserStatus {
  usage: {
    total_tokens_used: number
    limit: number
    reset_date: string
  }
  storage: UserStorageUsage
}

export interface UserStorageUsage {
  used_bytes: number
  reserved_bytes: number
  limit_bytes: number
  available_bytes: number
}

interface StatusResponse {
  success: boolean
  usage?: UserStatus["usage"]
  storage?: UserStorageUsage
  error?: string
}

function normalizeStorageUsage(storage?: Partial<UserStorageUsage> | null): UserStorageUsage {
  const usedBytes = Number(storage?.used_bytes ?? 0)
  const reservedBytes = Number(storage?.reserved_bytes ?? 0)
  const limitBytes = Number(storage?.limit_bytes ?? 0)
  const availableFromServer = Number(storage?.available_bytes)
  const availableBytes = Number.isFinite(availableFromServer)
    ? availableFromServer
    : Math.max(0, limitBytes - usedBytes - reservedBytes)
  return {
    used_bytes: Number.isFinite(usedBytes) ? Math.max(0, usedBytes) : 0,
    reserved_bytes: Number.isFinite(reservedBytes) ? Math.max(0, reservedBytes) : 0,
    limit_bytes: Number.isFinite(limitBytes) ? Math.max(0, limitBytes) : 0,
    available_bytes: Number.isFinite(availableBytes) ? Math.max(0, availableBytes) : 0,
  }
}

export async function fetchUserStatus(signal?: AbortSignal): Promise<UserStatus> {
  const data = await fetchJson<StatusResponse>("/status", {
    method: "GET",
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to load status")
  }

  return {
    usage: data.usage || {
      total_tokens_used: 0,
      limit: 5000000,
      reset_date: "",
    },
    storage: normalizeStorageUsage(data.storage),
  }
}

export async function updateUserMemory(input: UpdateUserMemoryInput, signal?: AbortSignal): Promise<UserMemory> {
  const body: Record<string, unknown> = {}

  const hasOwn = (key: keyof UpdateUserMemoryInput) => Object.prototype.hasOwnProperty.call(input, key)
  const assignTrimmed = (key: keyof UpdateUserMemoryInput) => {
    if (!hasOwn(key)) return
    const value = input[key]
    body[key] = value == null ? "" : String(value).trim()
  }

  assignTrimmed("first_name")
  assignTrimmed("last_name")
  assignTrimmed("nickname")
  assignTrimmed("preferred_name")
  assignTrimmed("discovery_source")
  assignTrimmed("discovery_source_other")
  assignTrimmed("user_role")
  assignTrimmed("background_level")
  assignTrimmed("name")
  assignTrimmed("dob")
  assignTrimmed("interest")

  if (hasOwn("onboarding_goals")) {
    const raw = input.onboarding_goals
    body.onboarding_goals = Array.isArray(raw) ? raw : []
  }

  if (hasOwn("complete_onboarding")) {
    body.complete_onboarding = Boolean(input.complete_onboarding)
  }

  const data = await fetchJson<MemoryResponse>("/memory", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })

  if (data.success === false) {
    throw new Error(data.error || "Failed to save memory")
  }

  return {
    memory: data.memory ?? {},
    hasMemory: Boolean(data.has_memory && data.memory && Object.keys(data.memory).length > 0),
  }
}

export async function submitFeedback(params: {
  sessionId?: string
  blockId?: string
  messageId?: string
  vote: "up" | "down"
  contentSnippet?: string
  signal?: AbortSignal
}): Promise<void> {
  const body: Record<string, unknown> = { vote: params.vote }
  if (params.sessionId) body.session_id = params.sessionId
  if (params.blockId) body.block_id = params.blockId
  if (params.messageId) body.message_id = params.messageId
  if (params.contentSnippet) body.content_snippet = params.contentSnippet

  await fetchJson<{ success?: boolean; error?: string }>("/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: params.signal,
  })
}

export async function clearUserMemory(signal?: AbortSignal): Promise<void> {
  const data = await fetchJson<MemoryResponse>("/memory", {
    method: "DELETE",
    signal,
  })

  if (data.success === false || data.cleared === false) {
    throw new Error(data.error || "Failed to clear memory")
  }
}
