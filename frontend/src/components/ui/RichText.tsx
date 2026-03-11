"use client"

import React, { useMemo } from "react"
import { FONTS } from "@/lib/constants"
import { useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { sanitizeExternalUrl } from "@/lib/urlSanitizer"
import {
  MathBlock,
  CodeBlock,
  ParagraphBlock,
  TableBlock,
  GraphBlock,
  HeadingBlock,
  BulletListBlock,
  QuoteBlock,
  DefinitionBlock,
  DividerBlock,
  ImageBlock,
  VideoBlock,
  LearningObjectivesBlock,
  ReferencesBlock,
  KeyTermsBlock,
  QuizBlock,
  TableOfContentsBlock,
  YouTubeEmbedBlock,
  getVariantStyles,
} from "@/components/block-types"
import { parseGraphFromTable, type GraphType, type ParsedGraph } from "@/lib/graphFromTable"
import type { QuizQuestion } from "@/types/block"
import type { BlockVariant, VariantStyle } from "@/types/block-types"
import { resolveBlockActions } from "@/lib/blockActionRegistry"
import type { BlockActionRequest } from "@/types/block-actions"
import { usePendingGraphConversion } from "@/components/blocks/BlockActionPendingContext"

type Variant = BlockVariant
const GRAPH_TAG_RE = /^<<\s*(bar|horizontal_bar|pie|donut|line|scatter|area|histogram|box_plot|bubble|stacked_bar|stacked_area|treemap|sunburst|radar|word_cloud|density_plot|violin_plot|error_bars|bullet_graph|candlestick|ohlc|population_pyramid)\s*>>$/i

function parseGraphTag(line: string): GraphType | null {
  const match = line.trim().match(GRAPH_TAG_RE)
  if (!match?.[1]) return null
  return match[1].toLowerCase() as GraphType
}

function parseMermaidList(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, "").replace(/\]$/, "")
  if (!inner) return []
  const tokens: string[] = []
  const re = /"([^"]+)"|'([^']+)'|([^,\]]+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(inner)) !== null) {
    const value = (match[1] ?? match[2] ?? match[3] ?? "").trim()
    if (value) tokens.push(value)
  }
  return tokens
}

function parseMermaidNumbers(raw: string): number[] {
  const inner = raw.trim().replace(/^\[/, "").replace(/\]$/, "")
  if (!inner) return []
  return inner
    .split(",")
    .map((part) => parseLooseNumericValue(part))
    .filter((value) => Number.isFinite(value))
}

function parseLooseNumericValue(raw: string): number {
  const value = raw.trim()
  if (!value) return Number.NaN
  let normalized = value.replace(/,/g, "").replace(/[$%]/g, "").replace(/\s+/g, "")
  if (/^\(.*\)$/.test(normalized)) {
    normalized = `-${normalized.slice(1, -1)}`
  }
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function parseMermaidXyChart(code: string): ParsedGraph | null {
  if (!/\bxychart-beta\b/i.test(code)) return null

  const xAxisMatch = code.match(/^\s*x-axis\s+(.+)$/im)
  const yAxisMatch = code.match(/^\s*y-axis\s+"([^"]+)"/im)
  const barMatch = code.match(/^\s*bar(?:\s+"([^"]+)")?\s+\[([^\]]+)\]/im)
  const lineMatch = code.match(/^\s*line(?:\s+"([^"]+)")?\s+\[([^\]]+)\]/im)

  const values = barMatch
    ? parseMermaidNumbers(barMatch[2])
    : lineMatch
      ? parseMermaidNumbers(lineMatch[2])
      : []
  if (values.length === 0) return null

  const parsedLabels = xAxisMatch ? parseMermaidList(xAxisMatch[1]) : []
  const labels = Array.from({ length: values.length }, (_, idx) => parsedLabels[idx] || `Item ${idx + 1}`)
  const count = Math.min(labels.length, values.length)
  if (count === 0) return null

  return {
    type: barMatch ? "bar" : "line",
    labels: labels.slice(0, count),
    series: [{
      name: barMatch?.[1]?.trim() || lineMatch?.[1]?.trim() || yAxisMatch?.[1]?.trim() || "Value",
      values: values.slice(0, count),
    }],
  }
}

function parseMermaidPieChart(code: string): ParsedGraph | null {
  if (!/^\s*pie(?:\s+showData)?\s*$/im.test(code)) return null

  const labels: string[] = []
  const values: number[] = []
  const dataLineRe = /^\s*(?:"([^"]+)"|'([^']+)'|([^:]+?))\s*:\s*(.+?)\s*$/

  for (const line of code.split("\n")) {
    const match = line.match(dataLineRe)
    if (!match) continue
    const label = (match[1] ?? match[2] ?? match[3] ?? "").trim()
    const value = parseLooseNumericValue(match[4])
    if (!label || !Number.isFinite(value) || value < 0) continue
    labels.push(label)
    values.push(value)
  }

  if (labels.length === 0 || values.every((value) => value === 0)) return null
  return {
    type: "pie",
    labels,
    series: [{ name: "Value", values }],
  }
}

function parseMermaidGraph(code: string): ParsedGraph | null {
  return parseMermaidXyChart(code) ?? parseMermaidPieChart(code)
}

function parseSimpleKeyValueChart(code: string): ParsedGraph | null {
  const rawLines = code.split("\n").map((line) => line.trim()).filter(Boolean)
  if (rawLines.length < 2) return null

  const first = rawLines[0].toLowerCase()
  if (!["bar", "line", "pie", "donut"].includes(first)) return null
  const type = first as "bar" | "line" | "pie" | "donut"

  const dataLineRe = /^\s*(?:"([^"]+)"|'([^']+)'|([^:]+?))\s*:\s*(.+?)\s*$/
  const labels: string[] = []
  const values: number[] = []

  for (const line of rawLines.slice(1)) {
    if (/^title\b/i.test(line)) continue
    const match = line.match(dataLineRe)
    if (!match) continue
    const label = (match[1] ?? match[2] ?? match[3] ?? "").trim()
    const value = parseLooseNumericValue(match[4])
    if (!label || !Number.isFinite(value)) continue
    if ((type === "pie" || type === "donut") && value < 0) continue
    labels.push(label)
    values.push(value)
  }

  if (labels.length === 0) return null
  if ((type === "pie" || type === "donut") && values.every((value) => value === 0)) return null

  return {
    type,
    labels,
    series: [{ name: "Value", values }],
  }
}

const OPENAI_CITATION_OPEN = "\uE200cite\uE202"
const OPENAI_CITATION_CLOSE = "\uE201"
const OPENAI_CITATION_OPEN_ALT = "\u{F0000}cite\u{F0002}"
const OPENAI_CITATION_CLOSE_ALT = "\u{F0001}"

function parseOpenAICitationToken(text: string, from: number): { length: number; ids: number[] } | null {
  let payloadStart = -1
  let end = -1
  let closeTokenLength = 0
  if (text.startsWith(OPENAI_CITATION_OPEN, from)) {
    payloadStart = from + OPENAI_CITATION_OPEN.length
    end = text.indexOf(OPENAI_CITATION_CLOSE, payloadStart)
    closeTokenLength = OPENAI_CITATION_CLOSE.length
  } else if (text.startsWith(OPENAI_CITATION_OPEN_ALT, from)) {
    payloadStart = from + OPENAI_CITATION_OPEN_ALT.length
    end = text.indexOf(OPENAI_CITATION_CLOSE_ALT, payloadStart)
    closeTokenLength = OPENAI_CITATION_CLOSE_ALT.length
  } else {
    return null
  }
  if (end === -1) return null

  const payload = text.slice(payloadStart, end)
  const ids: number[] = []
  const seen = new Set<number>()
  const matches = payload.matchAll(/turn\d+search(\d+)/gi)
  for (const match of matches) {
    const raw = Number(match[1])
    if (!Number.isFinite(raw)) continue
    const oneBased = raw + 1
    if (seen.has(oneBased)) continue
    seen.add(oneBased)
    ids.push(oneBased)
  }

  return { length: end + closeTokenLength - from, ids }
}

