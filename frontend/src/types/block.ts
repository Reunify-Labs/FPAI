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

/* Structured block data for block-type components */
export interface ReferenceItem {
  id: string
  label?: string
  text: string
  url?: string
  citationType?: "footnote" | "inline" | "bibliography"
}

export interface KeyTermItem {
  term: string
  definition: string
}

export type QuizQuestionType =
  | "multiple_choice"
  | "true_false"
  | "multi_select"
  | "ordering"
  | "matching"
  | "short_answer"
  | "long_answer"

export interface QuizQuestion {
  id: string
  question: string
  type: QuizQuestionType
  options: string[]
  correctIndex: number
  /** For multi_select: indices of all correct answers */
  correctIndices?: number[]
  /** For ordering: correct order of option indices */
  correctOrder?: number[]
  /** For matching: pairs to match left↔right */
  matchPairs?: { left: string; right: string }[]
  /** For short/long answer: accepted correct answers */
  acceptedAnswers?: string[]
  /** Optional explanation shown after reveal */
  explanation?: string
}

export interface TocItem {
  id: string
  label?: string
  title: string
}

/* ── List style for bullet/ordered lists ── */
export type ListStyle =
  | "bullet"
  | "number"
  | "alphabet"
  | "alphabet_upper"
  | "roman"
  | "roman_upper"

/* ── Flashcard data ── */
export interface FlashcardItem {
  id: string
  front: string
  back: string
  variant?: "vocabulary" | "terminology" | "concept" | "formula" | "definition"
}

/* ── Diagram data ── */
export type DiagramType =
  | "timeline"
  | "flowchart"
  | "venn"
  | "mind_map"
  | "tree"
  | "arc"
  | "network"
  | "chord"
  | "sankey"
  | "illustration"
  | "brainstorming"

export interface DiagramNode {
  id: string
  label: string
  group?: string
}

export interface DiagramEdge {
  from: string
  to: string
  label?: string
  weight?: number
}

export interface DiagramData {
  diagramType: DiagramType
  title?: string
  nodes?: DiagramNode[]
  edges?: DiagramEdge[]
  /** For timeline: items with dates */
  items?: { label: string; date?: string; description?: string; group?: string }[]
  /** For venn: set definitions */
  sets?: { label: string; items: string[] }[]
  interactive?: boolean
  /** Optional Mermaid code for rendering */
  mermaidCode?: string
}

/* ── Simulation config ── */
export type SimulationType = "2d" | "3d"

export interface SimulationConfig {
  simulationType: SimulationType
  title?: string
  description?: string
  parameters?: { name: string; defaultValue: number; min?: number; max?: number; step?: number }[]
  code?: string
}

/* ── Link embed data ── */
export interface LinkEmbedData {
  url: string
  title?: string
  description?: string
  image?: string
  siteName?: string
}

/* Content nodes for interleaved block rendering (text + media inline) */
export type ContentNode =
  | { type: "markdown"; content: string }
  | { type: "media"; item: MediaItem }
  | { type: "learningObjectives"; objectives: string[] }
  | { type: "references"; items: ReferenceItem[] }
  | { type: "keyTerms"; terms: KeyTermItem[] }
  | { type: "quiz"; questions: QuizQuestion[] }
  | { type: "tableOfContents"; items: TocItem[] }
  | { type: "youtubeEmbed"; url: string; title?: string }
  | { type: "translation"; original: string; translated: string; language?: string }
  | { type: "socialPostEmbed"; platform?: string; url?: string; content?: string; author?: string }
  | { type: "date"; date: string; format?: "short" | "long" | "relative" }
  | { type: "flashcards"; cards: FlashcardItem[] }
  | { type: "linkEmbed"; data: LinkEmbedData }
  | { type: "simulation"; config: SimulationConfig }
  | { type: "diagram"; data: DiagramData }

export interface Block {
  id: string
  title: string
  depth: number // 0 = main block
  parentId: string | null // null for root block
  threadId: string // blocks in same vertical thread share this
  status: BlockStatus
  summary?: string // 1–2 line recap shown in card header
  content: string // Markdown/HTML content for the block (legacy)
  /** Interleaved content nodes; when present, used instead of content+media stack */
  contentNodes?: ContentNode[]
  media?: MediaItem[]
  messages: BlockChatMessage[] // local chat history for this block only

  /* ── Enhanced fields for the full block lifecycle ── */
  originQuestion?: string // the user's original question that created this block
  /** Attached files when block was created (for display) */
  originAttachments?: { id: string; name: string; type: string; dataUrl?: string }[]
  highlightContext?: string // text the user highlighted to trigger this sub-block
  /** When created from highlight: the block where the highlight was */
  sourceBlockId?: string
  thinking?: string // AI's reasoning/thinking process (shown in collapsible)
  model?: string // model used (default "Polaris Union")
  isEditable?: boolean // true while user can still edit before confirming
  /** From backend: "clarification" = response, "answer" = main block content */
  responseKind?: string
  /** From backend: "Short" | "Medium" | "Long" — only for main blocks */
  explanationDepth?: string
}

/** Pre-block conversation (user inputs + AI responses before block creation) */
export interface PreBlockMessage {
  role: "user" | "assistant"
  text: string
  attachments?: { name: string; type: string; url?: string; size?: number }[]
}

export interface Session {
  id: string
  question: string // e.g. "How does machine learning work?"
  createdAt: string
  blocks: Block[] // forms a tree via parentId + depth + threadId
  activeBlockId: string // which block the user is currently focused on
  /** Conversation before first block (shown above block after confirmation) */
  preBlockConversation?: PreBlockMessage[]
  /** Cached component analyses stored in session dataset (non-block records) */
  analysisRecords?: {
    analysisId: string
    sourceBlockId: string
    componentType: string
    action: string
    content: string
    updatedAt?: string
  }[]
  /** Item-level mutation log for component edits/analysis writes */
  itemChangeRecords?: {
    changeId: string
    eventType: string
    action: string
    sourceBlockId?: string
    targetBlockId?: string
    componentType?: string
    updateMode?: string
    instruction?: string
    sessionId?: string
    jobId?: string
    metadata?: Record<string, unknown>
    updatedAt?: string
  }[]
}
