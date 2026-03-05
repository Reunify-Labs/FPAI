import type { GraphType, ParsedGraph } from "@/lib/graphFromTable"

export type BlockActionType = "analyze" | "convert"

export type BlockComponentType =
  | "table"
  | "graph"
  | "image"
  | "paragraph"
  | "heading"
  | "bulletList"
  | "code"
  | "math"
  | "quote"
  | "definition"
  | "divider"
  | "video"
  | "youtubeEmbed"
  | "references"
  | "learningObjectives"
  | "keyTerms"
  | "quiz"
  | "tableOfContents"
  | "translation"
  | "diagram"
  | "socialPostEmbed"
  | "date"
  | "flashcards"
  | "conclusion"
  | "linkEmbed"
  | "simulation"
  | "unknown"

export interface BlockActionSelection {
  mode: "text_match" | "text_range" | "path"
  selectedText?: string
  start?: number
  end?: number
  occurrence?: number
  path?: string
}

export interface TableComponentSnapshot {
  headers: string[]
  body: string[][]
  markdownSnippet?: string
  selection?: BlockActionSelection
}

export interface GraphComponentSnapshot {
  chart: ParsedGraph
  markdownSnippet?: string
  selection?: BlockActionSelection
}

export interface ImageComponentSnapshot {
  src: string
  alt?: string
  caption?: string
}

export type BlockComponentSnapshot =
  | TableComponentSnapshot
  | GraphComponentSnapshot
  | ImageComponentSnapshot
  | Record<string, unknown>

export interface BlockActionRequest {
  actionType: BlockActionType
  componentType: BlockComponentType
  sourceBlockId: string
  instruction: string
  targetPath?: string
  targetGraphType?: GraphType
  operation?: "update" | "replace" | "extend"
  selection?: BlockActionSelection
  existingData?: BlockComponentSnapshot
}

export interface BlockActionDescriptor {
  id: string
  label: string
  request: Omit<BlockActionRequest, "sourceBlockId">
}

export interface BlockActionContext {
  sourceBlockId: string
}
