"use client"

import React, { useMemo } from "react"
import type { Block, ContentNode, MediaItem } from "@/types/block"
import { adaptBlockToContentNodes } from "@/lib/blockContentAdapter"
import { extractMediaFromText } from "@/lib/mediaFromText"
import { Markdownish, type HighlightRange } from "@/components/ui/RichText"
import { MediaPlaceholder } from "./MediaPlaceholder"
import type { BlockActionRequest } from "@/types/block-actions"
import { resolveBlockActions } from "@/lib/blockActionRegistry"
import {
  ReferencesBlock,
  KeyTermsBlock,
  QuizBlock,
  TableOfContentsBlock,
  YouTubeEmbedBlock,
  TranslationBlock,
  DiagramBlock,
  SocialPostEmbedBlock,
  DateBlock,
  FlashcardBlock,
  LinkEmbedBlock,
  SimulationBlock,
} from "@/components/block-types"
import { useThemeColors, useExp1 } from "@/context/ThemeContext"

type Variant = "view" | "card"

type ContentSegment =
  | { type: "text"; content: string }
  | { type: "child"; child: Block; displayText?: string; start: number; end: number }

/** Strip markdown for matching — user selects from rendered plain text */
function stripMarkdownForMatch(content: string): { plain: string; plainToContent: number[] } {
  const plainToContent: number[] = []
  let plain = ""
  let i = 0
  while (i < content.length) {
    const m1 = content.slice(i).match(/^\*\*([^*]+)\*\*/)
    const m2 = content.slice(i).match(/^\*([^*]+)\*/)
    const m3 = content.slice(i).match(/^_([^_]+)_/)
    if (m1) {
      for (let j = 0; j < m1[1].length; j++) plainToContent.push(i + 2 + j)
      plain += m1[1]
      i += m1[0].length
    } else if (m2) {
      for (let j = 0; j < m2[1].length; j++) plainToContent.push(i + 1 + j)
      plain += m2[1]
      i += m2[0].length
    } else if (m3) {
      for (let j = 0; j < m3[1].length; j++) plainToContent.push(i + 1 + j)
      plain += m3[1]
      i += m3[0].length
    } else {
      plain += content[i]
      plainToContent.push(i)
      i++
    }
  }
  return { plain, plainToContent }
}

function findHighlightInContent(content: string, ctx: string): { start: number; end: number } | null {
  const exact = content.indexOf(ctx)
  if (exact >= 0) return { start: exact, end: exact + ctx.length }
  const lower = content.toLowerCase()
  const ctxLower = ctx.toLowerCase()
  const idx = lower.indexOf(ctxLower)
  if (idx >= 0) return { start: idx, end: idx + ctx.length }
  const { plain, plainToContent } = stripMarkdownForMatch(content)
  const plainLower = plain.toLowerCase()
  let plainIdx = plainLower.indexOf(ctxLower)
  if (plainIdx < 0) {
    /* Try flexible whitespace: "about X" matches "about  \n  X" */
    const escaped = ctx.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")
    const re = new RegExp(escaped, "i")
    const m = plain.match(re)
    if (m && m.index != null) {
      plainIdx = m.index
      const matchEnd = plainIdx + m[0].length
      const start = plainToContent[plainIdx] ?? 0
      const endIdx = Math.min(matchEnd - 1, plainToContent.length - 1)
      const end = endIdx >= 0 ? (plainToContent[endIdx] ?? 0) + 1 : content.length
      return { start, end }
    }
  }
  if (plainIdx < 0) return null
  const start = plainToContent[plainIdx] ?? 0
  const endIdx = Math.min(plainIdx + ctx.length - 1, plainToContent.length - 1)
  const end = endIdx >= 0 ? (plainToContent[endIdx] ?? 0) + 1 : content.length
  return { start, end }
}

