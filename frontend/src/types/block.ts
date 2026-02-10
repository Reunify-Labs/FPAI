/* ═══════════════════════════════════════════════════════════
 *  Block Interface Types
 *
 *  These types model the FP-AI "block tree" learning interface.
 *  A Session contains a tree of Blocks organized by depth + parentId.
 *  Horizontal (depth) = deeper into the concept.
 *  Vertical (threadId) = forward progression at the same level.
 *
 *  See: .ai_context/fp-ai-block-interface.md
 * ═══════════════════════════════════════════════════════════ */

export type BlockStatus = "draft" | "confirmed" | "learning" | "completed"

export type MediaType = "image" | "video" | "diagram" | "animation"

export interface MediaItem {
  id: string
  type: MediaType
  source: string // URL or local placeholder path
  label?: string
}

export interface BlockChatMessage {
  id: string
  role: "user" | "assistant"
  text: string
  createdAt: string
}

export interface Block {
  id: string
  title: string
  depth: number // 0 = main block
  parentId: string | null // null for root block
  threadId: string // blocks in same vertical thread share this
  status: BlockStatus
  summary?: string // 1–2 line recap shown in card header
  content: string // Markdown/HTML content for the block
  media?: MediaItem[]
  messages: BlockChatMessage[] // local chat history for this block only
}

export interface Session {
  id: string
  question: string // e.g. "How does Clawdbot work?"
  createdAt: string
  blocks: Block[] // forms a tree via parentId + depth + threadId
  activeBlockId: string // which block the user is currently focused on
}
