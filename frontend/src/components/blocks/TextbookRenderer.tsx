"use client"

import React, { useMemo } from "react"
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
 *  Philosophy: "The Anti-Bullet Point"
 *  Renders block content as a rich, editorial-quality textbook
 *  with structured chapters, generous whitespace, serif headings,
 *  and mixed-media content blocks.
 *
 *  Structure:
 *  ┌──────────────────────────────────────────────┐
 *  │  Editorial title (serif)                     │
 *  │  ┌─ Learning Objectives card ─────────────┐  │
 *  │  │  • Objective 1                         │  │
 *  │  │  • Objective 2                         │  │
 *  │  └────────────────────────────────────────┘  │
 *  │                                              │
 *  │  ═══ Chapter 1 ═══                           │
 *  │  Narrative paragraphs, media, math, code...  │
 *  │                                              │
 *  │  ═══ Chapter 2 ═══                           │
 *  │  ...                                         │
 *  │                                              │
 *  │  ┌─ Conclusion ──────────────────────────┐   │
 *  │  │  Narrative summary of key takeaways   │   │
 *  │  └───────────────────────────────────────┘   │
 *  └──────────────────────────────────────────────┘
 * ═══════════════════════════════════════════════════════════ */

interface TextbookRendererProps {
    block: Block
    childBlocks?: Block[]
    onNavigateToChild?: (blockId: string) => void
}

/* ── Section parsing patterns ── */
const LEARNING_OBJECTIVES_RE = /^##\s+(Learning Objectives|In this section|What you will learn)/i
const CONCLUSION_RE = /^##\s+(Conclusion|Summary|Key Takeaways|Wrapping Up|Recap)/i
const CHAPTER_HEADING_RE = /^##\s+(.+)$/

interface ParsedSection {
    type: "objectives" | "chapter" | "conclusion" | "preamble"
    title?: string
    content: string
}

