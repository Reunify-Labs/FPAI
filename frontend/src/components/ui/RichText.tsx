"use client"

import React, { useMemo } from "react"
import katex from "katex"
import { FONTS } from "@/lib/constants"
import { useThemeColors, type ThemeColors } from "@/context/ThemeContext"

type Variant = "view" | "card" | "chat"

type VariantStyle = {
  h2: { fontSize: string; margin: string; color: string }
  h3: { fontSize: string; margin: string; color: string }
  p: { fontSize: string; margin: string; color: string; lineHeight: number }
  bullet: { fontSize: string; color: string; lineHeight: string }
  table: { fontSize: string }
  code: { fontSize: string }
  math: { margin: string }
}

function getVariantStyles(C: ThemeColors): Record<Variant, VariantStyle> {
  return {
    view: {
      h2: { fontSize: "20px", margin: "28px 0 10px", color: C.textPrimary },
      h3: { fontSize: "16px", margin: "22px 0 8px", color: C.textPrimary },
      p: { fontSize: "15px", margin: "8px 0", color: C.textPrimary, lineHeight: 1.75 },
      bullet: { fontSize: "15px", color: C.textPrimary, lineHeight: "24px" },
      table: { fontSize: "14px" },
      code: { fontSize: "13px" },
      math: { margin: "14px 0" },
    },
    card: {
      h2: { fontSize: "13px", margin: "12px 0 4px", color: C.textPrimary },
      h3: { fontSize: "12px", margin: "10px 0 3px", color: C.textSecondary },
      p: { fontSize: "12px", margin: "4px 0", color: C.textMuted, lineHeight: 1.65 },
      bullet: { fontSize: "12px", color: C.textMuted, lineHeight: "18px" },
      table: { fontSize: "11px" },
      code: { fontSize: "11px" },
      math: { margin: "8px 0" },
    },
    chat: {
      h2: { fontSize: "16px", margin: "16px 0 6px", color: C.textPrimary },
      h3: { fontSize: "14px", margin: "12px 0 4px", color: C.textSecondary },
      p: { fontSize: "15px", margin: "6px 0", color: C.textPrimary, lineHeight: 1.65 },
      bullet: { fontSize: "15px", color: C.textPrimary, lineHeight: "24px" },
      table: { fontSize: "13px" },
      code: { fontSize: "13px" },
      math: { margin: "10px 0" },
    },
  }
}

function renderKatex(tex: string, displayMode: boolean): string | null {
  const input = tex.trim()
  if (!input) return null

  try {
    return katex.renderToString(input, {
      throwOnError: false,
      displayMode,
      strict: "ignore",
      output: "html",
    })
  } catch {
    return null
  }
}

function KatexMath({ tex, displayMode, fallbackColor }: { tex: string; displayMode: boolean; fallbackColor: string }) {
  const html = useMemo(() => renderKatex(tex, displayMode), [tex, displayMode])
  if (!html) {
    return (
      <code
        style={{
          fontFamily: "monospace",
          fontSize: "12px",
          background: "rgba(128,128,128,0.12)",
          padding: "1px 5px",
          borderRadius: "3px",
          color: fallbackColor,
        }}
      >
        {tex}
      </code>
    )
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />
}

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

    const next = Math.min(nextCode, nextBold, nextTexParen, nextDollar)
    if (!Number.isFinite(next)) {
      const rest = text.slice(cursor)
      if (rest) nodes.push(<span key={`t-${key++}`}>{rest}</span>)
      break
    }

    if (next > cursor) {
      nodes.push(<span key={`t-${key++}`}>{text.slice(cursor, next)}</span>)
      cursor = next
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
      nodes.push(<span key={`m-${key++}`}><KatexMath tex={expr} displayMode={false} fallbackColor={COLORS.textSecondary} /></span>)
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

      nodes.push(<span key={`m-${key++}`}><KatexMath tex={expr} displayMode={isDouble} fallbackColor={COLORS.textSecondary} /></span>)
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

    // Block math fences (support $$...$$ and \[...\])
    const singleLineMath = extractSingleLineBlockMath(trimmed)
    if (singleLineMath) {
      elements.push(
          <div key={`math-${i}`} style={{ overflowX: "auto", margin: styles.math.margin }}>
          <KatexMath tex={singleLineMath.expr} displayMode={true} fallbackColor={COLORS.textSecondary} />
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
              <KatexMath tex={collected.join("\n")} displayMode={true} fallbackColor={COLORS.textSecondary} />
            </div>,
          )
          continue
        }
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

    /* ── Headings: # / ## / ### ── */
    if (trimmed.startsWith("# ") && !trimmed.startsWith("## ")) {
      elements.push(
        <h2
          key={i}
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "view" ? "24px" : styles.h2.fontSize,
            fontWeight: 700,
            color: COLORS.textPrimary,
            margin: variant === "view" ? "32px 0 12px" : styles.h2.margin,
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
            fontFamily: FONTS.sans,
            fontSize: styles.h3.fontSize,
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
            fontFamily: FONTS.sans,
            fontSize: styles.h2.fontSize,
            fontWeight: 600,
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
