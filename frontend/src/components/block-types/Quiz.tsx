"use client"

import React, { useState } from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { QuizQuestion } from "@/types/block"

interface QuizBlockProps {
  questions: QuizQuestion[]
  variant?: BlockVariant
  COLORS: ThemeColors
  renderQuestion?: (text: string) => React.ReactNode
}

/** Quiz block — 10 cards, MC + T/F. Main block basic structure. */
export const QuizBlock = React.memo(function QuizBlock({
  questions,
  variant = "view",
  COLORS,
  renderQuestion,
}: QuizBlockProps) {
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const margin = variant === "card" ? "12px 0" : "24px 0"
  const fontSize = variant === "card" ? "12px" : "15px"

  const handleSelect = (qId: string, idx: number) => {
    setSelected((s) => ({ ...s, [qId]: idx }))
    setRevealed((r) => ({ ...r, [qId]: true }))
  }

  return (
    <div style={{ margin }}>
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "13px" : "16px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 16px",
        }}
      >
        Check Your Understanding
      </h4>
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {questions.map((q, qi) => {
          const sel = selected[q.id]
          const isRevealed = revealed[q.id]
          const isCorrect = sel === q.correctIndex

          return (
            <div
              key={q.id}
              style={{
                padding: variant === "card" ? "12px 14px" : "16px 20px",
                background: "rgba(255,255,255,0.02)",
                border: `1px solid ${COLORS.border}`,
                borderRadius: "12px",
              }}
            >
              <p
                style={{
                  fontFamily: FONTS.sans,
                  fontSize,
                  fontWeight: 500,
                  color: COLORS.textPrimary,
                  margin: "0 0 12px",
                  lineHeight: 1.5,
                }}
              >
                {renderQuestion ? renderQuestion(q.question) : q.question}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {q.options.map((opt, oi) => {
                  const chosen = sel === oi
                  const showCorrect = isRevealed && oi === q.correctIndex
                  const showWrong = isRevealed && chosen && !isCorrect

                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => handleSelect(q.id, oi)}
                      disabled={isRevealed}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        padding: "10px 14px",
                        fontFamily: FONTS.sans,
                        fontSize,
                        color: COLORS.textSecondary,
                        background: showCorrect
                          ? "rgba(34,197,94,0.15)"
                          : showWrong
                            ? "rgba(239,68,68,0.15)"
                            : chosen
                              ? "rgba(196,117,0,0.15)"
                              : "transparent",
                        border: `1px solid ${
                          showCorrect ? "rgba(34,197,94,0.4)" : showWrong ? "rgba(239,68,68,0.4)" : COLORS.border
                        }`,
                        borderRadius: "8px",
                        cursor: isRevealed ? "default" : "pointer",
                        opacity: isRevealed && !chosen && !showCorrect ? 0.6 : 1,
                      }}
                    >
                      {["A", "B", "C", "D", "E"][oi] || String(oi + 1)}. {opt}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
})