function parseLooseMermaidChartBlock(lines: string[], startLine: number): { graph: ParsedGraph; endLine: number; snippet: string } | null {
  const start = lines[startLine]?.trim() ?? ""
  const isXyStart = /^xychart-beta\b/i.test(start)
  const isPieStart = /^pie(?:\s+showData)?$/i.test(start)
  const isSimpleStart = /^(bar|line|pie|donut)$/i.test(start)
  const maybeChartStart = isXyStart || isPieStart || isSimpleStart
  if (!maybeChartStart) return null
  const mode: "xy" | "pie" | "simple" = isXyStart ? "xy" : isPieStart ? "pie" : "simple"
  const simpleDataLineRe = /^(?:"[^"]+"|'[^']+'|[^:]+)\s*:\s*(?:[-+]?\s*[$%]?\s*\d[\d,]*(?:\.\d+)?\s*%?|\(\s*[$%]?\s*\d[\d,]*(?:\.\d+)?\s*%?\s*\))$/i

  const isChartLine = (t: string) => {
    if (!t) return true
    if (mode === "xy") return /^(title|x-axis|y-axis|line|bar)\b/i.test(t)
    if (mode === "simple") return /^title\b/i.test(t) || simpleDataLineRe.test(t)
    return /^title\b/i.test(t) || simpleDataLineRe.test(t)
  }

  const collected: string[] = [lines[startLine]]
  let endLine = startLine
  for (let i = startLine + 1; i < lines.length; i++) {
    const t = lines[i].trim()
    if (!t) {
      collected.push(lines[i])
      endLine = i
      continue
    }
    if (/^#{1,6}\s/.test(t)) break
    if (/^```/.test(t)) break
    if (/^[-*]\s+/.test(t)) break
    if (/^\d+[.)]\s+/.test(t)) break
    if (parseGraphTag(t)) break
    if (parseTableLine(lines[i])) break
    if (!isChartLine(t)) break
    collected.push(lines[i])
    endLine = i
  }

  const snippet = collected.join("\n")
  const graph = parseMermaidGraph(snippet) ?? parseSimpleKeyValueChart(snippet)
  if (!graph) return null
  return { graph, endLine, snippet }
}

function findNextIndex(haystack: string, from: number, needle: string): number {
  const idx = haystack.indexOf(needle, from)
  return idx >= 0 ? idx : Number.POSITIVE_INFINITY
}

/** Find next * or _ that starts italic (not **, ***, or __) */
function findNextItalic(text: string, from: number): number {
  let i = from
  while (i < text.length) {
    if (text[i] === "*") {
      if (text[i + 1] === "*" && text[i + 2] === "*") {
        i += 3
        continue
      }
      if (text[i + 1] === "*") {
        i += 2
        continue
      }
      return i
    }
    if (text[i] === "_") {
      if (text[i + 1] === "_") {
        i += 2
        continue
      }
      return i
    }
    i++
  }
  return Number.POSITIVE_INFINITY
}

function safeHostname(url: string): string | null {
  const safeUrl = sanitizeExternalUrl(url)
  if (!safeUrl) return null
  try {
    const parsed = new URL(safeUrl)
    return parsed.hostname.replace(/^www\./i, "").toLowerCase()
  } catch {
    return null
  }
}

function cleanCitationText(value: string): string {
  return value.trim().replace(/^[([{]\s*/, "").replace(/\s*[)\]}]$/, "")
}

function looksLikeCitationLabel(value: string): boolean {
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(value)
}

function isCitationLikeLink(label: string, url: string): boolean {
  const host = safeHostname(url)
  const clean = cleanCitationText(label)
  if (!host) return false
  if (!clean || clean.length > 64 || clean.includes(" ")) return false
  if (!looksLikeCitationLabel(clean)) return false
  return clean === host || clean.startsWith(`${host}/`) || host.startsWith(`${clean}.`)
}

function renderInlineLink({
  keyId,
  url,
  label,
  COLORS,
}: {
  keyId: string
  url: string
  label: string
  COLORS: ThemeColors
}) {
  const safeUrl = sanitizeExternalUrl(url)
  if (!safeUrl) {
    return (
      <span
        key={keyId}
        style={{
          color: COLORS.textSecondary,
          wordBreak: "break-word",
          overflowWrap: "anywhere",
        }}
      >
        {label}
      </span>
    )
  }

  /* Strip AWS signed URL params from labels that are raw URLs (avoid exposing credentials) */
  const displayLabel = (label === url || label === safeUrl) ? stripAwsSignedParams(label) : label

  const citationLike = isCitationLikeLink(displayLabel, safeUrl)
  const host = safeHostname(safeUrl)
  const chipLabel = cleanCitationText(displayLabel) || host || displayLabel

  if (citationLike) {
    return (
      <a
        key={keyId}
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={safeUrl}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          margin: "0 2px",
          padding: "2px 8px",
          borderRadius: "999px",
          border: `1px solid ${COLORS.borderLight}`,
          background: "rgba(196,117,0,0.14)",
          color: COLORS.accent,
          textDecoration: "none",
          whiteSpace: "nowrap",
          fontSize: "0.82em",
          lineHeight: 1.25,
          verticalAlign: "baseline",
          maxWidth: "100%",
        }}
      >
        <span style={{ width: "6px", height: "6px", borderRadius: "999px", background: COLORS.accent, flexShrink: 0 }} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{chipLabel}</span>
      </a>
    )
  }

  return (
    <a
      key={keyId}
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        color: COLORS.accent,
        textDecoration: "underline",
        wordBreak: "break-word",
        overflowWrap: "anywhere",
      }}
    >
      {displayLabel}
    </a>
  )
}

function renderInline(text: string, variant: Variant, COLORS: ThemeColors, VS: Record<Variant, VariantStyle>, allowBold = true): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const codeFontSize = VS[variant].code.fontSize

  const scrollToCitationTarget = (ids: number[]): boolean => {
    if (typeof document === "undefined") return false

    const candidates: string[] = []
    if (ids.length > 1) candidates.push("references")
    for (const id of ids) {
      if (Number.isFinite(id) && id > 0) {
        candidates.push(`ref-${id}`)
        if (id - 1 >= 0) candidates.push(`ref-${id - 1}`) // backward-compat for old ref-0 IDs
      }
    }
    candidates.push("references")

    const seen = new Set<string>()
    for (const c of candidates) {
      if (!c || seen.has(c)) continue
      seen.add(c)
      const el = document.getElementById(c)
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" })
        return true
      }
    }

    const byAria = document.querySelector('nav[aria-label="References"]') as HTMLElement | null
    if (byAria) {
      byAria.scrollIntoView({ behavior: "smooth", block: "start" })
      return true
    }
    return false
  }

  let cursor = 0
  let key = 0

  while (cursor < text.length) {
    const nextOpenAICitation = Math.min(
      findNextIndex(text, cursor, OPENAI_CITATION_OPEN),
      findNextIndex(text, cursor, OPENAI_CITATION_OPEN_ALT),
    )
    const nextCode = findNextIndex(text, cursor, "`")
    const nextBoldItalic = allowBold ? findNextIndex(text, cursor, "***") : Number.POSITIVE_INFINITY
    const nextBold = allowBold ? findNextIndex(text, cursor, "**") : Number.POSITIVE_INFINITY
    const nextStrike = findNextIndex(text, cursor, "~~")
    const nextItalic = findNextItalic(text, cursor)
    const nextTexParen = findNextIndex(text, cursor, "\\(")
    const nextDollar = findNextIndex(text, cursor, "$")
    const nextImgLink = findNextIndex(text, cursor, "![")
    const nextLink = findNextIndex(text, cursor, "[")

    const next = Math.min(
      nextCode,
      nextBoldItalic,
      nextBold,
      nextStrike,
      nextItalic,
      nextTexParen,
      nextDollar,
      nextImgLink,
      nextLink,
      nextOpenAICitation,
    )
    if (!Number.isFinite(next)) {
      const rest = text.slice(cursor)
      if (rest) nodes.push(<span key={`t-${key++}`}>{rest}</span>)
      break
    }

    if (next > cursor) {
      nodes.push(<span key={`t-${key++}`}>{text.slice(cursor, next)}</span>)
      cursor = next
    }

    // OpenAI web-search citation token: \uE200cite\uE202turn0searchX...\uE201
    if (cursor === nextOpenAICitation) {
      const token = parseOpenAICitationToken(text, cursor)
      if (token) {
        const citationText = token.ids.length ? `[${token.ids.join(",")}]` : "[source]"
        const canScroll = token.ids.length > 0

        if (canScroll) {
          nodes.push(
            <button
              key={`cite-openai-${key++}`}
              type="button"
              onClick={() => {
                const ok = scrollToCitationTarget(token.ids)
                if (!ok && typeof window !== "undefined") {
                  window.alert("No reference details are attached to this response.")
                }
              }}
              style={{
                font: "inherit",
                fontSize: "0.7em",
                color: COLORS.accent,
                marginLeft: "3px",
                padding: "1px 6px",
                border: `1px solid ${COLORS.borderLight}`,
                borderRadius: "999px",
                background: "rgba(196,117,0,0.14)",
                cursor: "pointer",
                verticalAlign: "super",
                textDecoration: "none",
                lineHeight: 1.2,
              }}
              title="Jump to references"
            >
              {citationText}
            </button>,
          )
        } else {
          nodes.push(
            <span
              key={`cite-openai-${key++}`}
              style={{
                fontSize: "0.7em",
                color: COLORS.accent,
                marginLeft: "3px",
                padding: "1px 6px",
                border: `1px solid ${COLORS.borderLight}`,
                borderRadius: "999px",
                background: "rgba(196,117,0,0.14)",
                verticalAlign: "super",
                lineHeight: 1.2,
              }}
            >
              {citationText}
            </span>,
          )
        }
        cursor += token.length
        continue
      }
      nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
      cursor += 1
      continue
    }

    // ![alt](url) — markdown image
    if (cursor === nextImgLink) {
      const altEnd = text.indexOf("]", cursor + 2)
      if (altEnd !== -1 && text[altEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", altEnd + 2)
        if (urlEnd !== -1) {
          const alt = text.slice(cursor + 2, altEnd)
          const rawUrl = text.slice(altEnd + 2, urlEnd)
          const safeUrl = sanitizeExternalUrl(rawUrl)
          if (!safeUrl) {
            nodes.push(<span key={`t-${key++}`}>{alt || rawUrl}</span>)
            cursor = urlEnd + 1
            continue
          }
          if (isVideoUrl(safeUrl)) {
            nodes.push(<VideoBlock key={`media-${key++}`} src={safeUrl} variant={variant} />)
          } else if (isBrowserDisplayable(safeUrl)) {
            nodes.push(<ImageBlock key={`media-${key++}`} src={safeUrl} alt={alt} caption={alt} variant={variant} COLORS={COLORS} />)
          } else {
            // Unsupported format — render as link, word-break to avoid overflow
            nodes.push(renderInlineLink({ keyId: `a-${key++}`, url: safeUrl, label: alt || safeUrl, COLORS }))
          }
          cursor = urlEnd + 1
          continue
        }
      }
      // Not a valid image, emit as text and advance
      nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
      cursor += 1
      continue
    }

    // [1] or [1,2] — inline citation (before link check)
    if (cursor === nextLink && cursor !== nextImgLink) {
      const labelEnd = text.indexOf("]", cursor + 1)
      if (labelEnd !== -1) {
        const inner = text.slice(cursor + 1, labelEnd)
        const isCitation = /^\d+([,\-\s]\d+)*$/.test(inner.trim()) && text[labelEnd + 1] !== "("
        if (isCitation) {
          const trimmed = inner.trim()
          const ids = trimmed
            .split(/[,\-\s]+/)
            .map((v) => Number(v))
            .filter((v) => Number.isFinite(v) && v > 0)
          nodes.push(
            <button
              key={`cite-${key++}`}
              type="button"
              onClick={() => {
                const ok = scrollToCitationTarget(ids)
                if (!ok && typeof window !== "undefined") {
                  window.alert("No reference details are attached to this response.")
                }
              }}
              style={{
                font: "inherit",
                fontSize: "0.7em",
                color: COLORS.accent,
                marginLeft: "3px",
                padding: "1px 6px",
                border: `1px solid ${COLORS.borderLight}`,
                borderRadius: "999px",
                background: "rgba(196,117,0,0.14)",
                cursor: "pointer",
                verticalAlign: "super",
                textDecoration: "none",
                lineHeight: 1.2,
              }}
              title="Jump to references"
            >
              [{inner}]
            </button>,
          )
          cursor = labelEnd + 1
          continue
        }
      }
    }

    // [text](url) — markdown link (but not image)
    if (cursor === nextLink && cursor !== nextImgLink) {
      const labelEnd = text.indexOf("]", cursor + 1)
      if (labelEnd !== -1 && text[labelEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", labelEnd + 2)
        if (urlEnd !== -1) {
          const label = text.slice(cursor + 1, labelEnd)
          const url = text.slice(labelEnd + 2, urlEnd)
          nodes.push(renderInlineLink({ keyId: `a-${key++}`, url, label, COLORS }))
          cursor = urlEnd + 1
          continue
        }
      }
      // Not a valid link, emit as text
      nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
      cursor += 1
      continue
    }

    // `code`
    if (cursor === nextCode) {
      const end = text.indexOf("`", cursor + 1)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }
      const code = text.slice(cursor + 1, end)
      nodes.push(
        <code
          key={`c-${key++}`}
          style={{
            fontFamily: "monospace",
            fontSize: codeFontSize,
            background: "rgba(128,128,128,0.12)",
            padding: "1px 5px",
            borderRadius: "3px",
            color: COLORS.textSecondary,
          }}
        >
          {code}
        </code>,
      )
      cursor = end + 1
      continue
    }

    // ***bold italic***
    if (cursor === nextBoldItalic) {
      const end = text.indexOf("***", cursor + 3)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }
      const inner = text.slice(cursor + 3, end)
      nodes.push(
        <strong key={`bi-${key++}`} style={{ fontWeight: 600, color: COLORS.textPrimary, fontStyle: "italic" }}>
          {renderInline(inner, variant, COLORS, VS, false)}
        </strong>,
      )
      cursor = end + 3
      continue
    }

    // **bold**
    if (cursor === nextBold) {
      const end = text.indexOf("**", cursor + 2)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }
      const inner = text.slice(cursor + 2, end)
      nodes.push(
        <strong key={`b-${key++}`} style={{ fontWeight: 600, color: COLORS.textPrimary }}>
          {renderInline(inner, variant, COLORS, VS, false)}
        </strong>,
      )
      cursor = end + 2
      continue
    }

    // ~~strikethrough~~
    if (cursor === nextStrike) {
      const end = text.indexOf("~~", cursor + 2)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }
      const inner = text.slice(cursor + 2, end)
      nodes.push(
        <span key={`s-${key++}`} style={{ textDecoration: "line-through", color: COLORS.textTertiary }}>
          {renderInline(inner, variant, COLORS, VS, true)}
        </span>,
      )
      cursor = end + 2
      continue
    }

    // *italic* or _italic_
    if (cursor === nextItalic) {
      const delim = text[cursor]
      const end = text.indexOf(delim, cursor + 1)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
        cursor += 1
        continue
      }
      const inner = text.slice(cursor + 1, end)
      nodes.push(
        <em key={`i-${key++}`} style={{ fontStyle: "italic" }}>
          {renderInline(inner, variant, COLORS, VS, true)}
        </em>,
      )
      cursor = end + 1
      continue
    }

    // \( ... \) inline LaTeX
    if (cursor === nextTexParen) {
      const end = text.indexOf("\\)", cursor + 2)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }
      const expr = text.slice(cursor + 2, end)
      nodes.push(<span key={`m-${key++}`}><MathBlock tex={expr} displayMode={false} fallbackColor={COLORS.textSecondary} /></span>)
      cursor = end + 2
      continue
    }

    // $...$ or $$...$$ inline (best-effort)
    if (cursor === nextDollar) {
      const isDouble = text.startsWith("$$", cursor)
      const close = isDouble ? "$$" : "$"
      const start = cursor + close.length

      const end = text.indexOf(close, start)
      if (end === -1) {
        nodes.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>)
        break
      }

      const expr = text.slice(start, end)
      // Avoid turning currency-ish strings into math (e.g. "$5 and $6")
      // but allow real LaTeX with spaces (e.g. "$L = \tfrac12 \rho v^2 C_L A$")
      const looksLikeMath = /[\\^_{}]/.test(expr) || /[=<>≤≥≠±∞∑∫]/.test(expr)
      if (!isDouble && /\s/.test(expr) && !looksLikeMath) {
        nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
        cursor += 1
        continue
      }

      nodes.push(<span key={`m-${key++}`}><MathBlock tex={expr} displayMode={isDouble} fallbackColor={COLORS.textSecondary} /></span>)
      cursor = end + close.length
      continue
    }

    // Fallback safety
    nodes.push(<span key={`t-${key++}`}>{text[cursor]}</span>)
    cursor += 1
  }

  return nodes
}

