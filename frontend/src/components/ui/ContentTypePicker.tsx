"use client"

import { memo, useState, useRef, useEffect, useCallback } from "react"
import {
  CONTENT_TYPE_OPTIONS,
  CONTENT_TYPE_ICONS,
  type ContentTypeOption,
} from "@/lib/contentTypes"
import { FONTS } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  ContentTypePicker — @ button + popup for selecting content types.
 *
 *  Props:
 *    selected   – currently selected content type IDs
 *    onChange   – callback when selection changes
 *    isDark     – theme mode
 *    COLORS     – theme colors object
 * ═══════════════════════════════════════════════════════════ */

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
}

const ContentTypePicker = memo(function ContentTypePicker({
  selected,
  onChange,
  isDark,
  COLORS,
  triggerSearch,
  onTriggerConsumed,
}: ContentTypePickerProps) {
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  const [search, setSearch] = useState("")
  const containerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const triggeredRef = useRef(false)

  const hasSelection = selected.length > 0

  /* Auto-open when triggerSearch is provided (user typed @something in textarea) */
  useEffect(() => {
    if (triggerSearch && triggerSearch.length > 0) {
      queueMicrotask(() => {
        setOpen(true)
        setSearch(triggerSearch)
      })
      triggeredRef.current = true
    } else if (triggeredRef.current) {
      triggeredRef.current = false
    }
  }, [triggerSearch])

  /* Close on outside click */
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch("")
        if (triggeredRef.current) {
          triggeredRef.current = false
          onTriggerConsumed?.()
        }
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open, onTriggerConsumed])

  /* Focus search when opened */
  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  const toggle = useCallback((id: string) => {
    if (selected.includes(id)) {
      onChange(selected.filter((s) => s !== id))
    } else {
      onChange([...selected, id])
    }
    /* If opened via trigger, consume the trigger after selection */
    if (triggeredRef.current) {
      triggeredRef.current = false
      onTriggerConsumed?.()
    }
  }, [selected, onChange, onTriggerConsumed])

  const filtered = search.trim()
    ? CONTENT_TYPE_OPTIONS.filter((t) =>
        t.label.toLowerCase().includes(search.trim().toLowerCase()) ||
        t.category.toLowerCase().includes(search.trim().toLowerCase())
      )
    : CONTENT_TYPE_OPTIONS

  const popupBg = isDark ? "rgba(20,20,20,0.97)" : "rgba(255,255,255,0.98)"
  const popupBorder = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)"
  const itemHoverBg = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"

  return (
    <div ref={containerRef} style={{ position: "relative", display: "inline-flex" }}>
      {/* @ button */}
      <button
        onClick={() => { setOpen((p) => !p); setSearch("") }}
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
          fontSize: "15px",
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
          style={{
            position: "absolute",
            bottom: "calc(100% + 8px)",
            left: "50%",
            transform: "translateX(-50%)",
            background: popupBg,
            border: `1px solid ${popupBorder}`,
            borderRadius: "14px",
            padding: "8px",
            minWidth: "240px",
            maxWidth: "280px",
            maxHeight: "360px",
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
              onChange={(e) => setSearch(e.target.value)}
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
            {filtered.map((t) => (
              <ContentTypeItem
                key={t.id}
                item={t}
                isSelected={selected.includes(t.id)}
                onToggle={toggle}
                isDark={isDark}
                COLORS={COLORS}
                itemHoverBg={itemHoverBg}
              />
            ))}
            {filtered.length === 0 && (
              <div style={{
                padding: "12px",
                fontFamily: FONTS.sans,
                fontSize: "13px",
                color: COLORS.textTertiary,
                textAlign: "center",
              }}>
                No matches
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
})

/* Single item row */
const ContentTypeItem = memo(function ContentTypeItem({
  item,
  isSelected,
  onToggle,
  isDark,
  COLORS,
  itemHoverBg,
}: {
  item: ContentTypeOption
  isSelected: boolean
  onToggle: (id: string) => void
  isDark: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  COLORS: any
  itemHoverBg: string
}) {
  const [hover, setHover] = useState(false)
  const iconPath = CONTENT_TYPE_ICONS[item.id]
  const isComingSoon = !!item.comingSoon

  return (
    <button
      onClick={() => { if (!isComingSoon) onToggle(item.id) }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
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
            ? item.color
            : COLORS.textSecondary,
        background: isSelected
          ? `${item.color}${isDark ? "18" : "12"}`
          : hover && !isComingSoon
            ? itemHoverBg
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
      {/* Icon */}
      {iconPath && (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke={isComingSoon ? COLORS.textTertiary : isSelected ? item.color : COLORS.textSecondary}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ flexShrink: 0, transition: "stroke 0.15s" }}
        >
          <path d={iconPath} />
        </svg>
      )}
      <span style={{ flex: 1 }}>{item.label}</span>
      {isComingSoon && (
        <span style={{
          fontSize: "10px",
          fontWeight: 600,
          color: COLORS.textTertiary,
          background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
          borderRadius: "4px",
          padding: "2px 6px",
        }}>
          Soon
        </span>
      )}
      {isSelected && !isComingSoon && (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke={item.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
    </button>
  )
})

export default ContentTypePicker

/* ── ContentTypeChips — displays selected content types as small colored pills ── */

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
      {selected.map((id) => {
        const opt = CONTENT_TYPE_OPTIONS.find((o) => o.id === id)
        if (!opt) return null
        return (
          <span
            key={id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 8px",
              borderRadius: "6px",
              background: `${opt.color}${isDark ? "22" : "18"}`,
              border: `1px solid ${opt.color}40`,
              fontFamily: FONTS.sans,
              fontSize: "11px",
              fontWeight: 600,
              color: opt.color,
              lineHeight: 1,
            }}
          >
            {opt.label}
            <button
              onClick={() => onRemove(id)}
              onMouseDown={(e) => e.preventDefault()}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
                display: "flex",
                color: opt.color,
                opacity: 0.7,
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
    </div>
  )
})
