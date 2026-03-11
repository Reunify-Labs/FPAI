import { sendFrontendEventsBatch } from "@/lib/api"

export type FrontendEventName =
  | "navigation.page_view"
  | "chat.send_started"
  | "chat.send_succeeded"
  | "chat.send_failed"
  | "upload.presign_requested"
  | "upload.put_succeeded"
  | "upload.put_failed"
  | "session.created"
  | "session.renamed"
  | "session.deleted"
  | "session.share_link_created"
  | "session.share_link_copied"
  | "component_action.opened"
  | "component_action.started"
  | "component_action.succeeded"
  | "component_action.failed"
  | "feedback.submitted"
  | "auth.session_expired"

export type FrontendEventPropValue = string | number | boolean | null

export interface FrontendEventPayload {
  name: FrontendEventName
  occurred_at: string
  page_path: string
  surface?: string
  session_id?: string
  job_id?: string
  outcome?: string
  duration_ms?: number
  model?: string
  props?: Record<string, FrontendEventPropValue>
}

export interface TrackFrontendEventInput {
  name: FrontendEventName
  occurredAt?: string
  pagePath?: string
  surface?: string
  sessionId?: string
  jobId?: string
  outcome?: string
  durationMs?: number
  model?: string
  props?: Record<string, FrontendEventPropValue | undefined>
}

const MAX_QUEUE_SIZE = 200
const MAX_BATCH_SIZE = 20
const FLUSH_INTERVAL_MS = 4000
const MAX_PROPS = 24
const MAX_EVENT_BYTES = 4096

let queue: FrontendEventPayload[] = []
let flushTimer: number | null = null
let isFlushing = false

function nowIso(): string {
  return new Date().toISOString()
}

function toPagePath(raw: string | undefined): string {
  const fallback = typeof window !== "undefined" ? window.location.pathname : "/"
  const next = String(raw || fallback || "/").trim()
  if (!next) return "/"
  return next.slice(0, 300)
}

function toShortText(value: string | undefined, maxLen: number): string | undefined {
  if (!value) return undefined
  const cleaned = String(value).trim()
  if (!cleaned) return undefined
  return cleaned.slice(0, maxLen)
}

function toDurationMs(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined
  const rounded = Math.round(value)
  if (rounded < 0 || rounded > 86_400_000) return undefined
  return rounded
}

function toProps(input: Record<string, FrontendEventPropValue | undefined> | undefined): Record<string, FrontendEventPropValue> | undefined {
  if (!input) return undefined
  const entries = Object.entries(input).slice(0, MAX_PROPS)
  if (entries.length === 0) return undefined

  const out: Record<string, FrontendEventPropValue> = {}
  for (const [rawKey, rawValue] of entries) {
    const key = String(rawKey || "").trim().slice(0, 64)
    if (!key) continue
    if (rawValue === undefined) continue
    if (rawValue === null || typeof rawValue === "boolean" || typeof rawValue === "number") {
      out[key] = rawValue
      continue
    }
    out[key] = String(rawValue).slice(0, 400)
  }

  return Object.keys(out).length > 0 ? out : undefined
}

function normalizeEvent(input: TrackFrontendEventInput): FrontendEventPayload | null {
  if (!input || !input.name) return null

  const event: FrontendEventPayload = {
    name: input.name,
    occurred_at: toShortText(input.occurredAt, 64) || nowIso(),
    page_path: toPagePath(input.pagePath),
  }

  const surface = toShortText(input.surface, 64)
  const sessionId = toShortText(input.sessionId, 96)
  const jobId = toShortText(input.jobId, 96)
  const outcome = toShortText(input.outcome, 24)
  const model = toShortText(input.model, 80)
  const durationMs = toDurationMs(input.durationMs)
  const props = toProps(input.props)

  if (surface) event.surface = surface
  if (sessionId) event.session_id = sessionId
  if (jobId) event.job_id = jobId
  if (outcome) event.outcome = outcome
  if (model) event.model = model
  if (durationMs !== undefined) event.duration_ms = durationMs
  if (props) event.props = props

  if (JSON.stringify(event).length > MAX_EVENT_BYTES) {
    const compact = { ...event, props: undefined }
    if (JSON.stringify(compact).length > MAX_EVENT_BYTES) {
      return null
    }
    return compact
  }

  return event
}

function scheduleFlush(delayMs: number = FLUSH_INTERVAL_MS): void {
  if (flushTimer !== null || queue.length === 0) return
  flushTimer = window.setTimeout(() => {
    flushTimer = null
    void flushFrontendEvents()
  }, delayMs)
}

export async function flushFrontendEvents(): Promise<void> {
  if (isFlushing || queue.length === 0) return
  isFlushing = true

  try {
    const batch = queue.slice(0, MAX_BATCH_SIZE)
    queue = queue.slice(batch.length)
    await sendFrontendEventsBatch(batch)
  } catch {
    // Analytics is fail-open by design. Never block UX on ingest failures.
  } finally {
    isFlushing = false
    if (queue.length > 0) {
      scheduleFlush(750)
    }
  }
}

export function trackFrontendEvent(input: TrackFrontendEventInput): void {
  if (typeof window === "undefined") return

  const event = normalizeEvent(input)
  if (!event) return

  if (queue.length >= MAX_QUEUE_SIZE) {
    queue = queue.slice(queue.length - MAX_QUEUE_SIZE + 1)
  }
  queue.push(event)

  if (queue.length >= MAX_BATCH_SIZE) {
    void flushFrontendEvents()
    return
  }
  scheduleFlush()
}
