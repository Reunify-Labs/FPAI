"use client"

import { memo, useRef, useEffect, useState, useMemo } from "react"
import { useChat } from "@/context/ChatContext"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { SearchIcon } from "./Icons"
import { COLORS, FONTS } from "@/lib/constants"

const SearchModal = memo(function SearchModal() {
  const { state, closeSearch, setActiveView } = useChat()
  const { conversations } = state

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

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={closeSearch}
        role="presentation"
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          zIndex: 200,
        }}
      />
      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search blocks"
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "480px",
          maxWidth: "90vw",
          background: "#111111",
          border: `1px solid ${COLORS.borderLight}`,
          borderRadius: "12px",
          padding: "20px",
          zIndex: 201,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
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
            }}
          />
        </div>
        <div
          style={{
            borderTop: `1px solid rgba(255,255,255,0.08)`,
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
                transition: "background 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>
    </>
  )
})

export default SearchModal
