/* ═══════════════════════════════════════════════════════════
 *  Block Content Adapter — Convert legacy content+media to
 *  interleaved content nodes for inline rendering.
 * ═══════════════════════════════════════════════════════════ */

import type { Block, ContentNode } from "@/types/block"
import { sanitizeCalibrationLeakForDisplay } from "@/lib/sessionText"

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
  const content = sanitizeCalibrationLeakForDisplay(block.content).trim()
  if (!content) return nodes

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