/** Find non-overlapping child highlight spans in content, sorted by position. Longer matches win. */
function splitContentByChildLinks(content: string, children: Block[]): ContentSegment[] {
  const withCtx = children.filter((c) => c.highlightContext)
  if (withCtx.length === 0) return [{ type: "text", content }]

  const matches: { start: number; end: number; child: Block }[] = []
  for (const child of withCtx) {
    const ctx = child.highlightContext!
    let pos = 0
    while (pos < content.length) {
      const found = findHighlightInContent(content.slice(pos), ctx)
      if (!found) break
      const start = pos + found.start
      const end = pos + found.end
      matches.push({ start, end, child })
      pos = end
    }
  }
  if (matches.length === 0) return [{ type: "text", content }]

  matches.sort((a, b) => a.start - b.start)
  const nonOverlap: typeof matches = []
  for (const m of matches) {
    if (nonOverlap.some((n) => m.start < n.end && m.end > n.start)) continue
    nonOverlap.push(m)
  }

  const segments: ContentSegment[] = []
  let pos = 0
  for (const m of nonOverlap) {
    if (m.start > pos) segments.push({ type: "text", content: content.slice(pos, m.start) })
    segments.push({
      type: "child",
      child: m.child,
      displayText: content.slice(m.start, m.end),
      start: m.start,
      end: m.end,
    })
    pos = m.end
  }
  if (pos < content.length) segments.push({ type: "text", content: content.slice(pos) })
  return segments
}

interface BlockContentRendererProps {
  block: Block
  variant?: Variant
  /** Extra margin between media and text */
  style?: React.CSSProperties
  /** Children of this block (for inline child links) */
  childBlocks?: Block[]
  /** Callback when user clicks a child link */
  onNavigateToChild?: (blockId: string) => void
  onBlockAction?: (request: BlockActionRequest) => void
  /** When set, show temporary highlight for this child only (e.g. when returning from child via Parent button) */
  temporaryHighlightChildId?: string
  /** When true, highlight is fading out before removal */
  temporaryHighlightFading?: boolean
  /** When true, permanently highlight all child-linked text spans with clickable navigation */
  showChildHighlights?: boolean
  /** When true, show raw content (table/latex syntax) during stream; render when complete (ChatGPT-style). */
  isStreaming?: boolean
}

/**
 * Renders block content as interleaved text + media (inline).
 * When children have highlightContext, the matching text is rendered as a clickable, highlighted span.
 */
export function BlockContentRenderer({
  block,
  variant = "view",
  style,
  childBlocks = [],
  onNavigateToChild,
  onBlockAction,
  temporaryHighlightChildId,
  temporaryHighlightFading = false,
  showChildHighlights = false,
  isStreaming = false,
}: BlockContentRendererProps) {
  const COLORS = useThemeColors()
  const exp1 = useExp1()
  const nodes = useMemo(() => adaptBlockToContentNodes(block), [block])
  const handleAnalyzeMediaImage = useMemo(() => {
    if (!onBlockAction) return undefined
    return (item: MediaItem) => {
      const action = resolveBlockActions("image", { sourceBlockId: block.id }, {
        src: item.source,
        caption: item.label,
      }).find((descriptor) => descriptor.request.actionType === "analyze")
      if (!action) return
      onBlockAction({ ...action.request, sourceBlockId: block.id })
    }
  }, [onBlockAction, block.id])

  const blockHasMedia = (block.media?.length ?? 0) > 0
  // Group consecutive media nodes for side-by-side rendering (max 2).
  type GroupEntry = { type: "single"; index: number } | { type: "mediaPair"; indices: [number, number] }
  const grouped = useMemo(() => {
    const result: GroupEntry[] = []
    let i = 0
    while (i < nodes.length) {
      if (
        nodes[i].type === "media" &&
        i + 1 < nodes.length &&
        nodes[i + 1].type === "media"
      ) {
        result.push({ type: "mediaPair", indices: [i, i + 1] })
        i += 2
      } else {
        result.push({ type: "single", index: i })
        i++
      }
    }
    return result
  }, [nodes])

  if (isStreaming && block.content != null) {
    return (
      <div
        style={{
          ...style,
          color: style?.color ?? COLORS.textPrimary,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          overflowWrap: "break-word",
          lineHeight: 1.65,
          ...(exp1.active ? { transition: `all 0.3s ${exp1.ease}` } : undefined),
        }}
      >
        {block.content}
      </div>
    )
  }

  return (
    <div style={{ ...style, ...(exp1.active ? { transition: `all 0.3s ${exp1.ease}` } : undefined) }}>
      {grouped.map((entry, gi) => {
        if (entry.type === "mediaPair") {
          const [a, b] = entry.indices
          return (
            <div key={gi} style={{ display: "flex", flexDirection: "row", gap: "16px", marginBottom: "16px", flexWrap: "wrap", ...(exp1.active ? { borderRadius: exp1.radius, overflow: "hidden" } : undefined) }}>
              <div style={{ flex: "1 1 0%", minWidth: 0, ...(exp1.active ? { borderRadius: exp1.radius, overflow: "hidden" } : undefined) }}>
                <MediaPlaceholder item={(nodes[a] as { type: "media"; item: MediaItem }).item} onAnalyze={handleAnalyzeMediaImage} />
              </div>
              <div style={{ flex: "1 1 0%", minWidth: 0, ...(exp1.active ? { borderRadius: exp1.radius, overflow: "hidden" } : undefined) }}>
                <MediaPlaceholder item={(nodes[b] as { type: "media"; item: MediaItem }).item} onAnalyze={handleAnalyzeMediaImage} />
              </div>
            </div>
          )
        }
        return (
          <ContentNodeView
            key={gi}
            node={nodes[entry.index]}
            variant={variant}
            childBlocks={childBlocks}
            onNavigateToChild={onNavigateToChild}
            blockHasMedia={blockHasMedia}
            onBlockAction={onBlockAction}
            sourceBlockId={block.id}
            temporaryHighlightChildId={temporaryHighlightChildId}
            temporaryHighlightFading={temporaryHighlightFading}
            showChildHighlights={showChildHighlights}
          />
        )
      })}
    </div>
  )
}

