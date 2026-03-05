import type { GraphType } from "@/lib/graphFromTable"
import type {
  BlockActionContext,
  BlockActionDescriptor,
  BlockComponentType,
  GraphComponentSnapshot,
  ImageComponentSnapshot,
  TableComponentSnapshot,
} from "@/types/block-actions"

type ActionResolver<TSnapshot = Record<string, unknown>> = (
  ctx: BlockActionContext,
  snapshot?: TSnapshot,
) => BlockActionDescriptor[]

export const getTableActions: ActionResolver<TableComponentSnapshot> = (_ctx, snapshot) => {
  const snippet = snapshot?.markdownSnippet || ""
  return [
    {
      id: "table-analyze",
      label: "Analyze table",
      request: {
        actionType: "analyze",
        componentType: "table",
        instruction: "Analyze and explain this table in detail.",
        selection: snippet
          ? {
              mode: "text_match",
              selectedText: snippet,
              occurrence: 0,
            }
          : undefined,
        existingData: snapshot,
      },
    },
    ...(["pie", "bar", "line"] as GraphType[]).map((targetType) => ({
      id: `table-convert-${targetType}`,
      label: `Convert to ${targetType}`,
      request: {
        actionType: "convert" as const,
        componentType: "table" as const,
        instruction: `Convert this table into a ${targetType} chart. The final chart type must be ${targetType}; do not keep the current chart type or substitute a different one. Keep data accurate and add a short interpretation.`,
        operation: "replace" as const,
        targetGraphType: targetType,
        selection: snippet
          ? {
              mode: "text_match" as const,
              selectedText: snippet,
              occurrence: 0,
            }
          : undefined,
        existingData: snapshot,
      },
    })),
  ]
}

export const getGraphActions: ActionResolver<GraphComponentSnapshot> = (_ctx, snapshot) => [
  {
    id: "graph-analyze",
    label: "Analyze graph",
    request: {
      actionType: "analyze",
      componentType: "graph",
      instruction: "Analyze this graph and explain the key insights clearly.",
      selection: snapshot?.markdownSnippet
        ? {
            mode: "text_match",
            selectedText: snapshot.markdownSnippet,
            occurrence: 0,
          }
        : undefined,
      existingData: snapshot,
    },
  },
  ...(["bar", "line", "pie"] as GraphType[]).map((targetType) => ({
    id: `graph-convert-${targetType}`,
    label: `Convert to ${targetType}`,
    request: {
      actionType: "convert" as const,
      componentType: "graph" as const,
      instruction: `Convert this graph into a ${targetType} chart while preserving the underlying data. The final chart type must be ${targetType}; do not keep the current chart type or return a different graph type.`,
      operation: "replace" as const,
      targetGraphType: targetType,
      selection: snapshot?.markdownSnippet
        ? {
            mode: "text_match" as const,
            selectedText: snapshot.markdownSnippet,
            occurrence: 0,
          }
        : undefined,
      existingData: snapshot,
    },
  })),
]

export const getImageActions: ActionResolver<ImageComponentSnapshot> = (_ctx, snapshot) => [
  {
    id: "image-analyze",
    label: "Analyze image",
    request: {
      actionType: "analyze",
      componentType: "image",
      instruction: "Analyze this image and explain what it shows and why it matters in this section.",
      existingData: snapshot,
    },
  },
]

const noActions: ActionResolver = () => []

export const getParagraphActions: ActionResolver = noActions
export const getHeadingActions: ActionResolver = noActions
export const getBulletListActions: ActionResolver = noActions
export const getCodeActions: ActionResolver = noActions
export const getMathActions: ActionResolver = noActions
export const getQuoteActions: ActionResolver = noActions
export const getDefinitionActions: ActionResolver = noActions
export const getDividerActions: ActionResolver = noActions
export const getVideoActions: ActionResolver = noActions
export const getYoutubeEmbedActions: ActionResolver = noActions
export const getReferencesActions: ActionResolver = noActions
export const getLearningObjectivesActions: ActionResolver = noActions
export const getKeyTermsActions: ActionResolver = noActions
export const getQuizActions: ActionResolver = noActions
export const getTableOfContentsActions: ActionResolver = noActions
export const getTranslationActions: ActionResolver = noActions
export const getDiagramActions: ActionResolver = noActions
export const getSocialPostEmbedActions: ActionResolver = noActions
export const getDateActions: ActionResolver = noActions
export const getFlashcardsActions: ActionResolver = noActions
export const getConclusionActions: ActionResolver = noActions
export const getLinkEmbedActions: ActionResolver = noActions
export const getSimulationActions: ActionResolver = noActions
export const getUnknownActions: ActionResolver = noActions

export function resolveBlockActions(
  componentType: BlockComponentType,
  ctx: BlockActionContext,
  snapshot?: Record<string, unknown>,
): BlockActionDescriptor[] {
  switch (componentType) {
    case "table":
      return getTableActions(ctx, snapshot as TableComponentSnapshot | undefined)
    case "graph":
      return getGraphActions(ctx, snapshot as GraphComponentSnapshot | undefined)
    case "image":
      return getImageActions(ctx, snapshot as ImageComponentSnapshot | undefined)
    case "paragraph":
      return getParagraphActions(ctx, snapshot)
    case "heading":
      return getHeadingActions(ctx, snapshot)
    case "bulletList":
      return getBulletListActions(ctx, snapshot)
    case "code":
      return getCodeActions(ctx, snapshot)
    case "math":
      return getMathActions(ctx, snapshot)
    case "quote":
      return getQuoteActions(ctx, snapshot)
    case "definition":
      return getDefinitionActions(ctx, snapshot)
    case "divider":
      return getDividerActions(ctx, snapshot)
    case "video":
      return getVideoActions(ctx, snapshot)
    case "youtubeEmbed":
      return getYoutubeEmbedActions(ctx, snapshot)
    case "references":
      return getReferencesActions(ctx, snapshot)
    case "learningObjectives":
      return getLearningObjectivesActions(ctx, snapshot)
    case "keyTerms":
      return getKeyTermsActions(ctx, snapshot)
    case "quiz":
      return getQuizActions(ctx, snapshot)
    case "tableOfContents":
      return getTableOfContentsActions(ctx, snapshot)
    case "translation":
      return getTranslationActions(ctx, snapshot)
    case "diagram":
      return getDiagramActions(ctx, snapshot)
    case "socialPostEmbed":
      return getSocialPostEmbedActions(ctx, snapshot)
    case "date":
      return getDateActions(ctx, snapshot)
    case "flashcards":
      return getFlashcardsActions(ctx, snapshot)
    case "conclusion":
      return getConclusionActions(ctx, snapshot)
    case "linkEmbed":
      return getLinkEmbedActions(ctx, snapshot)
    case "simulation":
      return getSimulationActions(ctx, snapshot)
    default:
      return getUnknownActions(ctx, snapshot)
  }
}
