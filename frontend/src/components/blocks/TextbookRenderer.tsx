"use client"

import React, { useMemo, useCallback, useState, useRef, useEffect } from "react"
import type { Block, MediaItem } from "@/types/block"
import { extractMediaFromText } from "@/lib/mediaFromText"
import { Markdownish } from "@/components/ui/RichText"
import { MarkdownWithChildLinks } from "./BlockContentRenderer"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"
import { resolveBlockActions } from "@/lib/blockActionRegistry"
import type { BlockActionRequest } from "@/types/block-actions"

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
    onBlockAction?: (request: BlockActionRequest) => void
    /** When true, permanently highlight all child-linked text spans with clickable navigation */
    showChildHighlights?: boolean
    /** When set, show temporary highlight for this child only (e.g. when returning from child via Parent button) */
    temporaryHighlightChildId?: string
    /** When true, highlight is fading out before removal */
    temporaryHighlightFading?: boolean
    /** When true, show raw content (table syntax, latex) during stream; render fully when false (ChatGPT-style). */
    isStreaming?: boolean
}

/* ── Section parsing patterns ── */
const SECTION_HEADING_RE = /^##\s+Section\s+([A-Z]):\s*(.+)$/i
const CONCLUSION_RE = /^##\s+(Conclusion|Summary|Key Takeaways|Wrapping Up|Recap)/i
const H1_TITLE_RE = /^#\s+(.+)$/
const GENERIC_H2_RE = /^##\s+(.+)$/
const H3_SUBSECTION_RE = /^###\s+(.+)$/

export interface ParsedSubsection {
    title: string
    id: string
}

interface ParsedSection {
    type: "section" | "conclusion" | "preamble"
    label?: string          // "A", "B", "C" ...
    title?: string
    content: string
    id?: string             // anchor id for TOC scroll
    subsections?: ParsedSubsection[]
}

interface ParsedContent {
    bookTitle: string | null
    abstract: string        // text before first ## heading
    sections: ParsedSection[]
}