function ContentNodeView({
  node,
  variant,
  childBlocks,
  onNavigateToChild,
  blockHasMedia,
  onBlockAction,
  sourceBlockId,
  temporaryHighlightChildId,
  temporaryHighlightFading = false,
  showChildHighlights = false,
}: {
  node: ContentNode
  variant: Variant
  childBlocks: Block[]
  onNavigateToChild?: (blockId: string) => void
  blockHasMedia?: boolean
  onBlockAction?: (request: BlockActionRequest) => void
  sourceBlockId: string
  temporaryHighlightChildId?: string
  temporaryHighlightFading?: boolean
  showChildHighlights?: boolean
}) {
  const COLORS = useThemeColors()
  const exp1 = useExp1()

  /* Exp1 shared styles for card-like node wrappers */
  const exp1NodeStyle: React.CSSProperties | undefined = exp1.active
    ? { transition: `all 0.3s ${exp1.ease}` }
    : undefined
  const exp1CardStyle: React.CSSProperties | undefined = exp1.active
    ? { background: exp1.surfaceBg, borderColor: "rgba(255,255,255,0.06)", transition: `all 0.3s ${exp1.ease}` }
    : undefined
  const exp1MediaStyle: React.CSSProperties | undefined = exp1.active
    ? { borderRadius: exp1.radius, overflow: "hidden" as const, transition: `all 0.3s ${exp1.ease}` }
    : undefined

  if (node.type === "markdown") {
    const { text: cleanText, media: extractedMedia } = extractMediaFromText(node.content, { maxItems: 12 })
    const showExtractedMedia = extractedMedia.length > 0

    /* Compute highlight ranges: permanent (showChildHighlights) or temporary (2s window) */
    const childrenForHighlight = showChildHighlights
      ? childBlocks.filter((c) => c.highlightContext)
      : temporaryHighlightChildId != null
        ? childBlocks.filter((c) => c.id === temporaryHighlightChildId)
        : []
    const segmentsFromClean =
      childrenForHighlight.length > 0
        ? splitContentByChildLinks(cleanText, childrenForHighlight)
        : []
    const highlightRanges: HighlightRange[] =
      segmentsFromClean.length > 0
        ? segmentsFromClean
            .filter((s): s is Extract<ContentSegment, { type: "child" }> => s.type === "child")
            .map((s) => ({ start: s.start, end: s.end, blockId: s.child.id }))
        : []
    const isFading = !showChildHighlights && temporaryHighlightFading

    return (
      <div style={{ marginBottom: "16px", ...exp1NodeStyle }}>
        <Markdownish
          content={cleanText}
          variant={variant}
          onBlockAction={onBlockAction}
          sourceBlockId={sourceBlockId}
          highlightRanges={highlightRanges.length > 0 ? highlightRanges : undefined}
          onNavigateToChild={showChildHighlights ? onNavigateToChild : undefined}
          highlightFading={isFading}
        />
        {showExtractedMedia && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px", ...exp1MediaStyle }}>
            {extractedMedia.map((item) => (
              <MediaPlaceholder
                key={item.id}
                item={item}
                onAnalyze={
                  onBlockAction && item.type === "image"
                    ? () => {
                        const action = resolveBlockActions("image", { sourceBlockId }, {
                          src: item.source,
                          caption: item.label,
                        }).find((descriptor) => descriptor.request.actionType === "analyze")
                        if (!action) return
                        onBlockAction({ ...action.request, sourceBlockId })
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  /* Structured block types */
  if (node.type === "media") {
    const mediaItem = node.item as MediaItem
    return (
      <div style={{ marginBottom: "16px", ...exp1MediaStyle }}>
        <MediaPlaceholder
          item={mediaItem}
          onAnalyze={
            onBlockAction && mediaItem.type === "image"
              ? () => {
                  const action = resolveBlockActions("image", { sourceBlockId }, {
                    src: mediaItem.source,
                    caption: mediaItem.label,
                  }).find((descriptor) => descriptor.request.actionType === "analyze")
                  if (!action) return
                  onBlockAction({ ...action.request, sourceBlockId })
                }
              : undefined
          }
        />
      </div>
    )
  }
  if (node.type === "references") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <ReferencesBlock items={node.items} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "keyTerms") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <KeyTermsBlock terms={node.terms} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "quiz") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <QuizBlock questions={node.questions} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "tableOfContents") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <TableOfContentsBlock items={node.items} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "youtubeEmbed") {
    return (
      <div style={{ marginBottom: "16px", ...exp1MediaStyle }}>
        <YouTubeEmbedBlock url={node.url} title={node.title} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "translation") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <TranslationBlock
          original={node.original}
          translated={node.translated}
          language={node.language}
          variant={variant}
          COLORS={COLORS}
        />
      </div>
    )
  }
  if (node.type === "diagram") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <DiagramBlock data={node.data} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "date") {
    return (
      <div style={{ marginBottom: "16px", ...exp1NodeStyle }}>
        <DateBlock date={node.date} format={node.format} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "flashcards") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <FlashcardBlock cards={node.cards} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "linkEmbed") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <LinkEmbedBlock data={node.data} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "simulation") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <SimulationBlock config={node.config} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "socialPostEmbed") {
    return (
      <div style={{ marginBottom: "16px", ...exp1CardStyle }}>
        <SocialPostEmbedBlock
          platform={node.platform}
          url={node.url}
          content={node.content}
          author={node.author}
          variant={variant}
          COLORS={COLORS}
        />
      </div>
    )
  }

  return null
}

