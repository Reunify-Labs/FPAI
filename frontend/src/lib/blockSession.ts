import type { Block, BlockStatus, ContentNode, MediaItem, PreBlockMessage, Session } from "@/types/block"
import type { BackendBlockNode, BackendSession, BackendToolResult } from "@/lib/api"
import { normalizeSessionFacingText } from "@/lib/sessionText"

interface ToUiSessionOptions {
  activeBlockId?: string
  questionFallback?: string
}

function toText(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function normalizeForCompare(input: string): string {
  return input.replace(/\s+/g, " ").trim().toLowerCase()
}

function messageContentToText(content: unknown): string {
  if (typeof content === "string") return content

  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const item of content) {
      if (typeof item === "string") {
        const text = item.trim()
        if (text) parts.push(text)
        continue
      }
      const record = toRecord(item)
      const text = toText(record.text).trim()
      if (text) {
        parts.push(text)
        continue
      }
      const nested = messageContentToText(record.content).trim()
      if (nested) parts.push(nested)
    }
    return parts.join("\n\n")
  }

  const record = toRecord(content)
  const directText = toText(record.text).trim()
  if (directText) return directText
  return messageContentToText(record.content).trim()
}

function extractMessageAttachments(message: Record<string, unknown>): PreBlockMessage["attachments"] | undefined {
  const rawList = Array.isArray(message.attachments)
    ? message.attachments
    : Array.isArray(message.files)
      ? message.files
      : []

  const attachments = rawList
    .map((raw) => {
      const record = toRecord(raw)
      const name = toText(record.name).trim()
      const url =
        toText(record.url).trim()
        || toText(record.data_url).trim()
        || toText(record.file_url).trim()
      if (!name) return null
      return {
        name,
        ...(url ? { url } : {}),
        type: toText(record.type).trim() || "application/octet-stream",
        ...(typeof record.size_bytes === "number" ? { size: Number(record.size_bytes) } : {}),
      }
    })
    .filter((value): value is { name: string; type: string; url?: string; size?: number } => Boolean(value))

  return attachments.length > 0 ? attachments : undefined
}

