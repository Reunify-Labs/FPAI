"use client"

import { memo, useRef, useEffect, useState, useMemo } from "react"
import { createPortal } from "react-dom"
import { useChat } from "@/context/ChatContext"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { SearchIcon } from "./Icons"
import { FONTS } from "@/lib/constants"
import { useExp1 } from "@/context/ThemeContext"
import type { ThemeColors } from "@/context/ThemeContext"

const SearchModal = memo(function SearchModal({ COLORS }: { COLORS: ThemeColors }) {
  const { state, closeSearch, setActiveView } = useChat()
  const { conversations } = state
  const exp1 = useExp1()

  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState("")

  useEscapeKey(closeSearch)

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 100)
    return () => clearTimeout(timer)
  }, [])

  /* Filter conversations by title — memoized to avoid re-filtering every render */
  const filtered = useMemo(
    () =>
      query
        ? conversations.filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
        : conversations,
    [query, conversations],
  )

  const handleSelect = (id: string) => {
    setActiveView(`chat-${id}`)
    closeSearch()
  }

  const isDark = COLORS.textPrimary === "#FFFFFF"
  const backdropBg = isDark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.4)"

  const content = (
    <>
      {/* Backdrop */}
      <div
        onClick={closeSearch}
        role="presentation"
        style={{
          position: "fixed",
          inset: 0,
          background: backdropBg,
          zIndex: 200,
          ...(exp1.active ? { backdropFilter: "blur(8px)" } : {}),
        }}
      />
      {/* Dialog — centered via fixed + transform */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search blocks"
        {...(exp1.active ? { "data-exp1-popup": true } : {})}
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "480px",
          maxWidth: "90vw",
          background: COLORS.modalBg,
          border: `1px solid ${COLORS.borderLight}`,
          borderRadius: "12px",
          padding: "20px",
          zIndex: 201,
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          ...(exp1.active ? {
            backdropFilter: exp1.glass,
            border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: "20px",
            boxShadow: "0 8px 40px rgba(0,0,0,0.4), 0 0 1px rgba(212,168,83,0.1)",
            transition: `all 0.5s ${exp1.ease}`,
          } : {}),
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px", color: exp1.active ? "rgba(212,168,83,0.8)" : COLORS.textPrimary }}>
          <SearchIcon size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search blocks..."
            aria-label="Search blocks"
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              color: COLORS.textPrimary,
              fontSize: "15px",
              fontFamily: FONTS.sans,
              outline: "none",
              ...(exp1.active ? {
                caretColor: "rgba(212,168,83,0.8)",
                transition: `all 0.5s ${exp1.ease}`,
              } : {}),
            }}
          />
        </div>
        <div
          style={{
            borderTop: `1px solid ${COLORS.border}`,
            paddingTop: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
            maxHeight: "300px",
            overflowY: "auto",
          }}
        >
          {filtered.length === 0 && (
            <p style={{ color: COLORS.textTertiary, fontSize: "13px", textAlign: "center", padding: "20px 0" }}>
              No results found.
            </p>
          )}
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => handleSelect(c.id)}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "8px 12px",
                background: "transparent",
                border: "none",
                borderRadius: "6px",
                color: COLORS.textSecondary,
                fontSize: "14px",
                fontFamily: FONTS.sans,
                cursor: "pointer",
                transition: exp1.active ? `all 0.5s ${exp1.ease}` : "background 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = COLORS.hover
                if (exp1.active) e.currentTarget.style.color = "rgba(212,168,83,0.9)"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent"
                if (exp1.active) e.currentTarget.style.color = COLORS.textSecondary
              }}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>
    </>
  )

  if (typeof document === "undefined") return null
  return createPortal(content, document.body)
})

export default SearchModal