export function InlineRich({ text, variant = "view" }: { text: string; variant?: Variant }) {
  const COLORS = useThemeColors()
  const VS = useMemo(() => getVariantStyles(COLORS), [COLORS])
  return <>{renderInline(text, variant, COLORS, VS)}</>
}

/* ── Helpers for media URL detection ── */
const VIDEO_EXTENSIONS = /\.(mp4|webm|mov|avi|mkv)(\?|$)/i
const IMAGE_EXTENSIONS = /\.(png|jpg|jpeg|gif|svg|webp|bmp)(\?|$)/i
const IMAGE_HINT_RE = /(?:^|[\/_.-])(image|photo|pic|png|jpe?g|webp|gif|bmp|avif|jfif)(?:$|[\/_.-])/i

/** Video/animation URL: extension-based or S3/async (animations/, X-Amz-Signature, _async) */
function isVideoUrl(url: string): boolean {
  if (VIDEO_EXTENSIONS.test(url)) return true
  if (url.includes("animations/") || url.includes("X-Amz-Signature") || url.includes("_async")) return true
  return false
}

function isImageUrl(url: string): boolean {
  if (IMAGE_EXTENSIONS.test(url)) return true
  try {
    const parsed = new URL(url)
    const pathname = parsed.pathname.toLowerCase()
    if (pathname.includes("/image/")) return true
    const formatHint = `${parsed.searchParams.get("format") || ""} ${parsed.searchParams.get("fm") || ""} ${parsed.searchParams.get("ext") || ""}`.toLowerCase()
    if (/(png|jpe?g|webp|gif|bmp|avif|jfif|svg)/i.test(formatHint)) return true
    return IMAGE_HINT_RE.test(`${pathname}${parsed.search}`.toLowerCase())
  } catch {
    return false
  }
}

