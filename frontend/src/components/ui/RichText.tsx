"use client"

import React, { useMemo } from "react"
import { FONTS } from "@/lib/constants"
import { useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { MathBlock, CodeBlock, getVariantStyles } from "@/components/block-types"
import type { BlockVariant, VariantStyle } from "@/types/block-types"

type Variant = BlockVariant

function findNextIndex(haystack: string, from: number, needle: string): number {
  const idx = haystack.indexOf(needle, from)
  return idx >= 0 ? idx : Number.POSITIVE_INFINITY
}

function renderInline(text: string, variant: Variant, COLORS: ThemeColors, VS: Record<Variant, VariantStyle>, allowBold = true): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const codeFontSize = VS[variant].code.fontSize

  let cursor = 0
  let key = 0

  while (cursor < text.length) {
    const nextCode = findNextIndex(text, cursor, "`")
    const nextBold = allowBold ? findNextIndex(text, cursor, "**") : Number.POSITIVE_INFINITY
    const nextTexParen = findNextIndex(text, cursor, "\\(")
    const nextDollar = findNextIndex(text, cursor, "$")
    const nextImgLink = findNextIndex(text, cursor, "![")
    const nextLink = findNextIndex(text, cursor, "[")

    const next = Math.min(nextCode, nextBold, nextTexParen, nextDollar, nextImgLink, nextLink)
    if (!Number.isFinite(next)) {
      const rest = text.slice(cursor)
      if (rest) nodes.push(<span key={`t-${key++}`}>{rest}</span>)
      break
    }

    if (next > cursor) {
      nodes.push(<span key={`t-${key++}`}>{text.slice(cursor, next)}</span>)
      cursor = next
    }

    // ![alt](url) — markdown image
    if (cursor === nextImgLink) {
      const altEnd = text.indexOf("]", cursor + 2)
      if (altEnd !== -1 && text[altEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", altEnd + 2)
        if (urlEnd !== -1) {
          const alt = text.slice(cursor + 2, altEnd)
          const url = text.slice(altEnd + 2, urlEnd)
          if (isVideoUrl(url)) {
            nodes.push(
              <video key={`vid-${key++}`} src={url} controls style={{ maxWidth: "100%", borderRadius: "12px", margin: "8px 0" }}>
                {alt}
              </video>,
            )
          } else if (isBrowserDisplayable(url)) {
            nodes.push(
              <img key={`img-${key++}`} src={url} alt={alt} style={{ maxWidth: "100%", borderRadius: "12px", margin: "8px 0" }} />,
            )
          } else {
            // Unsupported format — render as link
            nodes.push(
              <a key={`a-${key++}`} href={url} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.accent, textDecoration: "underline" }}>
                {alt || url}
              </a>,
            )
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

    // [text](url) — markdown link (but not image)
    if (cursor === nextLink && cursor !== nextImgLink) {
      const labelEnd = text.indexOf("]", cursor + 1)
      if (labelEnd !== -1 && text[labelEnd + 1] === "(") {
        const urlEnd = text.indexOf(")", labelEnd + 2)
        if (urlEnd !== -1) {
          const label = text.slice(cursor + 1, labelEnd)
          const url = text.slice(labelEnd + 2, urlEnd)
          nodes.push(
            <a key={`a-${key++}`} href={url} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.accent, textDecoration: "underline" }}>
              {label}
            </a>,
          )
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
      if (!isDouble && /\s/.test(expr)) {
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

function isVideoUrl(url: string): boolean {
  return VIDEO_EXTENSIONS.test(url)
}

function isImageUrl(url: string): boolean {
  return IMAGE_EXTENSIONS.test(url)
}

/** Formats browsers can't render as <img> */
const UNSUPPORTED_EXTENSIONS = /\.(djvu|pdf|doc|docx|ppt|pptx|xls|xlsx|tiff?)(\?|$)/i
function isBrowserDisplayable(url: string): boolean {
  return !UNSUPPORTED_EXTENSIONS.test(url)
}

function isRawMediaUrl(line: string): { type: "image" | "video"; url: string } | null {
  const trimmed = line.trim()
  // Standalone URL lines (with or without "Video:" / "Image:" prefix)
  const prefixMatch = trimmed.match(/^(?:Video|Image|Animation):\s*(https?:\/\/.+)$/i)
  const url = prefixMatch ? prefixMatch[1] : (trimmed.startsWith("http") ? trimmed : null)
  if (!url) return null
  if (isVideoUrl(url)) return { type: "video", url }
  if (isImageUrl(url)) return { type: "image", url }
  return null
}

function isTableLine(line: string): boolean {
  return line.includes("|") && line.trim().startsWith("|")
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

export function Markdownish({ content, variant = "view" }: { content: string; variant?: Variant }) {
  const COLORS = useThemeColors()
  const VARIANT_STYLES = useMemo(() => getVariantStyles(COLORS), [COLORS])
  const styles = VARIANT_STYLES[variant]
  const lines = content.split("\n")
  const elements: React.ReactNode[] = []

  let tableRows: string[][] = []
  let inTable = false

  const flushTable = () => {
    if (tableRows.length < 2) return
    const headers = tableRows[0]
    const body = tableRows.slice(2)

    elements.push(
      <div
        key={`tbl-${elements.length}`}
        style={{ overflowX: "auto", margin: variant === "card" ? "8px 0" : "10px 0" }}
      >
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FONTS.sans, fontSize: styles.table.fontSize }}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  style={{
                    textAlign: "left",
                    padding: variant === "card" ? "4px 8px" : "6px 10px",
                    borderBottom: `1px solid ${COLORS.borderLight}`,
                    color: COLORS.textSecondary,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  <InlineRich text={h.trim()} variant={variant} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    style={{
                      padding: variant === "card" ? "4px 8px" : "5px 10px",
                      borderBottom: `1px solid ${COLORS.border}`,
                      color: COLORS.textMuted,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <InlineRich text={cell.trim()} variant={variant} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    )

    tableRows = []
    inTable = false
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    // End table if needed
    if (inTable && !isTableLine(line)) flushTable()

    // Markdown image on its own line: ![alt](url)
    const imgLineMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgLineMatch) {
      const alt = imgLineMatch[1]
      const url = imgLineMatch[2]
      if (isVideoUrl(url)) {
        elements.push(
          <video key={`media-${i}`} src={url} controls style={{ maxWidth: "100%", borderRadius: "12px", margin: "16px 0" }}>
            {alt}
          </video>,
        )
      } else if (isBrowserDisplayable(url)) {
        elements.push(
          <figure key={`media-${i}`} style={{ margin: "16px 0" }}>
            <img src={url} alt={alt} style={{ maxWidth: "100%", borderRadius: "12px" }} />
            {alt && <figcaption style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, marginTop: "6px", fontStyle: "italic" }}>{alt}</figcaption>}
          </figure>,
        )
      } else {
        // Unsupported format — render as link
        elements.push(
          <p key={`link-${i}`} style={{ margin: "12px 0" }}>
            <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.accent, textDecoration: "underline", fontFamily: FONTS.sans, fontSize: "15px" }}>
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
        elements.push(
          <video key={`media-${i}`} src={rawMedia.url} controls style={{ maxWidth: "100%", borderRadius: "12px", margin: "16px 0" }} />,
        )
      } else {
        elements.push(
          <img key={`media-${i}`} src={rawMedia.url} alt="" style={{ maxWidth: "100%", borderRadius: "12px", margin: "16px 0" }} />,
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
        elements.push(
          <CodeBlock
            key={`code-${i}`}
            code={collected.join("\n")}
            language={lang}
            variant={variant}
            COLORS={COLORS}
          />,
        )
        continue
      }
    }

    // Tables
    if (isTableLine(line)) {
      tableRows.push(line.split("|").filter((c) => c.trim() !== ""))
      if (!inTable) inTable = true
      continue
    }

    if (trimmed === "") continue
    if (/^•\s*$/.test(trimmed)) continue

    /* ── Blockquote (textbook: styled sidebar; others: simple) ── */
    if (trimmed.startsWith("> ")) {
      const quoteText = trimmed.replace(/^>\s*/, "")
      const isDefinition = quoteText.startsWith("**Definition") || quoteText.startsWith("**definition")
      if (variant === "textbook" && isDefinition) {
        elements.push(
          <div
            key={`def-${i}`}
            style={{
              margin: "24px 0",
              padding: "20px 24px",
              background: COLORS.accentDim,
              borderLeft: `4px solid ${COLORS.accent}`,
              borderRadius: "0 10px 10px 0",
            }}
          >
            <p style={{ fontFamily: FONTS.sans, fontSize: "15.5px", color: COLORS.textPrimary, margin: 0, lineHeight: 1.7 }}>
              <InlineRich text={quoteText} variant={variant} />
            </p>
          </div>,
        )
      } else {
        elements.push(
          <blockquote
            key={`bq-${i}`}
            style={{
              margin: variant === "textbook" ? "20px 0" : "10px 0",
              padding: variant === "textbook" ? "12px 20px" : "8px 14px",
              borderLeft: `3px solid ${COLORS.accent}`,
              fontStyle: "italic",
              color: COLORS.textSecondary,
            }}
          >
            <p style={{ fontFamily: FONTS.sans, fontSize: styles.p.fontSize, color: COLORS.textSecondary, margin: 0, lineHeight: styles.p.lineHeight }}>
              <InlineRich text={quoteText} variant={variant} />
            </p>
          </blockquote>,
        )
      }
      continue
    }

    /* ── Headings: # / ## / ### ── */
    const isTextbook = variant === "textbook"
    const headingFont = isTextbook ? FONTS.serif : FONTS.sans

    if (trimmed.startsWith("# ") && !trimmed.startsWith("## ")) {
      elements.push(
        <h2
          key={i}
          style={{
            fontFamily: headingFont,
            fontSize: isTextbook ? "28px" : variant === "view" ? "24px" : styles.h2.fontSize,
            fontWeight: 700,
            color: COLORS.textPrimary,
            margin: isTextbook ? "48px 0 16px" : variant === "view" ? "32px 0 12px" : styles.h2.margin,
            lineHeight: 1.3,
          }}
        >
          <InlineRich text={trimmed.replace(/^#\s+/, "")} variant={variant} />
        </h2>,
      )
      continue
    }

    if (trimmed.startsWith("### ")) {
      elements.push(
        <h4
          key={i}
          style={{
            fontFamily: isTextbook ? FONTS.serif : FONTS.sans,
            fontSize: isTextbook ? "18px" : styles.h3.fontSize,
            fontWeight: 600,
            color: styles.h3.color,
            margin: styles.h3.margin,
            lineHeight: 1.35,
          }}
        >
          <InlineRich text={trimmed.replace(/^###\s+/, "")} variant={variant} />
        </h4>,
      )
      continue
    }

    if (trimmed.startsWith("## ")) {
      elements.push(
        <h3
          key={i}
          style={{
            fontFamily: headingFont,
            fontSize: styles.h2.fontSize,
            fontWeight: isTextbook ? 700 : 600,
            color: styles.h2.color,
            margin: styles.h2.margin,
            lineHeight: 1.35,
          }}
        >
          <InlineRich text={trimmed.replace(/^##\s+/, "")} variant={variant} />
        </h3>,
      )
      continue
    }

    const ordered = trimmed.match(/^(\d+)([.)])\s+(.+)$/)
    if (ordered) {
      const label = `${ordered[1]}${ordered[2]}`
      const text = ordered[3]
      elements.push(
        <div
          key={i}
          style={{
            display: "flex",
            gap: variant === "card" ? "6px" : "8px",
            margin: variant === "card" ? "2px 0" : "3px 0",
            paddingLeft: "4px",
          }}
        >
          <span
            style={{
              color: COLORS.textTertiary,
              fontSize: styles.bullet.fontSize,
              lineHeight: styles.bullet.lineHeight,
              flexShrink: 0,
              minWidth: "24px",
              textAlign: "right",
            }}
          >
            {label}
          </span>
          <span style={{ fontFamily: FONTS.sans, fontSize: styles.bullet.fontSize, color: styles.bullet.color, lineHeight: styles.bullet.lineHeight }}>
            <InlineRich text={text} variant={variant} />
          </span>
        </div>,
      )
      continue
    }

    /* ── Horizontal rule ── */
    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      elements.push(
        <hr
          key={i}
          style={{
            border: "none",
            borderTop: `1px solid ${COLORS.border}`,
            margin: variant === "view" ? "24px 0" : "12px 0",
          }}
        />,
      )
      continue
    }

    if (trimmed.startsWith("- ")) {
      elements.push(
        <div key={i} style={{ display: "flex", gap: variant === "card" ? "6px" : "8px", margin: variant === "card" ? "2px 0" : "4px 0", paddingLeft: "4px" }}>
          <span style={{ color: COLORS.textTertiary, fontSize: styles.bullet.fontSize, lineHeight: styles.bullet.lineHeight, flexShrink: 0 }}>
            •
          </span>
          <span style={{ fontFamily: FONTS.sans, fontSize: styles.bullet.fontSize, color: styles.bullet.color, lineHeight: styles.bullet.lineHeight }}>
            <InlineRich text={trimmed.replace(/^-\s+/, "")} variant={variant} />
          </span>
        </div>,
      )
      continue
    }

    if (trimmed.startsWith("• ")) {
      elements.push(
        <div key={i} style={{ display: "flex", gap: variant === "card" ? "6px" : "8px", margin: variant === "card" ? "2px 0" : "4px 0", paddingLeft: "4px" }}>
          <span style={{ color: COLORS.textTertiary, fontSize: styles.bullet.fontSize, lineHeight: styles.bullet.lineHeight, flexShrink: 0 }}>
            •
          </span>
          <span style={{ fontFamily: FONTS.sans, fontSize: styles.bullet.fontSize, color: styles.bullet.color, lineHeight: styles.bullet.lineHeight }}>
            <InlineRich text={trimmed.replace(/^•\s+/, "")} variant={variant} />
          </span>
        </div>,
      )
      continue
    }

    elements.push(
      <p
        key={i}
        style={{
          fontFamily: FONTS.sans,
          fontSize: styles.p.fontSize,
          color: styles.p.color,
          margin: styles.p.margin,
          lineHeight: styles.p.lineHeight,

        }}
      >
        <InlineRich text={line} variant={variant} />
      </p>,
    )
  }

  if (inTable) flushTable()
  return <>{elements}</>
}