/** Renders markdown content with child-block highlights as clickable spans. Use in TextbookRenderer sections.
 *  Uses Markdownish's built-in highlightRanges so block-level formatting (headings, lists, etc.) is preserved.
 *  Supports both permanent highlights (showChildHighlights toggle) and temporary highlights (Parent button scroll). */
export function MarkdownWithChildLinks({
  content,
  childBlocks,
  onNavigateToChild,
  onBlockAction,
  sourceBlockId,
  variant = "textbook",
  temporaryHighlightChildId,
  temporaryHighlightFading = false,
}: {
  content: string
  childBlocks: Block[]
  onNavigateToChild?: (blockId: string) => void
  onBlockAction?: (request: BlockActionRequest) => void
  sourceBlockId?: string
  variant?: "textbook" | "view" | "card"
  /** When set, show temporary highlight for this child only (e.g. when returning from child via Parent button) */
  temporaryHighlightChildId?: string
  /** When true, highlight is fading out before removal */
  temporaryHighlightFading?: boolean
}) {
  const isTemporary = temporaryHighlightChildId != null
  const effectiveChildren = useMemo(() => {
    if (isTemporary) return childBlocks.filter((c) => c.id === temporaryHighlightChildId)
    return childBlocks
  }, [childBlocks, isTemporary, temporaryHighlightChildId])

  const highlightRanges: HighlightRange[] = useMemo(() => {
    const filtered = effectiveChildren.filter((c) => c.highlightContext)
    if (filtered.length === 0) return []
    const segments = splitContentByChildLinks(content, filtered)
    return segments
      .filter((s): s is Extract<ContentSegment, { type: "child" }> => s.type === "child")
      .map((s) => ({ start: s.start, end: s.end, blockId: s.child.id }))
  }, [content, effectiveChildren])

  if (highlightRanges.length === 0) {
    return <Markdownish content={content} variant={variant} onBlockAction={onBlockAction} sourceBlockId={sourceBlockId} />
  }
  return (
    <Markdownish
      content={content}
      variant={variant}
      onBlockAction={onBlockAction}
      sourceBlockId={sourceBlockId}
      highlightRanges={highlightRanges}
      onNavigateToChild={isTemporary ? undefined : onNavigateToChild}
      highlightFading={isTemporary ? temporaryHighlightFading : false}
    />
  )
}