/** Formats browsers can't render as <img> */
const UNSUPPORTED_EXTENSIONS = /\.(djvu|pdf|doc|docx|ppt|pptx|xls|xlsx|tiff?)(\?|$)/i
function isBrowserDisplayable(url: string): boolean {
  return !UNSUPPORTED_EXTENSIONS.test(url)
}

function isRawMediaUrl(line: string): { type: "image" | "video"; url: string } | null {
  const trimmed = line.trim()
  // Standalone URL lines (with or without "Video:" / "Image:" / "Animation:" prefix, including bold-formatted)
  const prefixMatch = trimmed.match(/^(?:\*{0,2})(?:Video|Image|Animation)(?:\s*\([^)]*\))?:?(?:\*{0,2})\s*:?\s*(https?:\/\/.+)$/i)
  const candidateUrl = prefixMatch ? prefixMatch[1] : (trimmed.startsWith("http") ? trimmed : null)
  if (!candidateUrl) return null
  const safeUrl = sanitizeExternalUrl(candidateUrl)
  if (!safeUrl) return null
  if (isVideoUrl(safeUrl)) return { type: "video", url: safeUrl }
  if (isImageUrl(safeUrl)) return { type: "image", url: safeUrl }
  return null
}

/** Strip AWS signed URL query params (credentials/tokens) from S3 URLs for safe display. */
function stripAwsSignedParams(url: string): string {
  try {
    const parsed = new URL(url)
    const sensitiveParams = ["AWSAccessKeyId", "Signature", "x-amz-security-token", "X-Amz-Credential", "X-Amz-Signature", "X-Amz-Security-Token"]
    for (const param of sensitiveParams) {
      parsed.searchParams.delete(param)
    }
    return parsed.toString()
  } catch {
    return url
  }
}

function isTableLine(line: string): boolean {
  return line.includes("|") && line.trim().startsWith("|")
}

type ParsedTableLine = {
  format: "markdown" | "tsv"
  cells: string[]
}

function parseTableLine(line: string): ParsedTableLine | null {
  if (isTableLine(line)) {
    const cells = line.split("|").filter((c) => c.trim() !== "")
    if (cells.length >= 2) return { format: "markdown", cells }
  }

  if (line.includes("\t")) {
    const cells = line.split(/\t+/).map((c) => c.trim()).filter((c) => c.length > 0)
    if (cells.length >= 2) return { format: "tsv", cells }
  }

  return null
}

function isMarkdownSeparatorRow(cells: string[]): boolean {
  if (cells.length === 0) return false
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()))
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "section"
}

function isBlockMathFenceStart(trimmed: string): "dollars" | "brackets" | null {
  if (trimmed.startsWith("$$")) return "dollars"
  if (trimmed.startsWith("\\[")) return "brackets"
  return null
}

function isBlockMathFenceEnd(trimmed: string, kind: "dollars" | "brackets"): boolean {
  return kind === "dollars" ? trimmed === "$$" : trimmed === "\\]"
}

function extractSingleLineBlockMath(trimmed: string): { kind: "dollars" | "brackets"; expr: string } | null {
  const dollars = trimmed.match(/^\$\$(.*)\$\$$/)
  if (dollars && dollars[1] != null && dollars[1].trim()) {
    return { kind: "dollars", expr: dollars[1] }
  }

  const brackets = trimmed.match(/^\\\[(.*)\\\]$/)
  if (brackets && brackets[1] != null && brackets[1].trim()) {
    return { kind: "brackets", expr: brackets[1] }
  }

  return null
}

export type HighlightRange = { start: number; end: number; blockId: string }

