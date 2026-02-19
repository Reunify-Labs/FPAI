import type { Block, BlockStatus, MediaItem, Session } from "@/types/block"
import type { BackendBlockNode, BackendSession, BackendToolResult } from "@/lib/api"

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
  const userMessage = toText(node.metadata?.user_message).trim()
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

function flattenBackendBlocks(
  nodes: BackendBlockNode[],
  depth: number,
  parentId: string | null,
  blocks: Block[],
): void {
  nodes.forEach((node, index) => {
    const id = toText(node.id) || `block-${depth}-${blocks.length + 1}`
    const content = toText(node.content).trim()
    const media = extractMedia(node)

    const meta = toRecord(node.metadata)
    blocks.push({
      id,
      title: deriveTitle(node, depth, index),
      depth,
      parentId,
      threadId: parentId ? `thread-${parentId}` : "thread-root",
      status: deriveStatus(node, depth),
      summary: deriveSummary(content),
      content: content || "No content returned from backend.",
      media,
      messages: [],
      ...(toText(meta.user_message) && { originQuestion: toText(meta.user_message) }),
      ...((toText(meta.thinking) || toText(meta.reasoning_summary)) && {
        thinking: toText(meta.thinking) || toText(meta.reasoning_summary),
      }),
      ...(toText(meta.model) && { model: toText(meta.model) }),
      ...(toText(meta.highlight_context) && { highlightContext: toText(meta.highlight_context) }),
      ...(parentId && { sourceBlockId: parentId }),
    })

    flattenBackendBlocks(node.subblocks || [], depth + 1, id, blocks)
  })
}

function deriveSessionQuestion(
  backend: BackendSession,
  flattened: Block[],
  questionFallback?: string,
): string {
  if (questionFallback?.trim()) return questionFallback.trim()

  const rootWithMessage = (backend.blocks || []).find((b) => toText(b.metadata?.user_message).trim().length > 0)
  if (rootWithMessage) return clamp(toText(rootWithMessage.metadata?.user_message).trim(), 120)

  const rootTitle = flattened.find((b) => b.depth === 0)?.title
  if (rootTitle) return rootTitle

  return "Untitled session"
}

export function toUiSession(backend: BackendSession, options: ToUiSessionOptions = {}): Session {
  const blocks: Block[] = []
  flattenBackendBlocks(backend.blocks || [], 0, null, blocks)

  const fallbackActive = blocks[0]?.id || ""
  return {
    id: toText(backend.id) || `session-${Date.now().toString(36)}`,
    question: deriveSessionQuestion(backend, blocks, options.questionFallback),
    createdAt: toText(backend.created_at) || new Date().toISOString(),
    blocks,
    activeBlockId: options.activeBlockId || fallbackActive,
  }
}
