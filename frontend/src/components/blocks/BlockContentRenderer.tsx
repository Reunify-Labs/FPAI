"use client"

import React, { useMemo } from "react"
import type { Block, ContentNode } from "@/types/block"
import { adaptBlockToContentNodes } from "@/lib/blockContentAdapter"
import { extractMediaFromText } from "@/lib/mediaFromText"
import { Markdownish, InlineRich, type HighlightRange } from "@/components/ui/RichText"
import { MediaPlaceholder } from "./MediaPlaceholder"
import {
  LearningObjectivesBlock,
  ReferencesBlock,
  KeyTermsBlock,
  QuizBlock,
  TableOfContentsBlock,
  YouTubeEmbedBlock,
  TranslationBlock,
  InteractiveDiagramBlock,
  SocialPostEmbedBlock,
} from "@/components/block-types"
import { useThemeColors } from "@/context/ThemeContext"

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
  /** Callback when user clicks "Analyze table" — wire to backend for table explanation */
  onAnalyzeTable?: (blockId: string) => void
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
  onAnalyzeTable,
}: BlockContentRendererProps) {
  const nodes = useMemo(() => adaptBlockToContentNodes(block), [block])

  const placedChildIds = useMemo(() => {
    const ids = new Set<string>()
    for (const node of nodes) {
      if (node.type === "markdown") {
        const segments = splitContentByChildLinks(node.content, childBlocks)
        for (const s of segments) if (s.type === "child") ids.add(s.child.id)
      }
    }
    return ids
  }, [nodes, childBlocks])

  const unplacedChildren = useMemo(
    () => childBlocks.filter((c) => c.highlightContext && !placedChildIds.has(c.id)),
    [childBlocks, placedChildIds],
  )

  const blockHasMedia = (block.media?.length ?? 0) > 0
  const handleAnalyzeTable = onAnalyzeTable ? () => onAnalyzeTable(block.id) : undefined
  const COLORS = useThemeColors()
  return (
    <div style={style}>
      {nodes.map((node, i) => (
        <ContentNodeView
          key={i}
          node={node}
          variant={variant}
          childBlocks={childBlocks}
          onNavigateToChild={onNavigateToChild}
          blockHasMedia={blockHasMedia}
          onAnalyzeTable={handleAnalyzeTable}
        />
      ))}
      {unplacedChildren.length > 0 && onNavigateToChild && (
        <div style={{ marginTop: "12px", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
          {unplacedChildren.map((child) => (
            <ChildLinkSpan
              key={child.id}
              id={`highlight-${child.id}`}
              text={child.highlightContext!}
              onClick={() => onNavigateToChild(child.id)}
              COLORS={COLORS}
              variant={variant}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ContentNodeView({
  node,
  variant,
  childBlocks,
  onNavigateToChild,
  blockHasMedia,
  onAnalyzeTable,
}: {
  node: ContentNode
  variant: Variant
  childBlocks: Block[]
  onNavigateToChild?: (blockId: string) => void
  blockHasMedia?: boolean
  onAnalyzeTable?: () => void
}) {
  const COLORS = useThemeColors()
  const segments = useMemo(
    () => (node.type === "markdown" ? splitContentByChildLinks(node.content, childBlocks) : []),
    [node.type, "content" in node ? node.content : "", childBlocks],
  )

  if (node.type === "markdown") {
    const hasChildLinks = segments.some((s) => s.type === "child")
    const { text: cleanText, media: extractedMedia } = extractMediaFromText(node.content, { maxItems: 12 })
    /* Only render extracted media when block has no media — adapter shows block.media, avoid double */
    const showExtractedMedia = !blockHasMedia && extractedMedia.length > 0

    if (!hasChildLinks || !onNavigateToChild) {
      return (
        <div style={{ marginBottom: "16px" }}>
          <Markdownish content={cleanText} variant={variant} onAnalyzeTable={onAnalyzeTable} />
          {showExtractedMedia && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
              {extractedMedia.map((item) => (
                <MediaPlaceholder key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      )
    }

    /* Full Markdownish with highlight ranges so AI styling is unchanged; only add inline highlight. */
    const segmentsFromClean = splitContentByChildLinks(cleanText, childBlocks)
    const highlightRanges: HighlightRange[] = segmentsFromClean
      .filter((s): s is Extract<ContentSegment, { type: "child" }> => s.type === "child")
      .map((s) => ({ start: s.start, end: s.end, blockId: s.child.id }))
    return (
      <div style={{ marginBottom: "16px" }}>
        <Markdownish
          content={cleanText}
          variant={variant}
          onAnalyzeTable={onAnalyzeTable}
          highlightRanges={highlightRanges}
          onNavigateToChild={onNavigateToChild}
        />
        {showExtractedMedia && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
            {extractedMedia.map((item) => (
              <MediaPlaceholder key={item.id} item={item} />
            ))}
          </div>
        )}
      </div>
    )
  }

  /* Structured block types */
  if (node.type === "media") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <MediaPlaceholder item={node.item} />
      </div>
    )
  }
  if (node.type === "learningObjectives") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <LearningObjectivesBlock objectives={node.objectives} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "references") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <ReferencesBlock items={node.items} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "keyTerms") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <KeyTermsBlock terms={node.terms} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "quiz") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <QuizBlock questions={node.questions} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "tableOfContents") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <TableOfContentsBlock items={node.items} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "youtubeEmbed") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <YouTubeEmbedBlock url={node.url} title={node.title} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "translation") {
    return (
      <div style={{ marginBottom: "16px" }}>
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
  if (node.type === "interactiveDiagram") {
    return (
      <div style={{ marginBottom: "16px" }}>
        <InteractiveDiagramBlock url={node.url} title={node.title} variant={variant} COLORS={COLORS} />
      </div>
    )
  }
  if (node.type === "socialPostEmbed") {
    return (
      <div style={{ marginBottom: "16px" }}>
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

function MarkdownContentWithMedia({
  content,
  variant,
  blockHasMedia,
  onAnalyzeTable,
}: {
  content: string
  variant: Variant
  blockHasMedia?: boolean
  onAnalyzeTable?: () => void
}) {
  const { text: cleanText, media } = extractMediaFromText(content, { maxItems: 12 })
  const showExtractedMedia = !blockHasMedia && media.length > 0
  return (
    <>
      <Markdownish content={cleanText} variant={variant} onAnalyzeTable={onAnalyzeTable} />
      {showExtractedMedia && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
          {media.map((item) => (
            <MediaPlaceholder key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  )
}

/** Inline highlight only — same font/flow as surrounding text, no box or layout change. */
export function ChildLinkSpan({
  text,
  onClick,
  COLORS,
  id,
  variant = "view",
}: {
  text: string
  onClick: () => void
  COLORS: { accent: string; accentDim: string }
  id?: string
  variant?: "textbook" | "view" | "card"
}) {
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      style={{
        fontFamily: "inherit",
        fontSize: "inherit",
        fontWeight: "inherit",
        color: "inherit",
        background: "rgba(196,117,0,0.18)",
        border: "none",
        borderRadius: "1px",
        padding: "0 1px",
        cursor: "pointer",
        display: "inline",
        margin: 0,
        lineHeight: "inherit",
        textDecoration: "none",
        textAlign: "left",
        appearance: "none",
        WebkitAppearance: "none",
        minHeight: "unset",
        verticalAlign: "baseline",
        boxSizing: "border-box",
      }}
      title="Jump to sub-block"
    >
      <InlineRich text={text} variant={variant} />
    </button>
  )
}

/** Renders markdown content with child-block highlights as clickable spans. Use in TextbookRenderer sections. */
export function MarkdownWithChildLinks({
  content,
  childBlocks,
  onNavigateToChild,
  variant = "textbook",
}: {
  content: string
  childBlocks: Block[]
  onNavigateToChild?: (blockId: string) => void
  variant?: "textbook" | "view" | "card"
}) {
  const COLORS = useThemeColors()
  const segments = useMemo(
    () => splitContentByChildLinks(content, childBlocks),
    [content, childBlocks],
  )
  const hasChildLinks = segments.some((s) => s.type === "child")
  if (!hasChildLinks || !onNavigateToChild) {
    return <Markdownish content={content} variant={variant} />
  }
  return (
    <div style={{ textAlign: "left" }}>
      {segments.map((seg, i) =>
        seg.type === "text" ? (
          seg.content ? (
            <Markdownish key={i} content={seg.content} variant={variant} />
          ) : null
        ) : (
          <ChildLinkSpan
            key={i}
            id={`highlight-${seg.child.id}`}
            text={"displayText" in seg && seg.displayText ? seg.displayText : seg.child.highlightContext!}
            onClick={() => onNavigateToChild(seg.child.id)}
            COLORS={COLORS}
            variant={variant}
          />
        ),
      )}
    </div>
  )
}