function stripMarkdown(input: string): string {
  return input
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`+/g, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function clamp(input: string, max: number): string {
  return input.length > max ? `${input.slice(0, Math.max(0, max - 3)).trimEnd()}...` : input
}

function deriveTitle(node: BackendBlockNode, depth: number, index: number): string {
  const userMessage = normalizeSessionFacingText(toText(node.metadata?.user_message))
  if (userMessage) return clamp(userMessage.replace(/\s+/g, " "), 78)

  const content = toText(node.content)
  const heading = content.match(/^#{1,3}\s+(.+)$/m)?.[1]?.trim()
  if (heading) return clamp(heading, 78)

  const fallback = stripMarkdown(content).split(/[.!?]\s/)[0]?.trim()
  if (fallback) return clamp(fallback, 78)

  return depth === 0 ? `Main Block ${index + 1}` : `Sub Block ${index + 1}`
}

function deriveSummary(content: string): string | undefined {
  const clean = stripMarkdown(content)
  if (!clean) return undefined

  const first = clean.split(/[.!?]\s/)[0]?.trim() || clean
  return clamp(first, 150)
}

function deriveQuestionFromMessages(messages: unknown): string {
  if (!Array.isArray(messages)) return ""
  for (const raw of messages) {
    const record = toRecord(raw)
    if (toText(record.role).toLowerCase() !== "user") continue
    const text = normalizeSessionFacingText(messageContentToText(record.content))
    if (text) return text
  }
  return ""
}

function normalizeToolResults(raw: unknown): BackendToolResult[] {
  return Array.isArray(raw) ? (raw as BackendToolResult[]) : []
}

function extractMedia(node: BackendBlockNode): MediaItem[] {
  const media: MediaItem[] = []
  const seen = new Set<string>()
  const toolResults = normalizeToolResults(node.metadata?.tool_results)

  for (const result of toolResults) {
    const images = Array.isArray(result.images)
      ? result.images
      : Array.isArray(result.result?.images)
        ? (result.result.images as unknown[])
        : []

    if (images.length > 0) {
      for (const image of images) {
        const imageObj = toRecord(image)
        const src = toText(imageObj.url).trim()
        if (!src || seen.has(src)) continue
        seen.add(src)
        media.push({
          id: `media-${node.id || "block"}-${media.length + 1}`,
          type: "image",
          source: src,
          label: toText(imageObj.title) || "Image",
        })
      }
    }

    const videoUrl = toText(result.video_url).trim() || toText(result.result?.video_url).trim()
    if (videoUrl && !seen.has(videoUrl)) {
      seen.add(videoUrl)
      media.push({
        id: `media-${node.id || "block"}-${media.length + 1}`,
        type: result.tool_name === "generate_math_animation" ? "animation" : "video",
        source: videoUrl,
        label: result.tool_name === "generate_math_animation" ? "Generated animation" : "Video",
      })
    }
  }

  return media
}

function deriveStatus(node: BackendBlockNode, depth: number): BlockStatus {
  const hasChildren = (node.subblocks?.length || 0) > 0
  if (depth === 0) return "confirmed"
  if (hasChildren) return "confirmed"
  if (extractMedia(node).length > 0) return "learning"
  return "learning"
}

function buildContentNodesFromMetadata(
  metadata: Record<string, unknown> | undefined,
): ContentNode[] | undefined {
  const raw = metadata?.content_nodes
  if (!Array.isArray(raw) || raw.length === 0) return undefined

  const nodes: ContentNode[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const node = item as Record<string, unknown>
    const nodeType = typeof node.type === "string" ? node.type : ""

    switch (nodeType) {
      case "markdown":
        if (typeof node.content === "string") {
          nodes.push({ type: "markdown", content: node.content })
        }
        break
      case "media": {
        const mediaItem = node.item as Record<string, unknown> | undefined
        if (mediaItem && typeof mediaItem.source === "string") {
          nodes.push({
            type: "media",
            item: {
              id: String(mediaItem.id ?? `media-${nodes.length}`),
              type: (String(mediaItem.type ?? "image")) as MediaItem["type"],
              source: String(mediaItem.source),
              label: String(mediaItem.label ?? ""),
            },
          })
        }
        break
      }
      case "learningObjectives":
        if (Array.isArray(node.objectives)) {
          nodes.push({
            type: "learningObjectives",
            objectives: node.objectives.filter((o): o is string => typeof o === "string"),
          })
        }
        break
      case "keyTerms":
        if (Array.isArray(node.terms)) {
          const terms = (node.terms as Record<string, unknown>[])
            .filter((t) => typeof t.term === "string")
            .map((t) => ({
              term: String(t.term),
              definition: String(t.definition ?? ""),
            }))
          if (terms.length > 0) nodes.push({ type: "keyTerms", terms })
        }
        break
      case "references":
        if (Array.isArray(node.items)) {
          const items = (node.items as Record<string, unknown>[])
            .filter((r) => typeof r.text === "string")
            .map((r, i) => ({
              id: String(r.id ?? `ref-${i + 1}`),
              label: String(r.label ?? i + 1),
              text: String(r.text),
              ...(typeof r.url === "string" && r.url ? { url: r.url } : {}),
            }))
          if (items.length > 0) nodes.push({ type: "references", items })
        }
        break
      case "quiz":
        if (Array.isArray(node.questions)) {
          const questions = (node.questions as Record<string, unknown>[])
            .filter((q) => typeof q.question === "string" && Array.isArray(q.options))
            .map((q, i) => ({
              id: String(q.id ?? `q${i + 1}`),
              question: String(q.question),
              type: (String(q.type ?? "multiple_choice")) as "multiple_choice" | "true_false",
              options: (q.options as unknown[]).map((o) => String(o)),
              correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : 0,
            }))
          if (questions.length > 0) nodes.push({ type: "quiz", questions })
        }
        break
      case "tableOfContents":
        if (Array.isArray(node.items)) {
          const items = (node.items as Record<string, unknown>[])
            .filter((t) => typeof t.title === "string")
            .map((t) => ({
              id: String(t.id ?? ""),
              title: String(t.title),
              ...(typeof t.label === "string" ? { label: t.label } : {}),
            }))
          if (items.length > 0) nodes.push({ type: "tableOfContents", items })
        }
        break
      case "youtubeEmbed":
        if (typeof node.url === "string") {
          nodes.push({
            type: "youtubeEmbed",
            url: node.url,
            ...(typeof node.title === "string" ? { title: node.title } : {}),
          })
        }
        break
      case "translation":
        if (typeof node.original === "string" && typeof node.translated === "string") {
          nodes.push({
            type: "translation",
            original: node.original,
            translated: node.translated,
            ...(typeof node.language === "string" ? { language: node.language } : {}),
          })
        }
        break
      case "socialPostEmbed":
        nodes.push({
          type: "socialPostEmbed",
          ...(typeof node.platform === "string" ? { platform: node.platform } : {}),
          ...(typeof node.url === "string" ? { url: node.url } : {}),
          ...(typeof node.content === "string" ? { content: node.content } : {}),
          ...(typeof node.author === "string" ? { author: node.author } : {}),
        })
        break
      default:
        break
    }
  }

  return nodes.length > 0 ? nodes : undefined
}

function flattenBackendBlocks(
  nodes: BackendBlockNode[],
  depth: number,
  parentId: string | null,
  blocks: Block[],
  visitedIds: Set<string>,
): void {
  nodes.forEach((node, index) => {
    const id = toText(node.id) || `block-${depth}-${blocks.length + 1}`
    if (visitedIds.has(id)) return
    visitedIds.add(id)
    const content = toText(node.content).trim()
    const media = extractMedia(node)

    const meta = toRecord(node.metadata)
    const contentNodes = buildContentNodesFromMetadata(node.metadata)
    const hasRenderableStructuredContent =
      Boolean(contentNodes && contentNodes.length > 0) || media.length > 0
    blocks.push({
      id,
      title: deriveTitle(node, depth, index),
      depth,
      parentId,
      threadId: parentId ? `thread-${parentId}` : "thread-root",
      status: deriveStatus(node, depth),
      summary: deriveSummary(content),
      content: content || (hasRenderableStructuredContent ? "" : "No content returned from backend."),
      ...(contentNodes ? { contentNodes } : {}),
      media,
      messages: [],
      ...(normalizeSessionFacingText(toText(meta.user_message)) && {
        originQuestion: normalizeSessionFacingText(toText(meta.user_message)),
      }),
      ...((toText(meta.thinking) || toText(meta.reasoning_summary)) && {
        thinking: toText(meta.thinking) || toText(meta.reasoning_summary),
      }),
      ...(toText(meta.model) && { model: toText(meta.model) }),
      ...(toText(meta.highlight_context) && { highlightContext: toText(meta.highlight_context) }),
      ...(parentId && { sourceBlockId: parentId }),
      ...(typeof meta.response_kind === "string" && { responseKind: meta.response_kind }),
      ...(typeof meta.explanation_depth === "string" && { explanationDepth: meta.explanation_depth }),
    })

    flattenBackendBlocks(node.subblocks || [], depth + 1, id, blocks, visitedIds)
  })
}

function derivePreBlockConversation(backend: BackendSession, flattened: Block[]): PreBlockMessage[] | undefined {
  if (!Array.isArray(backend.messages) || backend.messages.length === 0) return undefined

  const rootOriginQuestions = new Set(
    flattened
      .filter((block) => block.depth === 0)
      .map((block) => normalizeForCompare(toText(block.originQuestion)))
      .filter((value) => value.length > 0),
  )

  const preBlock: PreBlockMessage[] = []
  for (const raw of backend.messages) {
    const record = toRecord(raw)
    const roleRaw = normalizeForCompare(toText(record.role))
    if (roleRaw !== "user" && roleRaw !== "assistant") continue

    const text = normalizeSessionFacingText(messageContentToText(record.content))
    if (!text) continue

    const role = roleRaw as PreBlockMessage["role"]
    const attachments = role === "user" ? extractMessageAttachments(record) : undefined
    preBlock.push(
      attachments
        ? { role, text, attachments }
        : { role, text },
    )

    /* Once we hit the first root block question, the pre-block phase is over. We include it, then stop. */
    if (role === "user" && rootOriginQuestions.size > 0 && rootOriginQuestions.has(normalizeForCompare(text))) {
      break
    }
  }

  return preBlock.length > 0 ? preBlock : undefined
}

function deriveSessionQuestion(
  backend: BackendSession,
  flattened: Block[],
  questionFallback?: string,
): string {
  if (questionFallback?.trim()) return questionFallback.trim()

  const rootWithMessage = (backend.blocks || []).find(
    (b) => normalizeSessionFacingText(toText(b.metadata?.user_message)).length > 0,
  )
  if (rootWithMessage) {
    return clamp(normalizeSessionFacingText(toText(rootWithMessage.metadata?.user_message)), 120)
  }

  const firstUserMessage = deriveQuestionFromMessages(backend.messages)
  if (firstUserMessage) return clamp(firstUserMessage, 120)

  const rootTitle = flattened.find((b) => b.depth === 0)?.title
  if (rootTitle) return rootTitle

  return "Untitled session"
}

export function toUiSession(backend: BackendSession, options: ToUiSessionOptions = {}): Session {
  const blocks: Block[] = []
  flattenBackendBlocks(backend.blocks || [], 0, null, blocks, new Set())

  const fallbackActive = blocks[0]?.id || ""
  const preBlockConversation = derivePreBlockConversation(backend, blocks)
  const analysisRecords = Array.isArray(backend.analysis_records)
    ? backend.analysis_records
        .filter((record): record is NonNullable<BackendSession["analysis_records"]>[number] => Boolean(record))
        .map((record) => ({
          analysisId: String(record.analysis_id || ""),
          sourceBlockId: String(record.source_block_id || ""),
          componentType: String(record.component_type || ""),
          action: String(record.action || ""),
          content: String(record.content || ""),
          ...(typeof record.updated_at === "string" && record.updated_at
            ? { updatedAt: record.updated_at }
            : {}),
        }))
        .filter((record) => record.analysisId && record.sourceBlockId && record.componentType && record.action)
    : undefined
  const itemChangeRecords = Array.isArray(backend.item_change_records)
    ? backend.item_change_records
        .filter((record): record is NonNullable<BackendSession["item_change_records"]>[number] => Boolean(record))
        .map((record) => ({
          changeId: String(record.change_id || ""),
          eventType: String(record.event_type || ""),
          action: String(record.action || ""),
          ...(typeof record.source_block_id === "string" && record.source_block_id
            ? { sourceBlockId: record.source_block_id }
            : {}),
          ...(typeof record.target_block_id === "string" && record.target_block_id
            ? { targetBlockId: record.target_block_id }
            : {}),
          ...(typeof record.component_type === "string" && record.component_type
            ? { componentType: record.component_type }
            : {}),
          ...(typeof record.update_mode === "string" && record.update_mode
            ? { updateMode: record.update_mode }
            : {}),
          ...(typeof record.instruction === "string" && record.instruction
            ? { instruction: record.instruction }
            : {}),
          ...(typeof record.session_id === "string" && record.session_id
            ? { sessionId: record.session_id }
            : {}),
          ...(typeof record.job_id === "string" && record.job_id
            ? { jobId: record.job_id }
            : {}),
          ...(record.metadata && typeof record.metadata === "object"
            ? { metadata: record.metadata }
            : {}),
          ...(typeof record.updated_at === "string" && record.updated_at
            ? { updatedAt: record.updated_at }
            : {}),
        }))
        .filter((record) => record.changeId && record.eventType && record.action)
    : undefined
  return {
    id: toText(backend.id) || `session-${Date.now().toString(36)}`,
    question: deriveSessionQuestion(backend, blocks, options.questionFallback),
    createdAt: toText(backend.created_at) || new Date().toISOString(),
    blocks,
    activeBlockId: options.activeBlockId || fallbackActive,
    ...(preBlockConversation ? { preBlockConversation } : {}),
    ...(analysisRecords && analysisRecords.length > 0 ? { analysisRecords } : {}),
    ...(itemChangeRecords && itemChangeRecords.length > 0 ? { itemChangeRecords } : {}),
  }
}

export function toUiBlockNode(
  node: BackendBlockNode,
  options: { depth?: number; parentId?: string | null } = {},
): Block | null {
  const blocks: Block[] = []
  flattenBackendBlocks([node], options.depth ?? 0, options.parentId ?? null, blocks, new Set())
  return blocks[0] ?? null
}
