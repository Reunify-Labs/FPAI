"use client"

import React, { useState } from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { FlashcardItem } from "@/types/block"

interface FlashcardBlockProps {
  cards: FlashcardItem[]
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Flashcard block — vocabulary, terminology, concept cards with flip interaction. */
export const FlashcardBlock = React.memo(function FlashcardBlock({
  cards,
  variant = "view",
  COLORS,
}: FlashcardBlockProps) {
  const [flipped, setFlipped] = useState<Record<string, boolean>>({})
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const fontSize = variant === "card" ? "12px" : "14px"
  const cardPadding = variant === "card" ? "12px 14px" : "16px 20px"

  const toggleFlip = (id: string) => {
    setFlipped((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div style={{ margin }}>
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "12px" : "15px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 12px",
        }}
      >
        Flashcards
      </h4>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        {cards.map((card) => {
          const isFlipped = flipped[card.id] ?? false
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => toggleFlip(card.id)}
              style={{
                flex: "1 1 200px",
                maxWidth: variant === "card" ? "180px" : "280px",
                minHeight: variant === "card" ? "80px" : "120px",
                padding: cardPadding,
                background: isFlipped ? "rgba(196,117,0,0.08)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${isFlipped ? COLORS.accent : COLORS.border}`,
                borderRadius: "12px",
                cursor: "pointer",
                textAlign: "left",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: "6px",
                transition: "all 0.2s",
              }}
            >
              {card.variant && (
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: "9px",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: COLORS.textTertiary,
                  }}
                >
                  {card.variant}
                </span>
              )}
              <span
                style={{
                  fontFamily: FONTS.sans,
                  fontSize,
                  fontWeight: isFlipped ? 400 : 500,
                  color: isFlipped ? COLORS.textSecondary : COLORS.textPrimary,
                  lineHeight: 1.5,
                }}
              >
                {isFlipped ? card.back : card.front}
              </span>
              <span
                style={{
                  fontFamily: FONTS.sans,
                  fontSize: "11px",
                  color: COLORS.textTertiary,
                  marginTop: "auto",
                }}
              >
                {isFlipped ? "Click to see front" : "Click to flip"}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
})