function renderLineWithHighlights(
  line: string,
  lineStart: number,
  lineEnd: number,
  highlightRanges: HighlightRange[] | undefined,
  onNavigateToChild: ((blockId: string) => void) | undefined,
  variant: Variant,
  COLORS: ThemeColors,
  highlightFading?: boolean,
  /** When true (e.g. inside Definition/Quote), avoid background so block styling isn't doubled */
  highlightInsideBlockquote?: boolean,
): React.ReactNode {
  if (!highlightRanges?.length) {
    return <InlineRich text={line} variant={variant} />
  }
  const overlapping = highlightRanges
    .filter((r) => r.end > lineStart && r.start < lineEnd)
    .map((r) => ({
      start: Math.max(0, r.start - lineStart),
      end: Math.min(line.length, r.end - lineStart),
      blockId: r.blockId,
    }))
    .sort((a, b) => a.start - b.start)
  if (overlapping.length === 0) return <InlineRich text={line} variant={variant} />
  const segments: { start: number; end: number; blockId: string | null }[] = []
  let pos = 0
  for (const r of overlapping) {
    if (r.start > pos) segments.push({ start: pos, end: r.start, blockId: null })
    segments.push({ start: r.start, end: r.end, blockId: r.blockId })
    pos = r.end
  }
  if (pos < line.length) segments.push({ start: pos, end: line.length, blockId: null })
  return (
    <>
      {segments.map((seg, idx) => {
        const text = line.slice(seg.start, seg.end)
        if (!seg.blockId) return <InlineRich key={idx} text={text} variant={variant} />
        const insideBlockquote = highlightInsideBlockquote === true
        const isClickable = !!onNavigateToChild && !highlightFading
        const highlightStyle: React.CSSProperties = {
          padding: 0,
          margin: 0,
          display: "inline",
          font: "inherit",
          color: "inherit",
          lineHeight: "inherit",
          ...(isClickable ? { cursor: "pointer" } : {}),
          ...(insideBlockquote
            ? {
                background: "none",
                borderBottom: `2px solid ${COLORS.accent}`,
                transition: "opacity 0.8s ease-out",
                opacity: highlightFading ? 0 : 1,
              }
            : {
                background: "rgba(196,117,0,0.18)",
                transition: "opacity 0.8s ease-out",
                opacity: highlightFading ? 0 : 1,
              }),
        }
        if (isClickable) {
          return (
            <button
              key={idx}
              type="button"
              id={`highlight-${seg.blockId}`}
              onClick={() => onNavigateToChild(seg.blockId!)}
              title="Jump to sub-block"
              style={{
                ...highlightStyle,
                border: insideBlockquote ? "none" : "none",
                borderBottom: insideBlockquote ? `2px solid ${COLORS.accent}` : undefined,
                appearance: "none",
                WebkitAppearance: "none",
                textAlign: "left",
                textDecoration: "none",
                boxSizing: "border-box",
                minHeight: "unset",
                verticalAlign: "baseline",
              }}
            >
              <InlineRich text={text} variant={variant} />
            </button>
          )
        }
        return (
          <span
            key={idx}
            id={`highlight-${seg.blockId}`}
            style={highlightStyle}
          >
            <InlineRich text={text} variant={variant} />
          </span>
        )
      })}
    </>
  )
}

