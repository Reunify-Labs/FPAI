"use client"

import { memo, useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from "react"
import { createPortal } from "react-dom"
import {
  CONTENT_TYPE_OPTIONS,
  CONTENT_TYPE_ICONS,
  CONTENT_TYPE_FILLED_ICONS,
  resolveContentType,
  type ContentTypeOption,
} from "@/lib/contentTypes"
import { FONTS } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  ContentTypePicker — @ button + popup with sub-menus for
 *  selecting content types. Supports keyboard navigation
 *  when opened via @mention in textarea.
 * ═══════════════════════════════════════════════════════════ */

export interface ContentTypePickerKeyHandler {
  handleKeyDown: (key: string) => boolean
}

interface ContentTypePickerProps {
  selected: string[]
  onChange: (ids: string[]) => void
  isDark: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  COLORS: any
  /** When set, auto-opens the picker with this search text (from @mention in input) */
  triggerSearch?: string
  /** Called when the picker closes after a trigger (so parent can clear the @mention text) */
  onTriggerConsumed?: () => void
  /** Ref for forwarding keyboard events from parent textarea */
  keyHandlerRef?: React.MutableRefObject<ContentTypePickerKeyHandler | null>
}

const ContentTypePicker = memo(function ContentTypePicker({
  selected,
  onChange,
  isDark,
  COLORS,
  triggerSearch,
  onTriggerConsumed,
  keyHandlerRef,
}: ContentTypePickerProps) {
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const [search, setSearch] = useState("")
  const [highlightIdx, setHighlightIdx] = useState(0)
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null)
  const [subHighlightIdx, setSubHighlightIdx] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const triggeredRef = useRef(false)
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map())
  const submenuTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Ref to portal submenu DOM — used by outside-click handler to not close on submenu clicks */
  const submenuPortalRef = useRef<HTMLDivElement | null>(null)

  const hasSelection = selected.length > 0

  /* Filter options by search — prefix matches ranked first, then substring matches */
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return CONTENT_TYPE_OPTIONS

    const prefix: ContentTypeOption[] = []
    const substring: ContentTypeOption[] = []

    for (const t of CONTENT_TYPE_OPTIONS) {
      const labelLower = t.label.toLowerCase()
      const catLower = t.category.toLowerCase()
      const variantPrefixMatch = t.variants?.some((v) => v.label.toLowerCase().startsWith(q))
      const variantSubMatch = t.variants?.some((v) => v.label.toLowerCase().includes(q))

      if (labelLower.startsWith(q) || catLower.startsWith(q) || variantPrefixMatch) {
        prefix.push(t)
      } else if (labelLower.includes(q) || catLower.includes(q) || variantSubMatch) {
        substring.push(t)
      }
    }

    return [...prefix, ...substring]
  }, [search])

  /* Get filtered variants for a given parent */
  const getFilteredVariants = useCallback((parent: ContentTypeOption) => {
    if (!parent.variants) return []
    const q = search.trim().toLowerCase()
    if (!q) return parent.variants
    if (parent.label.toLowerCase().includes(q) || parent.category.toLowerCase().includes(q)) {
      return parent.variants
    }
    return parent.variants.filter((v) => v.label.toLowerCase().includes(q))
  }, [search])

  /* Check if any variant of a parent is selected */
  const getSelectedForParent = useCallback((parentId: string) => {
    return selected.filter((s) => s === parentId || s.startsWith(parentId + ":"))
  }, [selected])

  /* Toggle a content type (plain id or parent:variant) */
  const toggle = useCallback((id: string) => {
    const parentId = id.includes(":") ? id.slice(0, id.indexOf(":")) : id
    // Remove any existing selection for this parent
    const without = selected.filter((s) => s !== id && !(s === parentId) && !s.startsWith(parentId + ":"))
    if (selected.includes(id)) {
      onChange(without)
    } else {
      onChange([...without, id])
    }
    if (triggeredRef.current) {
      triggeredRef.current = false
      onTriggerConsumed?.()
    }
  }, [selected, onChange, onTriggerConsumed])

  /* Close helper */
  const closeAll = useCallback(() => {
    setOpen(false)
    setSearch("")
    setHighlightIdx(0)
    setActiveSubmenu(null)
    setSubHighlightIdx(0)
    if (triggeredRef.current) {
      triggeredRef.current = false
      onTriggerConsumed?.()
    }
  }, [onTriggerConsumed])

  /* Auto-open when triggerSearch is provided (user typed @ in textarea) */
  useEffect(() => {
    if (triggerSearch != null) {
      if (!open) {
        queueMicrotask(() => {
          setOpen(true)
          setSearch(triggerSearch)
          setHighlightIdx(0)
          setActiveSubmenu(null)
        })
        triggeredRef.current = true
      } else if (triggeredRef.current) {
        setSearch(triggerSearch)
        setHighlightIdx(0)
        setActiveSubmenu(null)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerSearch])

  /* Close when triggerSearch becomes undefined (user deleted @) */
  useEffect(() => {
    if (triggerSearch === undefined && triggeredRef.current) {
      closeAll()
    }
  }, [triggerSearch, closeAll])

  /* Close on outside click — also check portal submenu ref */
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (containerRef.current && !containerRef.current.contains(target)) {
        // Don't close if click is inside the portal submenu
        if (submenuPortalRef.current && submenuPortalRef.current.contains(target)) return
        closeAll()
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open, closeAll])

  /* Focus search when opened via button click (not trigger) */
  useEffect(() => {
    if (open && !triggeredRef.current) searchRef.current?.focus()
  }, [open])

  /* Scroll highlighted item into view */
  useEffect(() => {
    if (!open) return
    const el = itemRefs.current.get(highlightIdx)
    el?.scrollIntoView({ block: "nearest" })
  }, [highlightIdx, open])

  /* Keyboard handler exposed to parent */
  useEffect(() => {
    if (!keyHandlerRef) return
    keyHandlerRef.current = {
      handleKeyDown(key: string): boolean {
        if (!open) return false

        if (key === "Escape") {
          closeAll()
          return true
        }

        if (activeSubmenu) {
          const parent = CONTENT_TYPE_OPTIONS.find((t) => t.id === activeSubmenu)
          const variants = parent ? getFilteredVariants(parent) : []

          if (key === "ArrowDown") {
            setSubHighlightIdx((i) => Math.min(i + 1, variants.length - 1))
            return true
          }
          if (key === "ArrowUp") {
            setSubHighlightIdx((i) => Math.max(i - 1, 0))
            return true
          }
          if (key === "ArrowLeft") {
            setActiveSubmenu(null)
            return true
          }
          if (key === "Enter" || key === "Tab") {
            if (variants[subHighlightIdx]) {
              toggle(`${activeSubmenu}:${variants[subHighlightIdx].id}`)
              closeAll()
            }
            return true
          }
        } else {
          if (key === "ArrowDown") {
            setHighlightIdx((i) => Math.min(i + 1, filtered.length - 1))
            return true
          }
          if (key === "ArrowUp") {
            setHighlightIdx((i) => Math.max(i - 1, 0))
            return true
          }
          if (key === "ArrowRight") {
            const item = filtered[highlightIdx]
            if (item?.variants && item.variants.length > 0) {
              setActiveSubmenu(item.id)
              setSubHighlightIdx(0)
            }
            return true
          }
          if (key === "Enter" || key === "Tab") {
            const item = filtered[highlightIdx]
            if (item) {
              if (item.comingSoon) return true
              if (item.variants && item.variants.length > 0) {
                setActiveSubmenu(item.id)
                setSubHighlightIdx(0)
              } else {
                toggle(item.id)
                closeAll()
              }
            }
            return true
          }
        }

        return false
      },
    }
    return () => {
      if (keyHandlerRef) keyHandlerRef.current = null
    }
  }, [open, filtered, highlightIdx, activeSubmenu, subHighlightIdx, getFilteredVariants, toggle, closeAll, keyHandlerRef])

  /* Also handle keyboard when search input is focused (button-click mode) */
  const handleSearchKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Escape") { closeAll(); return }

    if (activeSubmenu) {
      const parent = CONTENT_TYPE_OPTIONS.find((t) => t.id === activeSubmenu)
      const variants = parent ? getFilteredVariants(parent) : []
      if (e.key === "ArrowDown") { e.preventDefault(); setSubHighlightIdx((i) => Math.min(i + 1, variants.length - 1)); return }
      if (e.key === "ArrowUp") { e.preventDefault(); setSubHighlightIdx((i) => Math.max(i - 1, 0)); return }
      if (e.key === "ArrowLeft") { e.preventDefault(); setActiveSubmenu(null); return }
      if (e.key === "Enter") {
        e.preventDefault()
        if (variants[subHighlightIdx]) { toggle(`${activeSubmenu}:${variants[subHighlightIdx].id}`); closeAll() }
        return
      }
    } else {
      if (e.key === "ArrowDown") { e.preventDefault(); setHighlightIdx((i) => Math.min(i + 1, filtered.length - 1)); return }
      if (e.key === "ArrowUp") { e.preventDefault(); setHighlightIdx((i) => Math.max(i - 1, 0)); return }
      if (e.key === "ArrowRight") {
        const item = filtered[highlightIdx]
        if (item?.variants && item.variants.length > 0) { e.preventDefault(); setActiveSubmenu(item.id); setSubHighlightIdx(0) }
        return
      }
      if (e.key === "Enter") {
        e.preventDefault()
        const item = filtered[highlightIdx]
        if (item) {
          if (item.comingSoon) return
          if (item.variants && item.variants.length > 0) { setActiveSubmenu(item.id); setSubHighlightIdx(0) }
          else { toggle(item.id); closeAll() }
        }
        return
      }
    }
  }, [activeSubmenu, filtered, highlightIdx, subHighlightIdx, getFilteredVariants, toggle, closeAll])

  const popupBg = isDark ? "rgba(20,20,20,0.97)" : "rgba(255,255,255,0.98)"
  const popupBorder = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)"
  const itemHoverBg = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"

  return (
    <div ref={containerRef} style={{ position: "relative", display: "inline-flex" }}>
      {/* @ button */}
      <button
        onClick={() => { if (open) closeAll(); else { setOpen(true); setSearch("") } }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onMouseDown={(e) => e.preventDefault()}
        style={{
          width: "30px",
          height: "30px",
          borderRadius: "25px",
          background: hasSelection
            ? (isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.75)")
            : "transparent",
          border: hasSelection
            ? `1px solid ${isDark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.6)"}`
            : "1px solid transparent",
          padding: 0,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "background 0.2s, border 0.2s",
          fontFamily: FONTS.sans,
          fontSize: "18px",
          fontWeight: 700,
          color: hasSelection
            ? (isDark ? "#000" : "#FFF")
            : hover
              ? COLORS.iconActive
              : COLORS.iconDefault,
        }}
        aria-label="Content type picker"
      >
        @
      </button>

      {/* Popup */}
      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          data-exp1-popup={isDark ? "" : undefined}
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: "50%",
            transform: "translateX(-50%)",
            background: popupBg,
            border: `1px solid ${popupBorder}`,
            borderRadius: "14px",
            padding: "8px",
            minWidth: "260px",
            maxWidth: "300px",
            maxHeight: "400px",
            display: "flex",
            flexDirection: "column",
            boxShadow: isDark
              ? "0 12px 40px rgba(0,0,0,0.6)"
              : "0 8px 32px rgba(0,0,0,0.15)",
            zIndex: 100,
          }}
        >
          {/* Search */}
          <div style={{ padding: "4px 4px 8px", flexShrink: 0 }}>
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setHighlightIdx(0); setActiveSubmenu(null) }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search content types..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
                border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`,
                borderRadius: "8px",
                padding: "7px 10px",
                fontFamily: FONTS.sans,
                fontSize: "13px",
                color: COLORS.textPrimary,
                outline: "none",
              }}
            />
          </div>

          {/* Options list */}
          <div style={{ overflowY: "auto", flex: 1 }}>
            {filtered.map((t, idx) => {
              const isHighlighted = idx === highlightIdx
              const hasVariants = !!t.variants && t.variants.length > 0
              const parentSelected = getSelectedForParent(t.id)
              const isSelected = parentSelected.length > 0
              const isComingSoon = !!t.comingSoon
              const iconPath = CONTENT_TYPE_ICONS[t.id]

              return (
                <div
                  key={t.id}
                  style={{ position: "relative" }}
                  onMouseEnter={() => {
                    setHighlightIdx(idx)
                    if (hasVariants) {
                      if (submenuTimeoutRef.current) clearTimeout(submenuTimeoutRef.current)
                      setActiveSubmenu(t.id)
                      setSubHighlightIdx(0)
                    }
                  }}
                  onMouseLeave={() => {
                    if (hasVariants) {
                      submenuTimeoutRef.current = setTimeout(() => {
                        setActiveSubmenu((cur) => cur === t.id ? null : cur)
                      }, 200)
                    }
                  }}
                >
                  <button
                    ref={(el) => { if (el) itemRefs.current.set(idx, el); else itemRefs.current.delete(idx) }}
                    onClick={() => {
                      if (isComingSoon) return
                      if (hasVariants) {
                        setActiveSubmenu(t.id)
                        setSubHighlightIdx(0)
                      } else {
                        toggle(t.id)
                        closeAll()
                      }
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={isComingSoon}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      width: "100%",
                      textAlign: "left",
                      fontFamily: FONTS.sans,
                      fontSize: "13px",
                      color: isComingSoon
                        ? COLORS.textTertiary
                        : isSelected
                          ? t.color
                          : COLORS.textSecondary,
                      background: isHighlighted && !isComingSoon
                        ? itemHoverBg
                        : isSelected
                          ? `${t.color}${isDark ? "18" : "12"}`
                          : "transparent",
                      border: "none",
                      borderRadius: "8px",
                      padding: "8px 10px",
                      cursor: isComingSoon ? "not-allowed" : "pointer",
                      transition: "background 0.1s",
                      outline: "none",
                      opacity: isComingSoon ? 0.5 : 1,
                    }}
                  >
                    {iconPath && (() => {
                      const iconColor = isComingSoon ? COLORS.textTertiary : isSelected ? t.color : COLORS.textSecondary
                      const isFilled = CONTENT_TYPE_FILLED_ICONS.has(t.id)
                      return (
                        <svg
                          width="18" height="18" viewBox="0 0 24 24"
                          fill={isFilled ? iconColor : "none"}
                          stroke={isFilled ? "none" : iconColor}
                          strokeWidth={isFilled ? undefined : "2"} strokeLinecap="round" strokeLinejoin="round"
                          style={{ flexShrink: 0, transition: "fill 0.15s, stroke 0.15s" }}
                        >
                          <path d={iconPath} />
                        </svg>
                      )
                    })()}
                    <span style={{ flex: 1 }}>{t.label}</span>
                    {isComingSoon && (
                      <span style={{
                        fontSize: "10px", fontWeight: 600, color: COLORS.textTertiary,
                        background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
                        borderRadius: "4px", padding: "2px 6px",
                      }}>Soon</span>
                    )}
                    {isSelected && !isComingSoon && !hasVariants && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                        stroke={t.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                    {hasVariants && !isComingSoon && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                        stroke={isSelected ? t.color : COLORS.textTertiary}
                        strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                        style={{ flexShrink: 0 }}>
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    )}
                  </button>

                  {/* Sub-menu for variants (rendered in portal so it's not clipped by overflow) */}
                  {hasVariants && activeSubmenu === t.id && (
                    <VariantSubmenu
                      anchorElement={itemRefs.current.get(idx) || null}
                      parent={t}
                      variants={getFilteredVariants(t)}
                      selected={parentSelected}
                      subHighlightIdx={subHighlightIdx}
                      onSelect={(variantId) => { toggle(`${t.id}:${variantId}`); closeAll() }}
                      onMouseEnter={() => { if (submenuTimeoutRef.current) clearTimeout(submenuTimeoutRef.current) }}
                      onMouseLeave={() => { submenuTimeoutRef.current = setTimeout(() => setActiveSubmenu(null), 200) }}
                      onHoverVariant={setSubHighlightIdx}
                      isDark={isDark}
                      COLORS={COLORS}
                      popupBg={popupBg}
                      popupBorder={popupBorder}
                      itemHoverBg={itemHoverBg}
                      portalRef={submenuPortalRef}
                    />
                  )}
                </div>
              )
            })}
            {filtered.length === 0 && (
              <div style={{
                padding: "12px", fontFamily: FONTS.sans, fontSize: "13px",
                color: COLORS.textTertiary, textAlign: "center",
              }}>No matches</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
})

/* ── Variant Sub-menu (portal so it isn't clipped by list overflow) ── */

const SUBMENU_OFFSET = 6

const VariantSubmenu = memo(function VariantSubmenu({
  anchorElement,
  parent,
  variants,
  selected,
  subHighlightIdx,
  onSelect,
  onMouseEnter,
  onMouseLeave,
  onHoverVariant,
  isDark,
  COLORS,
  popupBg,
  popupBorder,
  itemHoverBg,
  portalRef,
}: {
  anchorElement: HTMLElement | null
  parent: ContentTypeOption
  variants: { id: string; label: string }[]
  selected: string[]
  subHighlightIdx: number
  onSelect: (variantId: string) => void
  onMouseEnter: () => void
  onMouseLeave: () => void
  onHoverVariant: (idx: number) => void
  isDark: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  COLORS: any
  popupBg: string
  popupBorder: string
  itemHoverBg: string
  portalRef: React.MutableRefObject<HTMLDivElement | null>
}) {
  const localRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number; maxH: number } | null>(null)

  /* Sync portal ref for outside-click detection */
  useEffect(() => {
    portalRef.current = localRef.current
    return () => { portalRef.current = null }
  })

  useLayoutEffect(() => {
    if (!anchorElement) return
    const rect = anchorElement.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const submenuW = 240
    const padding = 12 // keep away from viewport edges

    // Horizontal: prefer right, flip left if overflow
    const leftCandidate = rect.right + SUBMENU_OFFSET
    const finalLeft = leftCandidate + submenuW > viewportW - padding
      ? rect.left - submenuW - SUBMENU_OFFSET
      : leftCandidate

    // Vertical: align top with anchor, but clamp so it doesn't overflow bottom
    const maxAvailableH = viewportH - padding * 2
    let top = rect.top
    // Estimate submenu height: header(28) + variants * 30, capped at 320
    const estHeight = Math.min(28 + variants.length * 30, 320)
    if (top + estHeight > viewportH - padding) {
      top = Math.max(padding, viewportH - padding - estHeight)
    }
    const maxH = Math.min(320, maxAvailableH, viewportH - top - padding)

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosition({ top, left: finalLeft, maxH })
  }, [anchorElement, variants.length])

  if (!position || typeof document === "undefined") return null

  return createPortal(
    <div
      ref={localRef}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        top: position.top,
        left: position.left,
        background: popupBg,
        border: `1px solid ${popupBorder}`,
        borderRadius: "12px",
        padding: "6px",
        minWidth: "200px",
        maxWidth: "240px",
        maxHeight: `${position.maxH}px`,
        overflowY: "auto",
        boxShadow: isDark
          ? "0 8px 30px rgba(0,0,0,0.5)"
          : "0 6px 24px rgba(0,0,0,0.12)",
        zIndex: 10002,
      }}
    >
      {/* Sub-menu header */}
      <div style={{
        padding: "4px 8px 6px",
        fontFamily: FONTS.sans,
        fontSize: "10px",
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        color: parent.color,
        opacity: 0.8,
      }}>
        {parent.label}
      </div>
      {variants.map((v, vIdx) => {
        const fullId = `${parent.id}:${v.id}`
        const isVSelected = selected.includes(fullId)
        const isVHighlighted = vIdx === subHighlightIdx

        return (
          <button
            key={v.id}
            onClick={() => onSelect(v.id)}
            onMouseEnter={() => onHoverVariant(vIdx)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              width: "100%",
              textAlign: "left",
              fontFamily: FONTS.sans,
              fontSize: "12px",
              color: isVSelected ? parent.color : COLORS.textSecondary,
              background: isVHighlighted
                ? itemHoverBg
                : isVSelected
                  ? `${parent.color}${isDark ? "18" : "12"}`
                  : "transparent",
              border: "none",
              borderRadius: "6px",
              padding: "6px 8px",
              cursor: "pointer",
              transition: "background 0.1s",
              outline: "none",
            }}
          >
            <span style={{
              width: "6px", height: "6px", borderRadius: "50%", flexShrink: 0,
              background: isVSelected ? parent.color : isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)",
              transition: "background 0.15s",
            }} />
            <span style={{ flex: 1 }}>{v.label}</span>
            {isVSelected && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                stroke={parent.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
          </button>
        )
      })}
    </div>,
    document.body,
  )
})

export default ContentTypePicker

/* ── InlineContentChips — colored pills displayed inline with textarea ── */

export const InlineContentChips = memo(function InlineContentChips({
  selected,
  onRemove,
  isDark,
}: {
  selected: string[]
  onRemove: (id: string) => void
  isDark: boolean
}) {
  if (selected.length === 0) return null

  return (
    <>
      {selected.map((storedId) => {
        const info = resolveContentType(storedId)
        if (!info) return null
        return (
          <span
            key={storedId}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 8px",
              borderRadius: "6px",
              background: `${info.color}${isDark ? "22" : "18"}`,
              border: `1px solid ${info.color}40`,
              fontFamily: FONTS.sans,
              fontSize: "12px",
              fontWeight: 600,
              color: info.color,
              lineHeight: "20px",
              whiteSpace: "nowrap",
              flexShrink: 0,
              userSelect: "none",
            }}
          >
            @{info.label}
            <button
              onClick={(e) => { e.stopPropagation(); onRemove(storedId) }}
              onMouseDown={(e) => e.preventDefault()}
              style={{
                background: "none", border: "none", padding: 0,
                cursor: "pointer", display: "flex", color: info.color, opacity: 0.7,
              }}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </span>
        )
      })}
    </>
  )
})

/* ── Legacy ContentTypeChips export (backwards compat for any remaining usage) ── */
export const ContentTypeChips = memo(function ContentTypeChips({
  selected,
  onRemove,
  isDark,
}: {
  selected: string[]
  onRemove: (id: string) => void
  isDark: boolean
}) {
  if (selected.length === 0) return null
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
      <InlineContentChips selected={selected} onRemove={onRemove} isDark={isDark} />
    </div>
  )
})