/** Parse markdown content into structured textbook sections */
function parseTextbookSections(content: string): ParsedSection[] {
    const lines = content.split("\n")
    const sections: ParsedSection[] = []
    let currentSection: ParsedSection | null = null

    function flush() {
        if (currentSection && currentSection.content.trim()) {
            sections.push({ ...currentSection, content: currentSection.content.trim() })
        }
    }

    for (const line of lines) {
        const trimmed = line.trim()

        // Check for learning objectives heading
        if (LEARNING_OBJECTIVES_RE.test(trimmed)) {
            flush()
            currentSection = { type: "objectives", title: trimmed.replace(/^##\s+/, ""), content: "" }
            continue
        }

        // Check for conclusion heading
        if (CONCLUSION_RE.test(trimmed)) {
            flush()
            currentSection = { type: "conclusion", title: trimmed.replace(/^##\s+/, ""), content: "" }
            continue
        }

        // Check for chapter heading (## Something)
        const chapterMatch = trimmed.match(CHAPTER_HEADING_RE)
        if (chapterMatch) {
            flush()
            currentSection = { type: "chapter", title: chapterMatch[1], content: "" }
            continue
        }

        // If no section yet, this is preamble
        if (!currentSection) {
            currentSection = { type: "preamble", content: "" }
        }

        currentSection.content += line + "\n"
    }

    flush()
    return sections
}

/* ═══════════════════════════════════════════════════════════
 *  Sub-components
 * ═══════════════════════════════════════════════════════════ */

/** Learning Objectives card */
function LearningObjectivesCard({
    section,
}: {
    section: ParsedSection
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()

    return (
        <div
            style={{
                margin: "32px 0 48px",
                padding: "28px 32px",
                background: isDark ? "rgba(196,117,0,0.06)" : "rgba(196,117,0,0.05)",
                border: `1px solid ${isDark ? "rgba(196,117,0,0.15)" : "rgba(196,117,0,0.2)"}`,
                borderRadius: "14px",
            }}
        >
            <h3
                style={{
                    fontFamily: FONTS.serif,
                    fontSize: "18px",
                    fontWeight: 700,
                    color: COLORS.accent,
                    margin: "0 0 16px",
                    lineHeight: 1.4,
                }}
            >
                In this section, you will learn:
            </h3>
            <div style={{ paddingLeft: "4px" }}>
                <Markdownish content={section.content} variant="textbook" />
            </div>
        </div>
    )
}

/** Chapter block with generous spacing */
function ChapterBlock({
    section,
    media,
    chapterIndex,
    totalChapters,
}: {
    section: ParsedSection
    media: MediaItem[]
    chapterIndex: number
    totalChapters: number
}) {
    const COLORS = useThemeColors()
    const showDivider = chapterIndex < totalChapters - 1

    return (
        <div style={{ marginBottom: showDivider ? "0" : "48px" }}>
            {/* Chapter heading */}
            {section.title && (
                <h2
                    style={{
                        fontFamily: FONTS.serif,
                        fontSize: "26px",
                        fontWeight: 700,
                        color: COLORS.textPrimary,
                        margin: chapterIndex === 0 ? "0 0 20px" : "8px 0 20px",
                        lineHeight: 1.35,
                        letterSpacing: "-0.01em",
                    }}
                >
                    {section.title}
                </h2>
            )}

            {/* Chapter content */}
            <div style={{ maxWidth: "100%" }}>
                <Markdownish content={section.content} variant="textbook" />
            </div>

            {/* Media for this chapter */}
            {media.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", margin: "24px 0" }}>
                    {media.map((item) => (
                        <MediaPlaceholder key={item.id} item={item} />
                    ))}
                </div>
            )}

            {/* Chapter divider */}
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
            style={{
                margin: "48px 0 24px",
                padding: "32px 36px",
                background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                border: `1px solid ${COLORS.border}`,
                borderRadius: "16px",
                position: "relative",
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
    const sections = useMemo(() => {
        const raw = block.content?.trim() || ""
        return parseTextbookSections(raw)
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

    /* Distribute media across chapters (roughly: first media to first chapter, etc.) */
    const chapters = sections.filter((s) => s.type === "chapter")
    const objectivesSection = sections.find((s) => s.type === "objectives")
    const conclusionSection = sections.find((s) => s.type === "conclusion")
    const preambleSections = sections.filter((s) => s.type === "preamble")

    /* Distribute media: animation/video media → spread across chapters; images → specific chapters */
    const chapterMedia = useMemo(() => {
        const result: MediaItem[][] = chapters.map(() => [])
        let mediaIdx = 0
        for (let i = 0; i < chapters.length && mediaIdx < allMedia.length; i++) {
            result[i].push(allMedia[mediaIdx++])
        }
        // Remaining media goes to last chapter
        while (mediaIdx < allMedia.length) {
            const lastIdx = Math.max(0, result.length - 1)
            if (result[lastIdx]) result[lastIdx].push(allMedia[mediaIdx])
            mediaIdx++
        }
        return result
    }, [chapters, allMedia])

    /* If no structured sections were found, render the whole content as a single "chapter" */
    const hasSections = chapters.length > 0 || objectivesSection || conclusionSection

    return (
        <article
            style={{
                fontFamily: FONTS.sans,
                color: COLORS.textPrimary,
                lineHeight: 1.75,
            }}
        >
            {/* Editorial title */}
            <h1
                style={{
                    fontFamily: FONTS.serif,
                    fontSize: "32px",
                    fontWeight: 700,
                    color: COLORS.textPrimary,
                    margin: "0 0 8px",
                    lineHeight: 1.3,
                    letterSpacing: "-0.015em",
                }}
            >
                {block.title}
            </h1>

            {/* Subtitle/summary */}
            {block.summary && (
                <p
                    style={{
                        fontFamily: FONTS.sans,
                        fontSize: "15px",
                        color: COLORS.textMuted,
                        margin: "0 0 24px",
                        lineHeight: 1.6,
                        fontStyle: "italic",
                    }}
                >
                    {block.summary}
                </p>
            )}

            {/* Learning Objectives */}
            {objectivesSection && (
                <LearningObjectivesCard section={objectivesSection} />
            )}

            {/* Preamble content (text before the first ## heading) */}
            {preambleSections.map((section, i) => (
                <div key={`preamble-${i}`} style={{ marginBottom: "32px" }}>
                    <Markdownish content={section.content} variant="textbook" />
                </div>
            ))}

            {/* Chapters */}
            {hasSections ? (
                chapters.map((section, i) => (
                    <ChapterBlock
                        key={`chapter-${i}`}
                        section={section}
                        media={chapterMedia[i] || []}
                        chapterIndex={i}
                        totalChapters={chapters.length}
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

            {/* Conclusion */}
            {conclusionSection && (
                <ConclusionBlock section={conclusionSection} />
            )}

            {/* If no conclusion section was found, render remaining block media */}
            {!conclusionSection && !hasSections && allMedia.length === 0 && blockMedia.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", margin: "24px 0" }}>
                    {blockMedia.map((item) => (
                        <MediaPlaceholder key={item.id} item={item} />
                    ))}
                </div>
            )}
        </article>
    )
}
