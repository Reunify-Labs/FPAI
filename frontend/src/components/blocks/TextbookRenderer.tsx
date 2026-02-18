"use client"

import React, { useMemo, useCallback, useState } from "react"
import type { Block, ContentNode, MediaItem } from "@/types/block"
import { adaptBlockToContentNodes } from "@/lib/blockContentAdapter"
import { extractMediaFromText } from "@/lib/mediaFromText"
import { Markdownish } from "@/components/ui/RichText"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  TextbookRenderer — "Digital Textbook" layout for main blocks
 *
 *  Layout:
 *  ┌──────────────────────────────────────────────┐
 *  │  # Big Title (serif, bold, large)            │
 *  │  Feb 17, 2026                                │
 *  │  Abstract paragraph...                       │
 *  │                                              │
 *  │  ┌─ Table of Contents ──────────────────┐    │
 *  │  │  Section A: Title                    │    │
 *  │  │  Section B: Title                    │    │
 *  │  │  Section C: Title                    │    │
 *  │  └──────────────────────────────────────┘    │
 *  │                                              │
 *  │  ═══ Section A: Title ═══                    │
 *  │  Paragraphs, media, tables, math, code...    │
 *  │                                              │
 *  │  ═══ Section B: Title ═══                    │
 *  │  ...                                         │
 *  │                                              │
 *  │  ═══ Conclusion ═══                          │
 *  │  Narrative summary of key takeaways          │
 *  └──────────────────────────────────────────────┘
 * ═══════════════════════════════════════════════════════════ */

interface TextbookRendererProps {
    block: Block
    childBlocks?: Block[]
    onNavigateToChild?: (blockId: string) => void
}

/* ── Section parsing patterns ── */
const SECTION_HEADING_RE = /^##\s+Section\s+([A-Z]):\s*(.+)$/i
const CONCLUSION_RE = /^##\s+(Conclusion|Summary|Key Takeaways|Wrapping Up|Recap)/i
const H1_TITLE_RE = /^#\s+(.+)$/
const GENERIC_H2_RE = /^##\s+(.+)$/

interface ParsedSection {
    type: "section" | "conclusion" | "preamble"
    label?: string          // "A", "B", "C" ...
    title?: string
    content: string
    id?: string             // anchor id for TOC scroll
}

interface ParsedContent {
    bookTitle: string | null
    abstract: string        // text before first ## heading
    sections: ParsedSection[]
}

/** Parse markdown content into structured textbook sections */
function parseTextbookContent(content: string): ParsedContent {
    const lines = content.split("\n")
    const result: ParsedContent = { bookTitle: null, abstract: "", sections: [] }
    let currentSection: ParsedSection | null = null
    let abstractLines: string[] = []
    let foundFirstSection = false
    let autoLabel = 0  // fallback for non-labeled ## headings

    function flush() {
        if (currentSection && currentSection.content.trim()) {
            result.sections.push({ ...currentSection, content: currentSection.content.trim() })
        }
    }

    for (const line of lines) {
        const trimmed = line.trim()

        // Extract H1 title (first one found)
        if (!result.bookTitle) {
            const titleMatch = trimmed.match(H1_TITLE_RE)
            if (titleMatch) {
                result.bookTitle = titleMatch[1]
                continue
            }
        }

        // Check for conclusion heading
        if (CONCLUSION_RE.test(trimmed)) {
            flush()
            currentSection = {
                type: "conclusion",
                title: trimmed.replace(/^##\s+/, ""),
                content: "",
                id: "conclusion",
            }
            foundFirstSection = true
            continue
        }

        // Check for labeled section (## Section A: Title)
        const sectionMatch = trimmed.match(SECTION_HEADING_RE)
        if (sectionMatch) {
            flush()
            const label = sectionMatch[1].toUpperCase()
            const title = sectionMatch[2].trim()
            currentSection = {
                type: "section",
                label,
                title,
                content: "",
                id: `section-${label.toLowerCase()}`,
            }
            foundFirstSection = true
            continue
        }

        // Check for generic ## heading (fallback: assign letter automatically)
        const genericH2 = trimmed.match(GENERIC_H2_RE)
        if (genericH2 && !result.bookTitle?.includes(genericH2[1])) {
            flush()
            const label = String.fromCharCode(65 + autoLabel) // A, B, C...
            autoLabel++
            currentSection = {
                type: "section",
                label,
                title: genericH2[1],
                content: "",
                id: `section-${label.toLowerCase()}`,
            }
            foundFirstSection = true
            continue
        }

        // Before first section → abstract/preamble
        if (!foundFirstSection) {
            abstractLines.push(line)
            continue
        }

        // If no section yet after first heading (shouldn't happen), create preamble
        if (!currentSection) {
            currentSection = { type: "preamble", content: "" }
        }

        currentSection.content += line + "\n"
    }

    flush()
    result.abstract = abstractLines.join("\n").trim()
    return result
}

/* ═══════════════════════════════════════════════════════════
 *  Sub-components
 * ═══════════════════════════════════════════════════════════ */

/** Format current date as "Feb 17, 2026" */
function formatDate(): string {
    const now = new Date()
    return now.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    })
}

