/* ═══════════════════════════════════════════════════════════
 *  Block Content Adapter — Convert legacy content+media to
 *  interleaved content nodes for inline rendering.
 * ═══════════════════════════════════════════════════════════ */

import type { Block, ContentNode } from "@/types/block"
import { sanitizeCalibrationLeakForDisplay } from "@/lib/sessionText"

/**
 * Strip lines from markdown that contain URLs already present in the media list.
 * Prevents the same image/video from rendering both as inline text AND as a MediaPlaceholder card.
 */
function stripDuplicateMediaLines(markdown: string, mediaUrls: Set<string>): string {
  if (mediaUrls.size === 0) return markdown
  return markdown
    .split("\n")
    .filter((line) => {
      const urls = line.match(/https?:\/\/[^\s)>\]]+/g)
      if (!urls) return true
      /* Drop the line if ALL its URLs are already in media cards */
      const allDuplicated = urls.every((u) => {
        try {
          const base = new URL(u)
          base.search = ""
          return mediaUrls.has(base.toString()) || mediaUrls.has(u)
        } catch {
          return mediaUrls.has(u)
        }
      })
      return !allDuplicated
    })
    .join("\n")
}

/**
 * Splits markdown content by top-level sections (## or ### at line start).
 * Returns interleaved nodes: text sections + media placed after sections.
 */
export function adaptBlockToContentNodes(block: Block): ContentNode[] {
  if (block.contentNodes && block.contentNodes.length > 0) {
    return block.contentNodes
  }

  const nodes: ContentNode[] = []
  const media = block.media ?? []
  let content = sanitizeCalibrationLeakForDisplay(block.content).trim()
  if (!content) return nodes

  /* Collect media source URLs (with and without query params) for deduplication */
  const mediaUrls = new Set<string>()
  for (const m of media) {
    if (m.source) {
      mediaUrls.add(m.source)
      try {
        const base = new URL(m.source)
        base.search = ""
        mediaUrls.add(base.toString())
      } catch { /* ignore */ }
    }
  }
  content = stripDuplicateMediaLines(content, mediaUrls)

  /* Split before ## or ### at start of line */
  const sections = content.split(/\n(?=##\s|###\s)/).map((s) => s.trim()).filter(Boolean)
  if (sections.length === 0) sections.push(content)

  /* Interleave: section, media, section, media, ... remaining media at end */
  let mediaIdx = 0
  for (let i = 0; i < sections.length; i++) {
    nodes.push({ type: "markdown", content: sections[i] })
    if (mediaIdx < media.length) {
      nodes.push({ type: "media", item: media[mediaIdx++] })
    }
  }
  while (mediaIdx < media.length) {
    nodes.push({ type: "media", item: media[mediaIdx++] })
  }

  return nodes
}