/** Parse markdown content into structured textbook sections */
export function parseTextbookContent(content: string): ParsedContent {
    const lines = content.split("\n")
    const result: ParsedContent = { bookTitle: null, abstract: "", sections: [] }
    let currentSection: ParsedSection | null = null
    const abstractLines: string[] = []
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

        // Check for ### subsection (only within a section)
        const h3Match = trimmed.match(H3_SUBSECTION_RE)
        if (h3Match && currentSection?.type === "section") {
            const subTitle = h3Match[1].trim()
            const subCount = (currentSection.subsections?.length ?? 0) + 1
            const subId = `${currentSection.id}-${subCount}`
            const subs = currentSection.subsections ?? []
            currentSection.subsections = [...subs, { title: subTitle, id: subId }]
            currentSection.content += line + "\n"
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

/** Flattened TOC item for sidebar: section (long bar) or subsection (short bar) */
export interface TocEntry {
    id: string
    title: string
    isSection: boolean
    /** For subsections: scroll to parent section if subsection id not in DOM */
    parentId?: string
}

/** Build flat TOC entries from parsed sections (for SessionFloatingTOC) */
export function buildTocEntries(sections: ParsedSection[], blockId: string): TocEntry[] {
    const entries: TocEntry[] = []
    for (const s of sections) {
        if (s.type !== "section" && s.type !== "conclusion") continue
        const scopeId = (s.id ? (blockId ? `${blockId}-${s.id}` : s.id) : "") as string
        if (s.type === "section" && s.title && scopeId) {
            entries.push({ id: scopeId, title: s.title, isSection: true })
            for (const sub of s.subsections ?? []) {
                const subScopeId = sub.id ? (blockId ? `${blockId}-${sub.id}` : sub.id) : ""
                if (subScopeId) entries.push({ id: subScopeId, title: sub.title, isSection: false, parentId: scopeId })
            }
        } else if (s.type === "conclusion" && s.title && scopeId) {
            entries.push({ id: scopeId, title: s.title, isSection: true })
        }
    }
    return entries
}

const TOC_BAR_HEIGHT = 3.5
const TOC_SECTION_WIDTH = 38
const TOC_SUBSECTION_WIDTH = 22
const TOC_BAR_GAP = 12
const TOC_STRIP_WIDTH = 56

/** Resolve the DOM element whose position represents the TOC entry's heading.
 *  For subsections the wrapper div may be offset from the heading due to margin
 *  collapsing, so we find the first h2/h3/h4 inside the wrapper instead. */
export function resolveEntryElement(entry: TocEntry): HTMLElement | null {
    const el = document.getElementById(entry.id)
    if (!el) return entry.parentId ? document.getElementById(entry.parentId) : null
    if (!entry.isSection) {
        const heading = el.querySelector("h2, h3, h4") as HTMLElement | null
        if (heading) return heading
    }
    return el
}

/** Scroll main content to a TOC entry (section or subsection). */
function scrollContentToEntry(entry: TocEntry, contentScrollRef?: React.RefObject<HTMLDivElement | null>) {
    const contentContainer = contentScrollRef?.current
    const el = resolveEntryElement(entry)
    if (el && contentContainer) {
        const contRect = contentContainer.getBoundingClientRect()
        const elRect = el.getBoundingClientRect()
        const elTopInContent = elRect.top - contRect.top + contentContainer.scrollTop
        contentContainer.scrollTo({ top: Math.max(0, elTopInContent - 24), behavior: "smooth" })
    } else if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
}

/** Session-level floating TOC: edge-mounted iOS picker bar indicator — Jony Ive neumorphic design */
export const SessionFloatingTOC = React.memo(function SessionFloatingTOC(props: {
    blockId: string
    entries: TocEntry[]
    activeEntryId?: string | null
    contentScrollRef?: React.RefObject<HTMLDivElement | null>
}) {
    const { entries, activeEntryId, contentScrollRef } = props
    const isDark = useIsDark()
    const exp1 = useExp1()
    const [fractionalIndex, setFractionalIndex] = useState(0)
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
    const [isHoveringStrip, setIsHoveringStrip] = useState(false)
    const rafRef = useRef<number>(0)
    const wheelAccRef = useRef(0)
    const [clickedIdx, setClickedIdx] = useState<number | null>(null)
    const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    /* Compute fractional index from main content scroll position */
    useEffect(() => {
        const container = contentScrollRef?.current
        if (!container || entries.length < 2) return

        const computeFractional = () => {
            const positions: number[] = []
            const contRect = container.getBoundingClientRect()
            for (const entry of entries) {
                const el = resolveEntryElement(entry)
                if (el) {
                    const elRect = el.getBoundingClientRect()
                    let pos = elRect.top - contRect.top + container.scrollTop
                    /* Subsection headings have ~36px collapsed top margin —
                       pull their position up so they activate earlier, matching
                       the user's visual perception (same offset as SessionView). */
                    if (!entry.isSection) pos -= 40
                    positions.push(pos)
                } else {
                    positions.push(positions.length > 0 ? positions[positions.length - 1] : 0)
                }
            }

            /* ChatGPT-style: active = last heading that scrolled past the top area.
               Each entry owns the range from its heading to the next heading.
               Offset 80 = heading is "active" once it's in the upper visible area. */
            const refPoint = container.scrollTop + 80
            let activeIdx = 0
            for (let i = positions.length - 1; i >= 0; i--) {
                if (refPoint >= positions[i]) {
                    activeIdx = i
                    break
                }
            }
            setFractionalIndex(activeIdx)
        }

        const onScroll = () => {
            cancelAnimationFrame(rafRef.current)
            rafRef.current = requestAnimationFrame(computeFractional)
            /* Clear click lock after scroll animation settles */
            if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
            scrollTimeoutRef.current = setTimeout(() => setClickedIdx(null), 600)
        }

        computeFractional()
        container.addEventListener("scroll", onScroll, { passive: true })
        return () => {
            container.removeEventListener("scroll", onScroll)
            cancelAnimationFrame(rafRef.current)
            if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
        }
    }, [entries, contentScrollRef])

    const activeEntryIndex = useMemo(() => {
        if (!activeEntryId) return -1
        return entries.findIndex((entry) => entry.id === activeEntryId)
    }, [activeEntryId, entries])
    const visualFractionalIndex = clickedIdx !== null ? clickedIdx : activeEntryIndex >= 0 ? activeEntryIndex : fractionalIndex

    const handleBarClick = useCallback((entry: TocEntry, idx: number) => {
        setClickedIdx(idx)
        if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
        scrollContentToEntry(entry, contentScrollRef)
    }, [contentScrollRef])

    /* iOS picker wheel scroll: scroll on the strip itself spins through sections */
    const handleWheel = useCallback((e: React.WheelEvent) => {
        e.stopPropagation()
        wheelAccRef.current += e.deltaY
        const threshold = 50
        if (Math.abs(wheelAccRef.current) >= threshold) {
            const direction = wheelAccRef.current > 0 ? 1 : -1
            wheelAccRef.current = 0
            const currentIdx = clickedIdx !== null ? clickedIdx : Math.round(visualFractionalIndex)
            const nextIdx = Math.max(0, Math.min(entries.length - 1, currentIdx + direction))
            if (entries[nextIdx]) {
                setClickedIdx(nextIdx)
                if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current)
                scrollContentToEntry(entries[nextIdx], contentScrollRef)
            }
        }
    }, [visualFractionalIndex, clickedIdx, entries, contentScrollRef])

    if (entries.length < 2) return null

    const rowStep = TOC_BAR_HEIGHT + TOC_BAR_GAP
    /* Fixed visible window — iOS clock picker shows limited slots */
    const VISIBLE_SLOTS = 9
    const visibleHeight = VISIBLE_SLOTS * rowStep
    const padY = 16
    const containerHeight = visibleHeight + padY * 2

    /* Neumorphic background — frosted glass pill hugging right screen edge */
    const stripBg = isDark
        ? "rgba(255,255,255,0.04)"
        : "rgba(0,0,0,0.025)"
    const stripBorder = isDark
        ? "rgba(255,255,255,0.08)"
        : "rgba(0,0,0,0.06)"
    const stripShadow = isDark
        ? "0 0 0 0.5px rgba(255,255,255,0.06), 0 2px 12px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.04)"
        : "0 0 0 0.5px rgba(0,0,0,0.04), 0 2px 12px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.7)"

    /* Tooltip Y offset: hovered bar position relative to centered active */
    const hoveredYOffset = hoveredIdx !== null
        ? (hoveredIdx - visualFractionalIndex) * rowStep
        : 0

    return (
        <div
            onMouseEnter={() => setIsHoveringStrip(true)}
            onMouseLeave={() => { setIsHoveringStrip(false); setHoveredIdx(null) }}
            onWheel={handleWheel}
            style={{
                position: "fixed",
                right: 0,
                top: "50%",
                transform: "translateY(-50%)",
                zIndex: 100,
                width: TOC_STRIP_WIDTH,
                height: containerHeight,
                cursor: "pointer",
            }}
        >
            {/* Neumorphic frosted pill background — fades in on hover */}
            <div
                aria-hidden
                style={{
                    position: "absolute",
                    inset: `0 0 0 4px`,
                    borderRadius: exp1.active ? `${exp1.radiusSm} 0 0 ${exp1.radiusSm}` : "12px 0 0 12px",
                    background: stripBg,
                    border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : stripBorder}`,
                    borderRight: "none",
                    boxShadow: exp1.active ? exp1.shadow : stripShadow,
                    backdropFilter: exp1.active ? exp1.glass : "blur(16px)",
                    WebkitBackdropFilter: exp1.active ? exp1.glass : "blur(16px)",
                    opacity: isHoveringStrip ? 1 : 0,
                    transition: exp1.active ? `opacity 0.5s ${exp1.ease}` : "opacity 0.3s ease",
                    pointerEvents: "none",
                }}
            />

            {/* Active entry highlight band — always at vertical center (iOS picker: active = center) */}
            <div
                aria-hidden
                style={{
                    position: "absolute",
                    left: 4,
                    right: 0,
                    top: "50%",
                    transform: "translateY(-50%)",
                    height: rowStep,
                    borderRadius: "6px 0 0 6px",
                    background: isDark ? "rgba(196,117,0,0.10)" : "rgba(196,117,0,0.07)",
                    pointerEvents: "none",
                    opacity: isHoveringStrip ? 1 : 0.5,
                    transition: "opacity 0.3s ease",
                }}
            />

            {/* Hit-target layer: entries centered around active, clipped to visible window */}
            <div
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    overflow: "hidden",
                    zIndex: 2,
                }}
            >
                {entries.map((entry, idx) => {
                    const yOffset = (idx - visualFractionalIndex) * rowStep
                    return (
                        <div
                            key={`hit-${entry.id}`}
                            style={{
                                position: "absolute",
                                top: "50%",
                                left: 0,
                                right: 0,
                                height: rowStep,
                                transform: `translateY(${yOffset - rowStep / 2}px)`,
                                transition: "transform 0.4s cubic-bezier(0.23,1,0.32,1)",
                                cursor: "pointer",
                            }}
                            onClick={() => handleBarClick(entry, idx)}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            onMouseDown={(e) => e.preventDefault()}
                        />
                    )
                })}
            </div>

            {/* Visual bar layer with 3D perspective — bars centered around active entry */}
            <div
                style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: 0,
                    width: TOC_STRIP_WIDTH - 8,
                    overflow: "hidden",
                    pointerEvents: "none",
                }}
            >
                {entries.map((entry, idx) => {
                    const offset = idx - visualFractionalIndex
                    const absOffset = Math.abs(offset)
                    const isSection = entry.isSection
                    const barWidth = isSection ? TOC_SECTION_WIDTH : TOC_SUBSECTION_WIDTH

                    /* Position: offset from active entry (active = center) */
                    const yFromCenter = offset * rowStep

                    const isActive = absOffset < 0.5
                    const isHovered = hoveredIdx === idx

                    /* Opacity: non-hover shows dimmed bars (image 1); hover shows all bars evenly (image 2) */
                    const opacity = isActive
                        ? 1
                        : isHoveringStrip ? 0.55 : 0.3

                    /* Color: gold active, bright on hover, muted otherwise */
                    const barColor = isActive
                        ? "#C47500"
                        : isHovered
                            ? (isDark ? "rgba(255,255,255,0.75)" : "rgba(0,0,0,0.55)")
                            : isDark
                                ? "rgba(255,255,255,0.5)"
                                : "rgba(0,0,0,0.4)"

                    /* Hover: bar grows wider + thicker */
                    const hoverWidthBoost = isHovered ? 10 : 0
                    const hoverHeightBoost = isHovered ? 1.5 : 0

                    /* Active glow */
                    const barShadow = isActive
                        ? "0 0 8px rgba(196,117,0,0.5)"
                        : isHovered
                            ? (isDark ? "0 0 6px rgba(255,255,255,0.2)" : "0 0 6px rgba(0,0,0,0.12)")
                            : "none"

                    return (
                        <div
                            key={entry.id}
                            style={{
                                position: "absolute",
                                top: "50%",
                                right: 6,
                                height: TOC_BAR_HEIGHT + hoverHeightBoost,
                                width: barWidth + hoverWidthBoost,
                                borderRadius: 2,
                                background: barColor,
                                boxShadow: barShadow,
                                transform: `translateY(${yFromCenter - TOC_BAR_HEIGHT / 2}px)`,
                                transition: "transform 0.4s cubic-bezier(0.23,1,0.32,1), opacity 0.35s, width 0.2s ease, height 0.2s ease, background 0.25s, box-shadow 0.25s",
                                opacity,
                                transformOrigin: "center center",
                                willChange: "transform, opacity",
                            }}
                        />
                    )
                })}
            </div>

            {/* Neumorphic tooltip with depth + glow — rendered outside 3D context */}
            {hoveredIdx !== null && entries[hoveredIdx] && (
                <div
                    style={{
                        position: "absolute",
                        right: TOC_STRIP_WIDTH + 8,
                        top: "50%",
                        transform: `translateY(calc(-50% + ${hoveredYOffset}px))`,
                        whiteSpace: "nowrap",
                        fontFamily: FONTS.sans,
                        fontSize: 15,
                        lineHeight: 1.4,
                        fontWeight: entries[hoveredIdx].isSection ? 700 : 600,
                        letterSpacing: "-0.01em",
                        color: isDark ? "#fff" : "rgba(0,0,0,0.92)",
                        background: isDark
                            ? "linear-gradient(145deg, rgba(52,52,56,0.97), rgba(34,34,38,0.98))"
                            : "linear-gradient(145deg, rgba(255,255,255,0.99), rgba(242,242,245,0.97))",
                        backdropFilter: "blur(24px) saturate(1.6)",
                        WebkitBackdropFilter: "blur(24px) saturate(1.6)",
                        padding: "10px 20px",
                        borderRadius: 14,
                        border: isDark
                            ? "1px solid rgba(255,255,255,0.09)"
                            : "1px solid rgba(0,0,0,0.05)",
                        boxShadow: isDark
                            ? [
                                "0 10px 40px rgba(0,0,0,0.55)",
                                "0 2px 8px rgba(0,0,0,0.35)",
                                "inset 0 1px 0 rgba(255,255,255,0.1)",
                                "inset 0 -1px 0 rgba(0,0,0,0.25)",
                                "0 0 24px rgba(196,117,0,0.1)",
                            ].join(", ")
                            : [
                                "0 10px 40px rgba(0,0,0,0.1)",
                                "0 2px 8px rgba(0,0,0,0.05)",
                                "inset 0 1px 0 rgba(255,255,255,0.95)",
                                "inset 0 -1px 0 rgba(0,0,0,0.04)",
                                "0 0 24px rgba(196,117,0,0.06)",
                            ].join(", "),
                        textShadow: isDark
                            ? "0 0 16px rgba(255,255,255,0.12), 0 1px 2px rgba(0,0,0,0.5)"
                            : "0 0 12px rgba(0,0,0,0.04), 0 1px 1px rgba(0,0,0,0.06)",
                        pointerEvents: "none",
                        zIndex: 101,
                        transition: "transform 0.25s cubic-bezier(0.23,1,0.32,1)",
                    }}
                >
                    {entries[hoveredIdx].title}
                </div>
            )}
        </div>
    )
})

/** Table of Contents (inline, with subsections) */
function TableOfContents({
    sections,
    blockId,
}: {
    sections: ParsedSection[]
    blockId?: string
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const exp1 = useExp1()
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())

    const tocItems = sections.filter((s) => s.type === "section" || s.type === "conclusion")

    const handleClick = useCallback((id: string, parentId?: string) => {
        const el = document.getElementById(id) ?? (parentId ? document.getElementById(parentId) : null)
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
    }, [])

    const toggleExpanded = useCallback((id: string) => {
        setExpandedIds((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }, [])

    const scope = (id: string) => (blockId ? `${blockId}-${id}` : id)

    if (tocItems.length < 2) return null

    return (
        <nav
            style={{
                margin: "32px 0 48px",
                padding: "24px 28px",
                background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
                border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
                borderRadius: exp1.active ? exp1.radius : "14px",
                ...(exp1.active ? {
                    backdropFilter: exp1.glass,
                    WebkitBackdropFilter: exp1.glass,
                    boxShadow: exp1.shadow,
                } : {}),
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
                    gap: "4px",
                }}
            >
                {tocItems.map((s) => {
                    const hasSubsections = s.type === "section" && (s.subsections?.length ?? 0) > 0
                    const scopeId = s.id ? scope(s.id) : ""
                    const isExpanded = expandedIds.has(scopeId)

                    return (
                        <li key={s.id}>
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "4px",
                                }}
                            >
                                {hasSubsections && (
                                    <button
                                        type="button"
                                        onClick={() => scopeId && toggleExpanded(scopeId)}
                                        aria-expanded={isExpanded}
                                        aria-label={isExpanded ? "Collapse section" : "Expand section"}
                                        style={{
                                            background: "none",
                                            border: "none",
                                            cursor: "pointer",
                                            padding: "4px",
                                            borderRadius: "4px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: COLORS.textSecondary,
                                            transition: "transform 0.2s ease",
                                            transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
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
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="9 18 15 12 9 6" />
                                        </svg>
                                    </button>
                                )}
                                <button
                                    onClick={() => s.id && handleClick(scope(s.id!))}
                                    style={{
                                        background: "none",
                                        border: "none",
                                        cursor: "pointer",
                                        padding: "6px 12px",
                                        borderRadius: "8px",
                                        textAlign: "left",
                                        flex: 1,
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
                            </div>
                            {hasSubsections && isExpanded && (
                                <ul style={{ listStyle: "none", padding: "0 0 0 28px", margin: "2px 0 0", display: "flex", flexDirection: "column", gap: "2px" }}>
                                    {s.subsections!.map((sub) => (
                                        <li key={sub.id}>
                                            <button
                                                onClick={() => handleClick(scope(sub.id), scope(s.id!))}
                                                style={{
                                                    background: "none",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    padding: "4px 12px",
                                                    borderRadius: "6px",
                                                    textAlign: "left",
                                                    width: "100%",
                                                    fontFamily: FONTS.sans,
                                                    fontSize: "13px",
                                                    color: COLORS.textTertiary,
                                                    lineHeight: 1.4,
                                                    transition: "all 0.15s ease",
                                                }}
                                                onMouseOver={(e) => {
                                                    e.currentTarget.style.background = isDark
                                                        ? "rgba(255,255,255,0.04)"
                                                        : "rgba(0,0,0,0.03)"
                                                    e.currentTarget.style.color = COLORS.textSecondary
                                                }}
                                                onMouseOut={(e) => {
                                                    e.currentTarget.style.background = "none"
                                                    e.currentTarget.style.color = COLORS.textTertiary
                                                }}
                                            >
                                                {sub.title}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    )
                })}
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
    blockId,
    childBlocks = [],
    onNavigateToChild,
    onBlockAction,
    showChildHighlights = false,
    temporaryHighlightChildId,
    temporaryHighlightFading = false,
}: {
    section: ParsedSection
    media: MediaItem[]
    sectionIndex: number
    totalSections: number
    blockId?: string
    childBlocks?: Block[]
    onNavigateToChild?: (blockId: string) => void
    onBlockAction?: (request: BlockActionRequest) => void
    showChildHighlights?: boolean
    temporaryHighlightChildId?: string
    temporaryHighlightFading?: boolean
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const exp1 = useExp1()
    const showDivider = sectionIndex < totalSections - 1
    const scopeId = blockId && section.id ? `${blockId}-${section.id}` : section.id

    return (
        <div id={scopeId} style={{
            marginBottom: showDivider ? "0" : "48px",
            scrollMarginTop: "24px",
            ...(exp1.active ? {
                background: exp1.surfaceBg,
                borderRadius: exp1.radiusSm,
                padding: "4px 0",
                transition: exp1.transition,
            } : {}),
        }}>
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

            {/* Section content — split by ### to add subsection ids for TOC scroll; child highlights as clickable spans */}
            <div style={{ maxWidth: "100%" }}>
                {(() => {
                    const needsHighlight = (showChildHighlights || temporaryHighlightChildId != null) && childBlocks.length > 0
                    const hlProps = needsHighlight ? {
                        childBlocks,
                        onNavigateToChild,
                        temporaryHighlightChildId: showChildHighlights ? undefined : temporaryHighlightChildId,
                        temporaryHighlightFading: showChildHighlights ? false : temporaryHighlightFading,
                    } : null
                    const subs = section.subsections ?? []
                    if (subs.length === 0) {
                        return hlProps
                            ? <MarkdownWithChildLinks content={section.content} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} {...hlProps} />
                            : <Markdownish content={section.content} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} />
                    }
                    const parts = section.content.split(/(?=^###\s)/m)
                    const intro = parts[0]?.trim()
                    const elements: React.ReactNode[] = []
                    if (intro) {
                        elements.push(
                            hlProps
                                ? <MarkdownWithChildLinks key="intro" content={intro} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} {...hlProps} />
                                : <Markdownish key="intro" content={intro} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} />,
                        )
                    }
                    for (let i = 0; i < subs.length; i++) {
                        const sub = subs[i]
                        const subScopeId = blockId && sub.id ? `${blockId}-${sub.id}` : sub.id
                        const subContent = parts[i + 1]?.trim() ?? ""
                        elements.push(
                            <div key={sub.id} id={subScopeId} style={{ scrollMarginTop: "24px" }}>
                                {hlProps
                                    ? <MarkdownWithChildLinks content={subContent} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} {...hlProps} />
                                    : <Markdownish content={subContent} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} />}
                            </div>,
                        )
                    }
                    return <>{elements}</>
                })()}
                {media.length > 0 && (
                    <div style={{ marginTop: "20px", display: "flex", flexDirection: media.length === 2 ? "row" : "column", gap: "16px", flexWrap: "wrap" }}>
                        {media.map((item) => (
                            <div key={item.id} style={media.length === 2 ? { flex: "1 1 0%", minWidth: 0 } : undefined}>
                                <MediaPlaceholder
                                    item={item}
                                    onAnalyze={
                                        onBlockAction && blockId && item.type === "image"
                                            ? () => {
                                                const action = resolveBlockActions("image", { sourceBlockId: blockId }, {
                                                    src: item.source,
                                                    caption: item.label,
                                                }).find((descriptor) => descriptor.request.actionType === "analyze")
                                                if (!action) return
                                                onBlockAction({ ...action.request, sourceBlockId: blockId })
                                            }
                                            : undefined
                                    }
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>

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
function ConclusionBlock({
    section,
    media = [],
    blockId,
    childBlocks = [],
    onNavigateToChild,
    onBlockAction,
    showChildHighlights = false,
    temporaryHighlightChildId,
    temporaryHighlightFading = false,
}: {
    section: ParsedSection
    media?: MediaItem[]
    blockId?: string
    childBlocks?: Block[]
    onNavigateToChild?: (blockId: string) => void
    onBlockAction?: (request: BlockActionRequest) => void
    showChildHighlights?: boolean
    temporaryHighlightChildId?: string
    temporaryHighlightFading?: boolean
}) {
    const COLORS = useThemeColors()
    const isDark = useIsDark()
    const exp1 = useExp1()
    const scopeId = blockId && section.id ? `${blockId}-${section.id}` : section.id

    return (
        <div
            id={scopeId}
            style={{
                margin: "48px 0 24px",
                padding: "32px 36px",
                background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
                borderRadius: exp1.active ? exp1.radius : "16px",
                position: "relative",
                scrollMarginTop: "24px",
                ...(exp1.active ? {
                    backdropFilter: exp1.glass,
                    WebkitBackdropFilter: exp1.glass,
                    boxShadow: exp1.shadow,
                    transition: exp1.transition,
                } : {}),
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
                {(showChildHighlights || temporaryHighlightChildId != null) && childBlocks.length > 0
                    ? <MarkdownWithChildLinks
                        content={section.content} childBlocks={childBlocks} onNavigateToChild={onNavigateToChild} variant="textbook"
                        onBlockAction={onBlockAction}
                        sourceBlockId={blockId}
                        temporaryHighlightChildId={showChildHighlights ? undefined : temporaryHighlightChildId}
                        temporaryHighlightFading={showChildHighlights ? false : temporaryHighlightFading}
                      />
                    : <Markdownish content={section.content} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={blockId} />}
                {media.length > 0 && (
                    <div style={{ marginTop: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                        {media.map((item) => (
                            <MediaPlaceholder
                                key={item.id}
                                item={item}
                                onAnalyze={
                                    onBlockAction && blockId && item.type === "image"
                                        ? () => {
                                            const action = resolveBlockActions("image", { sourceBlockId: blockId }, {
                                                src: item.source,
                                                caption: item.label,
                                            }).find((descriptor) => descriptor.request.actionType === "analyze")
                                            if (!action) return
                                            onBlockAction({ ...action.request, sourceBlockId: blockId })
                                        }
                                        : undefined
                                }
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}

/* ═══════════════════════════════════════════════════════════
 *  Main TextbookRenderer
 * ═══════════════════════════════════════════════════════════ */

export function TextbookRenderer({ block, childBlocks = [], onNavigateToChild, onBlockAction, showChildHighlights = false, temporaryHighlightChildId, temporaryHighlightFading = false, isStreaming = false }: TextbookRendererProps) {
    const COLORS = useThemeColors()
    const exp1 = useExp1()

    const parsed = useMemo(() => parseTextbookContent(block.content?.trim() || ""), [block.content])

    const { abstractMedia, sectionMedia, conclusionMedia } = useMemo(() => {
        const seen = new Set<string>()
        for (const res of [
            extractMediaFromText(parsed.abstract || "", { maxItems: 12 }),
            ...parsed.sections.map((s) => extractMediaFromText(s.content || "", { maxItems: 12 })),
        ]) {
            for (const item of res.media) {
                const key = item.source?.trim() || item.id
                if (key) seen.add(key)
            }
        }

        const extras: MediaItem[] = []
        for (const item of block.media ?? []) {
            const key = item.source?.trim() || item.id
            if (!key || seen.has(key)) continue
            seen.add(key)
            extras.push(item)
        }

        const numSections = parsed.sections.filter((s) => s.type === "section").length
        // Distribute extra media across abstract + content sections only (no conclusion).
        const numSlots = 1 + numSections
        const slotCounts = new Array(numSlots).fill(0)
        for (let i = 0; i < extras.length; i++) {
            const idx = numSlots > 1 ? Math.min(Math.floor((i * (numSlots - 1)) / Math.max(1, extras.length - 1)), numSlots - 1) : 0
            slotCounts[idx]++
        }

        const slotOffsets = slotCounts.reduce<number[]>(
            (offsets, count) => [...offsets, offsets[offsets.length - 1] + count],
            [0],
        )
        const takeSlot = (slotIndex: number) => {
            const start = slotOffsets[slotIndex] ?? 0
            const end = slotOffsets[slotIndex + 1] ?? start
            return extras.slice(start, end)
        }
        const rawAbstract = takeSlot(0)
        // Keep images in abstract but move videos (animations) to the first content section.
        const abstractImages = rawAbstract.filter((m) => m.type !== "video")
        const abstractVideos = rawAbstract.filter((m) => m.type === "video")
        const sMedia = Array.from({ length: numSections }, (_, i) => takeSlot(i + 1))
        if (abstractVideos.length > 0 && sMedia.length > 0) {
            sMedia[0] = [...abstractVideos, ...sMedia[0]]
        }
        return {
            abstractMedia: abstractImages,
            sectionMedia: sMedia,
            conclusionMedia: [] as MediaItem[],
        }
    }, [block.content, block.media, parsed])

    const contentSections = parsed.sections.filter((s) => s.type === "section")
    const conclusionSection = parsed.sections.find((s) => s.type === "conclusion")
    const hasSections = contentSections.length > 0 || !!conclusionSection

    /* Only show textbook title/date if the AI actually wrote it as a markdown H1, or if it produced sections. 
       Do not force display it for simple 'Short' chat interactions that don't output headers. */
    const displayTitle = parsed.bookTitle
    const shouldShowHeader = !!displayTitle || hasSections

    /* While streaming, show raw content (table/latex syntax) so it appears char-by-char; render when complete */
    if (isStreaming && block.content != null) {
        return (
            <div
                style={{
                    fontFamily: FONTS.sans,
                    fontSize: "15px",
                    lineHeight: 1.65,
                    color: "inherit",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    overflowWrap: "break-word",
                }}
            >
                {block.content}
            </div>
        )
    }

    return (
        <article
            style={{
                fontFamily: FONTS.sans,
                color: COLORS.textPrimary,
                lineHeight: 1.75,
                ...(exp1.active ? { transition: exp1.transition } : {}),
            }}
        >
            {/* ── Big Book Title ── */}
            {shouldShowHeader && (
                <>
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
                        {displayTitle || block.title || "Untitled"}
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
                </>
            )}

            {/* ── Abstract / Preamble ── */}
            {hasSections && parsed.abstract && (
                <div style={{
                    marginBottom: "8px",
                    ...(exp1.active ? {
                        background: exp1.surfaceBg,
                        borderRadius: exp1.radiusSm,
                        padding: "12px 16px",
                        backdropFilter: exp1.glass,
                        WebkitBackdropFilter: exp1.glass,
                        transition: exp1.transition,
                    } : {}),
                }}>
                    {(showChildHighlights || temporaryHighlightChildId != null) && childBlocks.length > 0
                        ? <MarkdownWithChildLinks
                            content={parsed.abstract} childBlocks={childBlocks} onNavigateToChild={onNavigateToChild} variant="textbook"
                            onBlockAction={onBlockAction}
                            sourceBlockId={block.id}
                            temporaryHighlightChildId={showChildHighlights ? undefined : temporaryHighlightChildId}
                            temporaryHighlightFading={showChildHighlights ? false : temporaryHighlightFading}
                          />
                        : <Markdownish content={parsed.abstract} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={block.id} />}
                    {abstractMedia.length > 0 && (
                        <div style={{ marginTop: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                            {abstractMedia.map((item) => (
                                <MediaPlaceholder
                                    key={item.id}
                                    item={item}
                                    onAnalyze={
                                        onBlockAction && item.type === "image"
                                            ? () => {
                                                const action = resolveBlockActions("image", { sourceBlockId: block.id }, {
                                                    src: item.source,
                                                    caption: item.label,
                                                }).find((descriptor) => descriptor.request.actionType === "analyze")
                                                if (!action) return
                                                onBlockAction({ ...action.request, sourceBlockId: block.id })
                                            }
                                            : undefined
                                    }
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── Table of Contents ── */}
            {hasSections && (
                <TableOfContents sections={parsed.sections} blockId={block.id} />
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
                        blockId={block.id}
                        childBlocks={childBlocks}
                        onNavigateToChild={onNavigateToChild}
                        onBlockAction={onBlockAction}
                        showChildHighlights={showChildHighlights}
                        temporaryHighlightChildId={temporaryHighlightChildId}
                        temporaryHighlightFading={temporaryHighlightFading}
                    />
                ))
            ) : (
                /* Fallback: render entire content as textbook-styled markdown */
                <div style={{ marginBottom: "32px" }}>
                    {(showChildHighlights || temporaryHighlightChildId != null) && childBlocks.length > 0
                        ? <MarkdownWithChildLinks
                            content={parsed.abstract} childBlocks={childBlocks} onNavigateToChild={onNavigateToChild} variant="textbook"
                            onBlockAction={onBlockAction}
                            sourceBlockId={block.id}
                            temporaryHighlightChildId={showChildHighlights ? undefined : temporaryHighlightChildId}
                            temporaryHighlightFading={showChildHighlights ? false : temporaryHighlightFading}
                          />
                        : <Markdownish content={parsed.abstract} variant="textbook" onBlockAction={onBlockAction} sourceBlockId={block.id} />}
                    {abstractMedia.length > 0 && (
                        <div style={{ marginTop: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                            {abstractMedia.map((item) => (
                                <MediaPlaceholder
                                    key={item.id}
                                    item={item}
                                    onAnalyze={
                                        onBlockAction && item.type === "image"
                                            ? () => {
                                                const action = resolveBlockActions("image", { sourceBlockId: block.id }, {
                                                    src: item.source,
                                                    caption: item.label,
                                                }).find((descriptor) => descriptor.request.actionType === "analyze")
                                                if (!action) return
                                                onBlockAction({ ...action.request, sourceBlockId: block.id })
                                            }
                                            : undefined
                                    }
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── Conclusion ── */}
            {conclusionSection && (
                <ConclusionBlock
                    section={conclusionSection}
                    media={conclusionMedia}
                    blockId={block.id}
                    childBlocks={childBlocks}
                    onNavigateToChild={onNavigateToChild}
                    onBlockAction={onBlockAction}
                    showChildHighlights={showChildHighlights}
                    temporaryHighlightChildId={temporaryHighlightChildId}
                    temporaryHighlightFading={temporaryHighlightFading}
                />
            )}

        </article>
    )
}