/** Floating side panel TOC — collapsed: 3 lines, expanded: section list */
function FloatingTOCPanel({
    sections,
}: {
    sections: ParsedSection[]
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const [isOpen, setIsOpen] = useState(false)

    const tocItems = sections.filter((s) => s.type === "section" || s.type === "conclusion")
    if (tocItems.length < 2) return null

    const handleNavigate = (id: string) => {
        const el = document.getElementById(id)
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        setIsOpen(false)
    }

    return (
        <div
            style={{
                position: "sticky",
                top: "120px",
                float: "right",
                marginRight: "-56px",
                zIndex: 50,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
            }}
        >
            {/* Collapsed: 3 horizontal lines button */}
            <button
                onClick={() => setIsOpen(!isOpen)}
                aria-label={isOpen ? "Close table of contents" : "Open table of contents"}
                style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: "10px 8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    alignItems: "flex-end",
                    transition: "opacity 0.2s ease",
                    opacity: isOpen ? 0.5 : 0.7,
                }}
                onMouseOver={(e) => { e.currentTarget.style.opacity = "1" }}
                onMouseOut={(e) => { e.currentTarget.style.opacity = isOpen ? "0.5" : "0.7" }}
            >
                <div style={{ width: "24px", height: "2px", background: COLORS.textSecondary, borderRadius: "1px", transition: "all 0.2s ease" }} />
                <div style={{ width: "20px", height: "2px", background: COLORS.textTertiary, borderRadius: "1px", transition: "all 0.2s ease" }} />
                <div style={{ width: "16px", height: "2px", background: COLORS.textTertiary, borderRadius: "1px", transition: "all 0.2s ease" }} />
            </button>

            {/* Expanded: section list popup */}
            <div
                style={{
                    overflow: "hidden",
                    maxHeight: isOpen ? "500px" : "0",
                    opacity: isOpen ? 1 : 0,
                    transition: "max-height 0.3s ease, opacity 0.2s ease",
                    marginTop: "8px",
                }}
            >
                <div
                    style={{
                        padding: "16px 20px",
                        background: isDark ? "rgba(30,30,30,0.95)" : "rgba(255,255,255,0.95)",
                        border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`,
                        borderRadius: "14px",
                        backdropFilter: "blur(12px)",
                        minWidth: "220px",
                        maxWidth: "280px",
                        boxShadow: isDark
                            ? "0 8px 32px rgba(0,0,0,0.4)"
                            : "0 8px 32px rgba(0,0,0,0.12)",
                    }}
                >
                    {tocItems.map((s) => (
                        <button
                            key={s.id}
                            onClick={() => s.id && handleNavigate(s.id)}
                            style={{
                                display: "block",
                                width: "100%",
                                textAlign: "left",
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                padding: "8px 4px",
                                fontFamily: FONTS.sans,
                                fontSize: "14px",
                                color: COLORS.textSecondary,
                                lineHeight: 1.4,
                                borderRadius: "6px",
                                transition: "all 0.15s ease",
                            }}
                            onMouseOver={(e) => {
                                e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"
                                e.currentTarget.style.color = COLORS.accent
                            }}
                            onMouseOut={(e) => {
                                e.currentTarget.style.background = "none"
                                e.currentTarget.style.color = COLORS.textSecondary
                            }}
                        >
                            {s.label && (
                                <span style={{ fontWeight: 700, color: COLORS.accent, marginRight: "6px" }}>
                                    {s.label}.
                                </span>
                            )}
                            <span>{s.title}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    )
}

/** Table of Contents */
function TableOfContents({
    sections,
}: {
    sections: ParsedSection[]
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()

    const tocItems = sections.filter((s) => s.type === "section" || s.type === "conclusion")

    if (tocItems.length < 2) return null

    const handleClick = useCallback((id: string) => {
        const el = document.getElementById(id)
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
    }, [])

    return (
        <nav
            style={{
                margin: "32px 0 48px",
                padding: "24px 28px",
                background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
                border: `1px solid ${COLORS.border}`,
                borderRadius: "14px",
            }}
        >
            <h3
                style={{
                    fontFamily: FONTS.serif,
                    fontSize: "18px",
                    fontWeight: 700,
                    color: COLORS.textPrimary,
                    margin: "0 0 16px",
                    lineHeight: 1.4,
                }}
            >
                Table of Contents
            </h3>
            <ul
                style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                }}
            >
                {tocItems.map((s) => (
                    <li key={s.id}>
                        <button
                            onClick={() => s.id && handleClick(s.id)}
                            style={{
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                padding: "6px 12px",
                                borderRadius: "8px",
                                textAlign: "left",
                                width: "100%",
                                fontFamily: FONTS.sans,
                                fontSize: "15px",
                                color: COLORS.textSecondary,
                                lineHeight: 1.5,
                                transition: "all 0.15s ease",
                            }}
                            onMouseOver={(e) => {
                                e.currentTarget.style.background = isDark
                                    ? "rgba(255,255,255,0.05)"
                                    : "rgba(0,0,0,0.04)"
                                e.currentTarget.style.color = COLORS.textPrimary
                            }}
                            onMouseOut={(e) => {
                                e.currentTarget.style.background = "none"
                                e.currentTarget.style.color = COLORS.textSecondary
                            }}
                        >
                            {s.label && (
                                <span
                                    style={{
                                        fontWeight: 700,
                                        color: COLORS.accent,
                                        marginRight: "8px",
                                    }}
                                >
                                    {s.label}.
                                </span>
                            )}
                            {s.title}
                        </button>
                    </li>
                ))}
            </ul>
        </nav>
    )
}

/** Section block with label badge and generous spacing */
function SectionBlock({
    section,
    media,
    sectionIndex,
    totalSections,
}: {
    section: ParsedSection
    media: MediaItem[]
    sectionIndex: number
    totalSections: number
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const showDivider = sectionIndex < totalSections - 1

    return (
        <div id={section.id} style={{ marginBottom: showDivider ? "0" : "48px", scrollMarginTop: "24px" }}>
            {/* Section heading with label badge */}
            {section.title && (
                <div style={{ display: "flex", alignItems: "baseline", gap: "12px", margin: sectionIndex === 0 ? "0 0 20px" : "8px 0 20px" }}>
                    {/* Section letter badge */}
                    {section.label && (
                        <span
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                background: isDark ? "rgba(196,117,0,0.12)" : "rgba(196,117,0,0.08)",
                                border: `1px solid ${isDark ? "rgba(196,117,0,0.25)" : "rgba(196,117,0,0.2)"}`,
                                fontFamily: FONTS.serif,
                                fontSize: "15px",
                                fontWeight: 700,
                                color: COLORS.accent,
                                flexShrink: 0,
                            }}
                        >
                            {section.label}
                        </span>
                    )}
                    <h2
                        style={{
                            fontFamily: FONTS.serif,
                            fontSize: "26px",
                            fontWeight: 700,
                            color: COLORS.textPrimary,
                            margin: 0,
                            lineHeight: 1.35,
                            letterSpacing: "-0.01em",
                        }}
                    >
                        {section.title}
                    </h2>
                </div>
            )}

            {/* Section content */}
            <div style={{ maxWidth: "100%" }}>
                <Markdownish content={section.content} variant="textbook" />
            </div>

            {/* Media for this section */}
            {media.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", margin: "24px 0" }}>
                    {media.map((item) => (
                        <MediaPlaceholder key={item.id} item={item} />
                    ))}
                </div>
            )}

            {/* Section divider */}
            {showDivider && (
                <div
                    style={{
                        margin: "56px 0",
                        display: "flex",
                        alignItems: "center",
                        gap: "16px",
                    }}
                    aria-hidden
                >
                    <div style={{ flex: 1, height: "1px", background: COLORS.border }} />
                    <span
                        style={{
                            fontFamily: FONTS.serif,
                            fontSize: "14px",
                            color: COLORS.textTertiary,
                            fontStyle: "italic",
                            letterSpacing: "0.04em",
                        }}
                    >
                        ◆
                    </span>
                    <div style={{ flex: 1, height: "1px", background: COLORS.border }} />
                </div>
            )}
        </div>
    )
}

/** Conclusion block with distinct background */
function ConclusionBlock({ section }: { section: ParsedSection }) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()

    return (
        <div
            id={section.id}
            style={{
                margin: "48px 0 24px",
                padding: "32px 36px",
                background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                border: `1px solid ${COLORS.border}`,
                borderRadius: "16px",
                position: "relative",
                scrollMarginTop: "24px",
            }}
        >
            {/* Subtle top accent */}
            <div
                style={{
                    position: "absolute",
                    top: 0,
                    left: "32px",
                    right: "32px",
                    height: "3px",
                    background: `linear-gradient(90deg, ${COLORS.accent}, transparent)`,
                    borderRadius: "0 0 3px 3px",
                }}
                aria-hidden
            />

            <h3
                style={{
                    fontFamily: FONTS.serif,
                    fontSize: "22px",
                    fontWeight: 700,
                    color: COLORS.textPrimary,
                    margin: "0 0 16px",
                    lineHeight: 1.35,
                }}
            >
                {section.title || "Key Takeaways"}
            </h3>

            <div>
                <Markdownish content={section.content} variant="textbook" />
            </div>
        </div>
    )
}

/* ═══════════════════════════════════════════════════════════
 *  Main TextbookRenderer
 * ═══════════════════════════════════════════════════════════ */

export function TextbookRenderer({ block, childBlocks = [], onNavigateToChild }: TextbookRendererProps) {
    const COLORS = useThemeColors()

    /* Parse content into structured sections */
    const parsed = useMemo(() => {
        const raw = block.content?.trim() || ""
        return parseTextbookContent(raw)
    }, [block.content])

    /* Extract media from block content and block.media */
    const { extractedMedia, blockMedia } = useMemo(() => {
        const { media: extracted } = extractMediaFromText(block.content || "", { maxItems: 12 })
        const blockM = block.media ?? []
        return { extractedMedia: extracted, blockMedia: blockM }
    }, [block.content, block.media])

    /* Combine all media */
    const allMedia = useMemo(() => {
        const seen = new Set<string>()
        const combined: MediaItem[] = []
        for (const item of [...blockMedia, ...extractedMedia]) {
            const key = item.source?.trim() || item.id
            if (key && !seen.has(key)) {
                seen.add(key)
                combined.push(item)
            }
        }
        return combined
    }, [blockMedia, extractedMedia])

    /* Distribute media across sections */
    const contentSections = parsed.sections.filter((s) => s.type === "section")
    const conclusionSection = parsed.sections.find((s) => s.type === "conclusion")

    const sectionMedia = useMemo(() => {
        const result: MediaItem[][] = contentSections.map(() => [])
        let mediaIdx = 0
        for (let i = 0; i < contentSections.length && mediaIdx < allMedia.length; i++) {
            result[i].push(allMedia[mediaIdx++])
        }
        // Remaining media goes to last section
        while (mediaIdx < allMedia.length) {
            const lastIdx = Math.max(0, result.length - 1)
            if (result[lastIdx]) result[lastIdx].push(allMedia[mediaIdx])
            mediaIdx++
        }
        return result
    }, [contentSections, allMedia])

    /* Determine title: from parsed H1, block.title, or fallback */
    const displayTitle = parsed.bookTitle || block.title || "Untitled"
    const hasSections = contentSections.length > 0 || conclusionSection

    return (
        <article
            style={{
                fontFamily: FONTS.sans,
                color: COLORS.textPrimary,
                lineHeight: 1.75,
            }}
        >
            {/* ── Floating Side Panel TOC ── */}
            {hasSections && (
                <FloatingTOCPanel sections={parsed.sections} />
            )}

            {/* ── Big Book Title ── */}
            <h1
                style={{
                    fontFamily: FONTS.serif,
                    fontSize: "40px",
                    fontWeight: 800,
                    color: COLORS.textPrimary,
                    margin: "0 0 8px",
                    lineHeight: 1.2,
                    letterSpacing: "-0.02em",
                }}
            >
                {displayTitle}
            </h1>

            {/* ── Date line ── */}
            <p
                style={{
                    fontFamily: FONTS.sans,
                    fontSize: "14px",
                    color: COLORS.textTertiary,
                    margin: "0 0 24px",
                    lineHeight: 1.5,
                }}
            >
                {formatDate()}
            </p>

            {/* ── Abstract / Preamble ── */}
            {parsed.abstract && (
                <div style={{ marginBottom: "8px" }}>
                    <Markdownish content={parsed.abstract} variant="textbook" />
                </div>
            )}

            {/* ── Table of Contents ── */}
            {hasSections && (
                <TableOfContents sections={parsed.sections} />
            )}

            {/* ── Content Sections ── */}
            {hasSections ? (
                contentSections.map((section, i) => (
                    <SectionBlock
                        key={`section-${i}`}
                        section={section}
                        media={sectionMedia[i] || []}
                        sectionIndex={i}
                        totalSections={contentSections.length}
                    />
                ))
            ) : (
                /* Fallback: render entire content as textbook-styled markdown */
                <div style={{ marginBottom: "32px" }}>
                    <Markdownish content={block.content || ""} variant="textbook" />
                    {allMedia.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "16px", margin: "24px 0" }}>
                            {allMedia.map((item) => (
                                <MediaPlaceholder key={item.id} item={item} />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── Conclusion ── */}
            {conclusionSection && (
                <ConclusionBlock section={conclusionSection} />
            )}
        </article>
    )
}