export function Markdownish({
  content,
  variant = "view",
  onBlockAction,
  sourceBlockId,
  highlightRanges,
  onNavigateToChild,
  highlightFading,
}: {
  content: string
  variant?: Variant
  onBlockAction?: (request: BlockActionRequest) => void
  sourceBlockId?: string
  /** Optional: ranges to render as temporary highlight (e.g. when returning from child) */
  highlightRanges?: HighlightRange[]
  onNavigateToChild?: (blockId: string) => void
  /** When true, highlight is fading out before removal */
  highlightFading?: boolean
}) {
  const COLORS = useThemeColors()
  const VARIANT_STYLES = useMemo(() => getVariantStyles(COLORS), [COLORS])
  const styles = VARIANT_STYLES[variant]
  const lines = content.split("\n")
  const elements: React.ReactNode[] = []
  const effectiveSourceBlockId = sourceBlockId || ""
  const pendingGraphConversion = usePendingGraphConversion()

  const isPendingGraphSnippet = (snippet: string): boolean =>
    Boolean(
      snippet &&
      pendingGraphConversion &&
      pendingGraphConversion.sourceBlockId === effectiveSourceBlockId &&
      pendingGraphConversion.selectedText === snippet,
    )

  const lineStarts = useMemo(() => {
    const starts: number[] = [0]
    for (let i = 0; i < lines.length - 1; i++) {
      starts.push(starts[starts.length - 1] + lines[i].length + 1)
    }
    return starts
  }, [lines])

  let tableRows: string[][] = []
  let tableRowLineIndices: number[] = []
  let tableFormat: ParsedTableLine["format"] | null = null
  let inTable = false
  const consumedControlLines = new Set<number>()

  const findGraphTagAfter = (startLine: number): { graphType: GraphType | null; tagLineIndex: number | null } => {
    for (let idx = startLine; idx < lines.length; idx++) {
      const trimmed = lines[idx].trim()
      if (!trimmed) continue
      const graphType = parseGraphTag(trimmed)
      if (!graphType) return { graphType: null, tagLineIndex: null }
      return { graphType, tagLineIndex: idx }
    }
    return { graphType: null, tagLineIndex: null }
  }

  const flushTable = (lookaheadFromLine: number) => {
    if (tableRows.length < 2) {
      tableRows = []
      tableRowLineIndices = []
      tableFormat = null
      inTable = false
      return
    }

    const hasSeparatorRow = tableFormat === "markdown" && tableRows.length >= 2 && isMarkdownSeparatorRow(tableRows[1])
    const headers = tableRows[0]
    const body = hasSeparatorRow ? tableRows.slice(2) : tableRows.slice(1)
    if (body.length === 0) {
      tableRows = []
      tableRowLineIndices = []
      tableFormat = null
      inTable = false
      return
    }

    /* Pre-compute offsets for every cell (headers + body, skip separator row 1) */
    const cellOffsets: { start: number; len: number }[] = []
    for (let rowIdx = 0; rowIdx < tableRows.length; rowIdx++) {
      if (hasSeparatorRow && rowIdx === 1) continue // markdown separator row
      const lineIdx = tableRowLineIndices[rowIdx]
      const originalLine = lines[lineIdx]
      let searchPos = 0
      for (const cell of tableRows[rowIdx]) {
        const cellTrimmed = cell.trim()
        if (!cellTrimmed) {
          cellOffsets.push({ start: 0, len: 0 })
          continue
        }
        const cellIdx = originalLine.indexOf(cellTrimmed, searchPos)
        if (cellIdx >= 0) {
          cellOffsets.push({ start: lineStarts[lineIdx] + cellIdx, len: cellTrimmed.length })
          searchPos = cellIdx + cellTrimmed.length
        } else {
          cellOffsets.push({ start: lineStarts[lineIdx], len: cellTrimmed.length })
        }
      }
    }

    let cellCounter = 0
    const renderCellHighlight = (text: string) => {
      const offset = cellOffsets[cellCounter] || { start: 0, len: text.length }
      cellCounter++
      return renderLineWithHighlights(
        text, offset.start, offset.start + offset.len,
        highlightRanges, onNavigateToChild, variant, COLORS, highlightFading,
      )
    }

    const tableSnippet = tableRowLineIndices.map((lineIdx) => lines[lineIdx]).join("\n")
    const graphDirective = findGraphTagAfter(lookaheadFromLine)
    if (graphDirective.graphType && graphDirective.tagLineIndex != null) {
      consumedControlLines.add(graphDirective.tagLineIndex)
      const parsedGraph = parseGraphFromTable(graphDirective.graphType, headers, body)
      if (parsedGraph) {
        const graphSnippet = `${tableSnippet}\n${lines[graphDirective.tagLineIndex]}`
        const graphSelection = {
          mode: "text_range" as const,
          selectedText: graphSnippet,
          start: lineStarts[tableRowLineIndices[0]],
          end: lineStarts[graphDirective.tagLineIndex] + lines[graphDirective.tagLineIndex].length,
        }
        const graphActions = effectiveSourceBlockId
          ? resolveBlockActions("graph", { sourceBlockId: effectiveSourceBlockId }, {
              chart: parsedGraph,
              markdownSnippet: graphSnippet,
              selection: graphSelection,
            })
          : []
        const graphAnalyze = graphActions.find((action) => action.request.actionType === "analyze")
        const graphConvertActions = graphActions.filter((action) => action.request.actionType === "convert")
        elements.push(
          <GraphBlock
            key={`graph-${elements.length}`}
            chart={parsedGraph}
            variant={variant}
            COLORS={COLORS}
            isPendingConversion={isPendingGraphSnippet(graphSnippet)}
            pendingTargetType={isPendingGraphSnippet(graphSnippet) ? pendingGraphConversion?.targetGraphType : undefined}
            onAnalyze={
              graphAnalyze && onBlockAction
                ? () => onBlockAction({ ...graphAnalyze.request, sourceBlockId: effectiveSourceBlockId })
                : undefined
            }
            onConvertType={
              graphConvertActions.length > 0 && onBlockAction
                ? (targetType) =>
                    (() => {
                      const matched =
                        graphConvertActions.find((action) => action.request.targetGraphType === targetType) ||
                        graphConvertActions[0]
                      onBlockAction({
                        ...matched.request,
                        sourceBlockId: effectiveSourceBlockId,
                      })
                    })()
                : undefined
            }
          />,
        )
        tableRows = []
        tableRowLineIndices = []
        tableFormat = null
        inTable = false
        return
      }
    }

    const tableActions = effectiveSourceBlockId
      ? resolveBlockActions("table", { sourceBlockId: effectiveSourceBlockId }, {
          headers,
          body,
          markdownSnippet: tableSnippet,
          selection: {
            mode: "text_range",
            selectedText: tableSnippet,
            start: lineStarts[tableRowLineIndices[0]],
            end: lineStarts[tableRowLineIndices[tableRowLineIndices.length - 1]]
              + lines[tableRowLineIndices[tableRowLineIndices.length - 1]].length,
          },
        })
      : []
    const tableAnalyze = tableActions.find((action) => action.request.actionType === "analyze")
    const tableConvertActions = tableActions.filter((action) => action.request.actionType === "convert")
    elements.push(
      <TableBlock
        key={`tbl-${elements.length}`}
        headers={headers}
        body={body}
        variant={variant}
        COLORS={COLORS}
        renderCell={renderCellHighlight}
        onAnalyze={
          tableAnalyze && onBlockAction
            ? () => onBlockAction({ ...tableAnalyze.request, sourceBlockId: effectiveSourceBlockId })
            : undefined
        }
        onConvertToGraph={
          tableConvertActions.length > 0 && onBlockAction
            ? (targetType) =>
                (() => {
                  const matched =
                    tableConvertActions.find((action) => action.request.targetGraphType === targetType) ||
                    tableConvertActions[0]
                  onBlockAction({
                    ...matched.request,
                    sourceBlockId: effectiveSourceBlockId,
                  })
                })()
            : undefined
        }
      />,
    )
    tableRows = []
    tableRowLineIndices = []
    tableFormat = null
    inTable = false
  }

  for (let i = 0; i < lines.length; i++) {
    if (consumedControlLines.has(i)) continue
    const line = lines[i]
    const trimmed = line.trim()
    let parsedTableLine = parseTableLine(line)

    // End table if needed
    if (
      inTable &&
      (
        !parsedTableLine ||
        parsedTableLine.format !== tableFormat ||
        (tableRows[0] && parsedTableLine.cells.length !== tableRows[0].length)
      )
    ) {
      flushTable(i)
      parsedTableLine = parseTableLine(line)
    }

    if (parseGraphTag(trimmed)) continue

    const looseMermaid = parseLooseMermaidChartBlock(lines, i)
    if (looseMermaid) {
      const graphSelection = {
        mode: "text_range" as const,
        selectedText: looseMermaid.snippet,
        start: lineStarts[i],
        end: lineStarts[looseMermaid.endLine] + lines[looseMermaid.endLine].length,
      }
      i = looseMermaid.endLine
      const graphActions = effectiveSourceBlockId
        ? resolveBlockActions("graph", { sourceBlockId: effectiveSourceBlockId }, {
            chart: looseMermaid.graph,
            markdownSnippet: looseMermaid.snippet,
            selection: graphSelection,
          })
        : []
      const graphAnalyze = graphActions.find((action) => action.request.actionType === "analyze")
      const graphConvertActions = graphActions.filter((action) => action.request.actionType === "convert")
      elements.push(
        <GraphBlock
          key={`loose-mermaid-graph-${i}`}
          chart={looseMermaid.graph}
          variant={variant}
          COLORS={COLORS}
          isPendingConversion={isPendingGraphSnippet(looseMermaid.snippet)}
          pendingTargetType={isPendingGraphSnippet(looseMermaid.snippet) ? pendingGraphConversion?.targetGraphType : undefined}
          onAnalyze={
            graphAnalyze && onBlockAction
              ? () => onBlockAction({ ...graphAnalyze.request, sourceBlockId: effectiveSourceBlockId })
              : undefined
          }
          onConvertType={
            graphConvertActions.length > 0 && onBlockAction
              ? (targetType) =>
                  (() => {
                    const matched =
                      graphConvertActions.find((action) => action.request.targetGraphType === targetType) ||
                      graphConvertActions[0]
                    onBlockAction({
                      ...matched.request,
                      sourceBlockId: effectiveSourceBlockId,
                    })
                  })()
              : undefined
          }
        />,
      )
      continue
    }

    // Ignore orphan fence delimiters in malformed pasted markdown.
    if (trimmed === "```") continue

    // Markdown image on its own line: ![alt](url)
    const imgLineMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgLineMatch) {
      const alt = imgLineMatch[1]
      const rawUrl = imgLineMatch[2]
      const safeUrl = sanitizeExternalUrl(rawUrl)
      if (!safeUrl) {
        elements.push(
          <p key={`link-${i}`} style={{ margin: "12px 0", color: COLORS.textSecondary }}>
            {alt || rawUrl}
          </p>,
        )
      } else if (isVideoUrl(safeUrl)) {
        elements.push(<VideoBlock key={`media-${i}`} src={safeUrl} variant={variant} />)
      } else if (isBrowserDisplayable(safeUrl)) {
        const imageAnalyzeAction =
          effectiveSourceBlockId && onBlockAction
            ? resolveBlockActions("image", { sourceBlockId: effectiveSourceBlockId }, { src: safeUrl, alt, caption: alt })
                .find((action) => action.request.actionType === "analyze")
            : undefined
        elements.push(
          <ImageBlock
            key={`media-${i}`}
            src={safeUrl}
            alt={alt}
            caption={alt}
            variant={variant}
            COLORS={COLORS}
            onAnalyze={
              imageAnalyzeAction
                ? () => onBlockAction?.({ ...imageAnalyzeAction.request, sourceBlockId: effectiveSourceBlockId })
                : undefined
            }
          />,
        )
      } else {
        const fallbackUrl = sanitizeExternalUrl(safeUrl)
        elements.push(
          <p key={`link-${i}`} style={{ margin: "12px 0" }}>
            <a href={fallbackUrl || safeUrl} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.accent, textDecoration: "underline", fontFamily: FONTS.sans, fontSize: "15px" }}>
              {alt || "View document"}
            </a>
          </p>,
        )
      }
      continue
    }

    // Raw media URL on its own line (e.g. Video: https://...mp4)
    const rawMedia = isRawMediaUrl(trimmed)
    if (rawMedia) {
      if (rawMedia.type === "video") {
        elements.push(<VideoBlock key={`media-${i}`} src={rawMedia.url} variant={variant} />)
      } else {
        const imageAnalyzeAction =
          effectiveSourceBlockId && onBlockAction
            ? resolveBlockActions("image", { sourceBlockId: effectiveSourceBlockId }, { src: rawMedia.url })
                .find((action) => action.request.actionType === "analyze")
            : undefined
        elements.push(
          <ImageBlock
            key={`media-${i}`}
            src={rawMedia.url}
            variant={variant}
            COLORS={COLORS}
            onAnalyze={
              imageAnalyzeAction
                ? () => onBlockAction?.({ ...imageAnalyzeAction.request, sourceBlockId: effectiveSourceBlockId })
                : undefined
            }
          />,
        )
      }
      continue
    }

    // Block math fences (support $$...$$ and \[...\])
    const singleLineMath = extractSingleLineBlockMath(trimmed)
    if (singleLineMath) {
      elements.push(
        <div key={`math-${i}`} style={{ overflowX: "auto", margin: styles.math.margin }}>
          <MathBlock tex={singleLineMath.expr} displayMode={true} fallbackColor={COLORS.textSecondary} />
        </div>,
      )
      continue
    }

    const fenceKind = isBlockMathFenceStart(trimmed)
    if (fenceKind) {
      const isPureFence = fenceKind === "dollars" ? trimmed === "$$" : trimmed === "\\["
      if (!isPureFence) {
        // If it starts with a fence but also contains content, treat it as a paragraph.
      } else {
        const collected: string[] = []
        let endIndex = -1
        for (let j = i + 1; j < lines.length; j++) {
          const t = lines[j].trim()
          if (isBlockMathFenceEnd(t, fenceKind)) {
            endIndex = j
            break
          }
          collected.push(lines[j])
        }

        if (endIndex !== -1) {
          i = endIndex
          elements.push(
            <div key={`math-${i}`} style={{ overflowX: "auto", margin: styles.math.margin }}>
              <MathBlock tex={collected.join("\n")} displayMode={true} fallbackColor={COLORS.textSecondary} />
            </div>,
          )
          continue
        }
      }
    }

    // Code block fence ```language or ```
    const codeFenceMatch = trimmed.match(/^```(\w*)\s*$/)
    if (codeFenceMatch) {
      const lang = codeFenceMatch[1] || ""
      const collected: string[] = []
      let endIndex = -1
      for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j]
        if (t.trim().startsWith("```")) {
          endIndex = j
          break
        }
        collected.push(lines[j])
      }
      if (endIndex >= 0) {
        i = endIndex
        const code = collected.join("\n")
        const lowerLang = lang.toLowerCase()
        if (lowerLang === "mermaid") {
          const mermaidGraph = parseMermaidGraph(code)
          if (mermaidGraph) {
            const graphSnippet = `\`\`\`mermaid\n${code}\n\`\`\``
            const graphSelection = {
              mode: "text_range" as const,
              selectedText: graphSnippet,
              start: lineStarts[i],
              end: lineStarts[endIndex] + lines[endIndex].length,
            }
            const graphActions = effectiveSourceBlockId
              ? resolveBlockActions("graph", { sourceBlockId: effectiveSourceBlockId }, {
                  chart: mermaidGraph,
                  markdownSnippet: graphSnippet,
                  selection: graphSelection,
                })
              : []
            const graphAnalyze = graphActions.find((action) => action.request.actionType === "analyze")
            const graphConvertActions = graphActions.filter((action) => action.request.actionType === "convert")
            elements.push(
              <GraphBlock
                key={`code-graph-${i}`}
                chart={mermaidGraph}
                variant={variant}
                COLORS={COLORS}
                isPendingConversion={isPendingGraphSnippet(graphSnippet)}
                pendingTargetType={isPendingGraphSnippet(graphSnippet) ? pendingGraphConversion?.targetGraphType : undefined}
                onAnalyze={
                  graphAnalyze && onBlockAction
                    ? () => onBlockAction({ ...graphAnalyze.request, sourceBlockId: effectiveSourceBlockId })
                    : undefined
                }
                onConvertType={
                  graphConvertActions.length > 0 && onBlockAction
                    ? (targetType) =>
                        (() => {
                          const matched =
                            graphConvertActions.find((action) => action.request.targetGraphType === targetType) ||
                            graphConvertActions[0]
                          onBlockAction({
                            ...matched.request,
                            sourceBlockId: effectiveSourceBlockId,
                          })
                        })()
                    : undefined
                }
              />,
            )
            continue
          }
        }
        elements.push(
          <CodeBlock
            key={`code-${i}`}
            code={code}
            language={lang}
            variant={variant}
            COLORS={COLORS}
          />,
        )
        continue
      }
    }

    // Tables
    if (parsedTableLine) {
      if (!inTable) {
        inTable = true
        tableFormat = parsedTableLine.format
      }
      tableRows.push(parsedTableLine.cells)
      tableRowLineIndices.push(i)
      continue
    }

    if (trimmed === "") continue
    if (/^•\s*$/.test(trimmed)) continue

    /* ── Blockquote / Definition ── */
    if (trimmed.startsWith("> ")) {
      const quoteText = trimmed.replace(/^>\s*/, "")
      const isDefinition = quoteText.startsWith("**Definition") || quoteText.startsWith("**definition")
      const fullLineStart = lineStarts[i]
      /* Adjust offset to account for stripped prefix (leading whitespace + "> ") */
      const strippedPrefixLen = line.length - quoteText.length
      const lineStart = fullLineStart + strippedPrefixLen
      const lineEnd = lineStart + quoteText.length
      const content = renderLineWithHighlights(
        quoteText,
        lineStart,
        lineEnd,
        highlightRanges,
        onNavigateToChild,
        variant,
        COLORS,
        highlightFading,
        true, /* inside blockquote/definition — no background, use underline so block styling isn't doubled */
      )
      if (variant === "textbook" && isDefinition) {
        elements.push(
          <DefinitionBlock key={`def-${i}`} variant={variant} COLORS={COLORS}>
            {content}
          </DefinitionBlock>,
        )
      } else {
        elements.push(
          <QuoteBlock key={`bq-${i}`} variant={variant} COLORS={COLORS}>
            {content}
          </QuoteBlock>,
        )
      }
      continue
    }

    /* ── Structured sections: ## Learning Objectives, ## References, ## Key Terms ── */
    const learningObjMatch = trimmed.match(/^##\s+Learning\s+Objectives:?\s*$/i)
    if (learningObjMatch) {
      const objectives: string[] = []
      let j = i + 1
      while (j < lines.length) {
        const t = lines[j].trim()
        if (!t) break
        if (t.startsWith("## ")) break
        const bullet = t.match(/^[-•]\s+(.+)$/) || t.match(/^\d+[.)]\s+(.+)$/)
        if (bullet) objectives.push(bullet[1].trim())
        j++
      }
      if (objectives.length > 0) {
        elements.push(
          <LearningObjectivesBlock
            key={`lo-${i}`}
            objectives={objectives}
            variant={variant}
            COLORS={COLORS}
            renderObjective={(obj) => <InlineRich text={obj} variant={variant} />}
          />,
        )
        i = j - 1
        continue
      }
    }

    const referencesMatch = trimmed.match(/^##\s+References:?\s*$/i)
    if (referencesMatch) {
      const items: { id: string; label?: string; text: string; url?: string }[] = []
      let j = i + 1
      let idx = 1
      while (j < lines.length) {
        const t = lines[j].trim()
        if (!t) break
        if (t.startsWith("## ")) break
        const bullet = t.replace(/^[-•]\s*/, "").replace(/^\d+[.)]\s*/, "")
        const linkMatch = bullet.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
        const refText = linkMatch ? linkMatch[1] : bullet
        const refUrl = linkMatch ? linkMatch[2] : undefined
        if (refText) items.push({ id: `ref-${idx}`, label: String(idx++), text: refText, url: refUrl })
        j++
      }
      if (items.length > 0) {
        elements.push(
          <ReferencesBlock key={`ref-${i}`} items={items} variant={variant} COLORS={COLORS} />,
        )
        i = j - 1
        continue
      }
    }

    const keyTermsMatch = trimmed.match(/^##\s+Key\s+Terms:?\s*$/i)
    if (keyTermsMatch) {
      const terms: { term: string; definition: string }[] = []
      let j = i + 1
      while (j < lines.length) {
        const t = lines[j].trim()
        if (!t) break
        if (t.startsWith("## ")) break
        const bullet = t.replace(/^[-•]\s*/, "").replace(/^\d+[.)]\s*/, "")
        const defMatch = bullet.match(/^\*\*([^*]+)\*\*[:\s—–-]+(.+)$/) || bullet.match(/^([^:]+):\s*(.+)$/)
        if (defMatch) {
          terms.push({ term: defMatch[1].trim(), definition: defMatch[2].trim() })
        }
        j++
      }
      if (terms.length > 0) {
        elements.push(
          <KeyTermsBlock
            key={`kt-${i}`}
            terms={terms}
            variant={variant}
            COLORS={COLORS}
            renderDefinition={(def) => <InlineRich text={def} variant={variant} />}
          />,
        )
        i = j - 1
        continue
      }
    }

    /* ## Table of Contents — bullet list: A. Section A, B. Section B */
    const tocMatch = trimmed.match(/^##\s+Table\s+of\s+Contents:?\s*$/i)
    if (tocMatch) {
      const items: { id: string; label?: string; title: string }[] = []
      let j = i + 1
      while (j < lines.length) {
        const t = lines[j].trim()
        if (!t) break
        if (t.startsWith("## ")) break
        const bullet = t.replace(/^[-•]\s*/, "").replace(/^\d+[.)]\s*/, "")
        const labelMatch = bullet.match(/^([A-Z])\.\s+(.+)$/)
        const genericMatch = bullet.match(/^(.+)$/)
        if (labelMatch) {
          const slug = labelMatch[2]
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9-]/g, "")
          items.push({ id: slug || `section-${items.length}`, label: labelMatch[1], title: labelMatch[2] })
        } else if (genericMatch && genericMatch[1]) {
          const slug = genericMatch[1]
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9-]/g, "")
          items.push({ id: slug || `section-${items.length}`, title: genericMatch[1] })
        }
        j++
      }
      if (items.length >= 2) {
        elements.push(
          <TableOfContentsBlock key={`toc-${i}`} items={items} variant={variant} COLORS={COLORS} />,
        )
        i = j - 1
        continue
      }
    }

    /* ## Quiz — questions with bullet options, (correct) marks the right answer */
    const quizMatch = trimmed.match(/^##\s+Quiz:?\s*$/i)
    if (quizMatch) {
      const questions: QuizQuestion[] = []
      let j = i + 1
      while (j < lines.length) {
        const t = lines[j].trim()
        if (!t) {
          j++
          continue
        }
        if (t.startsWith("## ")) break
        const qNum = t.match(/^(\d+)[.)]\s+(.+)$/)
        if (qNum) {
          const questionText = qNum[2]
          const options: string[] = []
          let correctIndex = 0
          j++
          while (j < lines.length) {
            const optLine = lines[j].trim()
            if (!optLine) break
            if (optLine.startsWith("## ") || /^\d+[.)]\s+/.test(optLine)) break
            const bullet = optLine.replace(/^[-•]\s*/, "").trim()
            const isCorrect = /\(correct\)$/i.test(bullet)
            const cleanOpt = bullet.replace(/\s*\(correct\)\s*$/i, "").trim()
            if (cleanOpt) {
              if (isCorrect) correctIndex = options.length
              options.push(cleanOpt)
            }
            j++
          }
          if (questionText && options.length >= 2) {
            questions.push({
              id: `q-${questions.length + 1}`,
              question: questionText,
              type: options.length === 2 && /true|false/i.test(options.join(" ")) ? "true_false" : "multiple_choice",
              options,
              correctIndex,
            })
          }
          continue
        }
        j++
      }
      if (questions.length > 0) {
        elements.push(
          <QuizBlock
            key={`quiz-${i}`}
            questions={questions}
            variant={variant}
            COLORS={COLORS}
            renderQuestion={(q) => <InlineRich text={q} variant={variant} />}
          />,
        )
        i = j - 1
        continue
      }
    }

    /* YouTube embed on its own line: YouTube: url or [YouTube](url) */
    const youtubeLineMatch = trimmed.match(/^(?:YouTube|Video):\s*(https?:\/\/[^\s]+)/i)
    if (youtubeLineMatch) {
      const url = youtubeLineMatch[1]
      if (url.includes("youtube.com") || url.includes("youtu.be")) {
        elements.push(
          <YouTubeEmbedBlock key={`yt-${i}`} url={url} variant={variant} COLORS={COLORS} />,
        )
        continue
      }
    }
    const youtubeLinkMatch = trimmed.match(/^!?\[([^\]]*[Yy]outube[^\]]*)\]\((https?:\/\/[^)]+)\)/)
    if (youtubeLinkMatch) {
      const url = youtubeLinkMatch[2]
      if (url.includes("youtube.com") || url.includes("youtu.be")) {
        elements.push(
          <YouTubeEmbedBlock
            key={`yt-${i}`}
            url={url}
            title={youtubeLinkMatch[1] || undefined}
            variant={variant}
            COLORS={COLORS}
          />,
        )
        continue
      }
    }

    /* ── Headings: # / ## / ### ── */
    if (trimmed.startsWith("# ") && !trimmed.startsWith("## ")) {
      const hText = trimmed.replace(/^#\s+/, "")
      const hPrefixLen = line.length - hText.length
      const hStart = lineStarts[i] + hPrefixLen
      elements.push(
        <HeadingBlock key={i} level={1} variant={variant} COLORS={COLORS}>
          {renderLineWithHighlights(hText, hStart, hStart + hText.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        </HeadingBlock>,
      )
      continue
    }

    if (trimmed.startsWith("### ")) {
      const headingText = trimmed.replace(/^###\s+/, "")
      const hPrefixLen = line.length - headingText.length
      const hStart = lineStarts[i] + hPrefixLen
      elements.push(
        <HeadingBlock key={i} level={4} variant={variant} COLORS={COLORS} id={slugify(headingText)}>
          {renderLineWithHighlights(headingText, hStart, hStart + headingText.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        </HeadingBlock>,
      )
      continue
    }

    if (trimmed.startsWith("## ")) {
      const headingText = trimmed.replace(/^##\s+/, "")
      const hPrefixLen = line.length - headingText.length
      const hStart = lineStarts[i] + hPrefixLen
      elements.push(
        <HeadingBlock key={i} level={2} variant={variant} COLORS={COLORS} id={slugify(headingText)}>
          {renderLineWithHighlights(headingText, hStart, hStart + headingText.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        </HeadingBlock>,
      )
      continue
    }

    const ordered = trimmed.match(/^(\d+)([.)])\s+(.+)$/)
    if (ordered) {
      const label = `${ordered[1]}${ordered[2]}`
      const text = ordered[3]
      const bulletPrefixLen = line.length - text.length
      const bStart = lineStarts[i] + bulletPrefixLen
      elements.push(
        <BulletListBlock
          key={i}
          items={[{ text, label }]}
          ordered
          variant={variant}
          COLORS={COLORS}
          renderItem={(t) => renderLineWithHighlights(t, bStart, bStart + t.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        />,
      )
      continue
    }

    /* ── Horizontal rule ── */
    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      elements.push(<DividerBlock key={i} variant={variant} COLORS={COLORS} />)
      continue
    }

    if (trimmed.startsWith("- ")) {
      const bulletText = trimmed.replace(/^-\s+/, "")
      const bulletPrefixLen = line.length - bulletText.length
      const bStart = lineStarts[i] + bulletPrefixLen
      elements.push(
        <BulletListBlock
          key={i}
          items={[{ text: bulletText }]}
          variant={variant}
          COLORS={COLORS}
          renderItem={(t) => renderLineWithHighlights(t, bStart, bStart + t.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        />,
      )
      continue
    }

    if (trimmed.startsWith("• ")) {
      const bulletText = trimmed.replace(/^•\s+/, "")
      const bulletPrefixLen = line.length - bulletText.length
      const bStart = lineStarts[i] + bulletPrefixLen
      elements.push(
        <BulletListBlock
          key={i}
          items={[{ text: bulletText }]}
          variant={variant}
          COLORS={COLORS}
          renderItem={(t) => renderLineWithHighlights(t, bStart, bStart + t.length, highlightRanges, onNavigateToChild, variant, COLORS, highlightFading)}
        />,
      )
      continue
    }

    const lineStart = lineStarts[i]
    const lineEnd = lineStart + line.length
    const paragraphContent = renderLineWithHighlights(
      line,
      lineStart,
      lineEnd,
      highlightRanges,
      onNavigateToChild,
      variant,
      COLORS,
      highlightFading,
    )
    elements.push(
      <ParagraphBlock key={i} variant={variant} COLORS={COLORS}>
        {paragraphContent}
      </ParagraphBlock>,
    )
  }

  if (inTable) flushTable(lines.length)
  return <>{elements}</>
}
