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

/** Quiz block — MC, T/F, multi-select, ordering, matching, short/long answer. */
export const QuizBlock = React.memo(function QuizBlock({
  questions,
  variant = "view",
  COLORS,
  renderQuestion,
}: QuizBlockProps) {
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [multiSelected, setMultiSelected] = useState<Record<string, Set<number>>>({})
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({})
  const [orderState, setOrderState] = useState<Record<string, number[]>>({})
  const [matchState, setMatchState] = useState<Record<string, Record<number, number>>>({})
  const margin = variant === "card" ? "12px 0" : "24px 0"
  const fontSize = variant === "card" ? "12px" : "15px"
  const cardPadding = variant === "card" ? "12px 14px" : "16px 20px"

  const handleSelect = (qId: string, idx: number) => {
    setSelected((s) => ({ ...s, [qId]: idx }))
    setRevealed((r) => ({ ...r, [qId]: true }))
  }

  const handleMultiSelect = (qId: string, idx: number) => {
    setMultiSelected((prev) => {
      const current = prev[qId] ?? new Set<number>()
      const next = new Set(current)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return { ...prev, [qId]: next }
    })
  }

  const revealMultiSelect = (qId: string) => {
    setRevealed((r) => ({ ...r, [qId]: true }))
  }

  const revealText = (qId: string) => {
    setRevealed((r) => ({ ...r, [qId]: true }))
  }

  const renderQuestionText = (text: string) => renderQuestion ? renderQuestion(text) : text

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
        {questions.map((q) => {
          const isRevealed = revealed[q.id]

          return (
            <div
              key={q.id}
              style={{
                padding: cardPadding,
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
                {renderQuestionText(q.question)}
              </p>

              {/* Multiple Choice (single answer) & True/False */}
              {(q.type === "multiple_choice" || q.type === "true_false") && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {q.options.map((opt, oi) => {
                    const sel = selected[q.id]
                    const chosen = sel === oi
                    const isCorrect = sel === q.correctIndex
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
              )}

              {/* Multi-Select (multiple correct answers) */}
              {q.type === "multi_select" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {q.options.map((opt, oi) => {
                    const currentSelections = multiSelected[q.id] ?? new Set<number>()
                    const chosen = currentSelections.has(oi)
                    const correctIndices = q.correctIndices ?? []
                    const isCorrectOption = correctIndices.includes(oi)
                    const showCorrect = isRevealed && isCorrectOption
                    const showWrong = isRevealed && chosen && !isCorrectOption

                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => handleMultiSelect(q.id, oi)}
                        disabled={isRevealed}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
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
                        <span
                          style={{
                            width: "16px",
                            height: "16px",
                            borderRadius: "3px",
                            border: `2px solid ${chosen ? COLORS.accent : COLORS.border}`,
                            background: chosen ? COLORS.accent : "transparent",
                            flexShrink: 0,
                          }}
                        />
                        {opt}
                      </button>
                    )
                  })}
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => revealMultiSelect(q.id)}
                      style={{
                        alignSelf: "flex-start",
                        padding: "8px 16px",
                        fontFamily: FONTS.sans,
                        fontSize: "13px",
                        fontWeight: 500,
                        color: COLORS.accent,
                        background: COLORS.accentDim,
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                        marginTop: "4px",
                      }}
                    >
                      Check answers
                    </button>
                  )}
                </div>
              )}

              {/* Ordering / Sequencing */}
              {q.type === "ordering" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {(orderState[q.id] ?? q.options.map((_, i) => i)).map((optIdx, pos) => {
                    const correctOrder = q.correctOrder ?? []
                    const isCorrectPos = isRevealed && correctOrder[pos] === optIdx
                    const isWrongPos = isRevealed && correctOrder[pos] !== optIdx

                    return (
                      <div
                        key={optIdx}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          padding: "10px 14px",
                          background: isCorrectPos
                            ? "rgba(34,197,94,0.15)"
                            : isWrongPos
                              ? "rgba(239,68,68,0.15)"
                              : "transparent",
                          border: `1px solid ${
                            isCorrectPos ? "rgba(34,197,94,0.4)" : isWrongPos ? "rgba(239,68,68,0.4)" : COLORS.border
                          }`,
                          borderRadius: "8px",
                        }}
                      >
                        <span
                          style={{
                            fontFamily: FONTS.mono,
                            fontSize: "12px",
                            color: COLORS.textTertiary,
                            minWidth: "20px",
                          }}
                        >
                          {pos + 1}.
                        </span>
                        <span style={{ fontFamily: FONTS.sans, fontSize, color: COLORS.textSecondary, flex: 1 }}>
                          {q.options[optIdx]}
                        </span>
                        {!isRevealed && (
                          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                            {pos > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const order = orderState[q.id] ?? q.options.map((_, i) => i)
                                  const next = [...order];
                                  [next[pos - 1], next[pos]] = [next[pos], next[pos - 1]]
                                  setOrderState((s) => ({ ...s, [q.id]: next }))
                                }}
                                style={{ fontSize: "10px", cursor: "pointer", background: "none", border: "none", color: COLORS.textTertiary, padding: "2px" }}
                              >
                                ▲
                              </button>
                            )}
                            {pos < q.options.length - 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const order = orderState[q.id] ?? q.options.map((_, i) => i)
                                  const next = [...order];
                                  [next[pos + 1], next[pos]] = [next[pos], next[pos + 1]]
                                  setOrderState((s) => ({ ...s, [q.id]: next }))
                                }}
                                style={{ fontSize: "10px", cursor: "pointer", background: "none", border: "none", color: COLORS.textTertiary, padding: "2px" }}
                              >
                                ▼
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => setRevealed((r) => ({ ...r, [q.id]: true }))}
                      style={{
                        alignSelf: "flex-start",
                        padding: "8px 16px",
                        fontFamily: FONTS.sans,
                        fontSize: "13px",
                        fontWeight: 500,
                        color: COLORS.accent,
                        background: COLORS.accentDim,
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                        marginTop: "4px",
                      }}
                    >
                      Check order
                    </button>
                  )}
                </div>
              )}

              {/* Matching / Categorizing */}
              {q.type === "matching" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {(q.matchPairs ?? []).map((pair, pi) => {
                    const currentMatch = matchState[q.id]?.[pi]
                    const isCorrectMatch = isRevealed && currentMatch === pi
                    const isWrongMatch = isRevealed && currentMatch !== undefined && currentMatch !== pi

                    return (
                      <div
                        key={pi}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "8px 14px",
                          background: isCorrectMatch
                            ? "rgba(34,197,94,0.1)"
                            : isWrongMatch
                              ? "rgba(239,68,68,0.1)"
                              : "transparent",
                          border: `1px solid ${COLORS.border}`,
                          borderRadius: "8px",
                        }}
                      >
                        <span style={{ fontFamily: FONTS.sans, fontSize, color: COLORS.textPrimary, flex: 1, fontWeight: 500 }}>
                          {pair.left}
                        </span>
                        <span style={{ color: COLORS.textTertiary }}>→</span>
                        <span style={{ fontFamily: FONTS.sans, fontSize, color: COLORS.textSecondary, flex: 1 }}>
                          {pair.right}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Short Answer */}
              {q.type === "short_answer" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <input
                    type="text"
                    value={textAnswers[q.id] ?? ""}
                    onChange={(e) => setTextAnswers((s) => ({ ...s, [q.id]: e.target.value }))}
                    disabled={isRevealed}
                    placeholder="Type your answer..."
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize,
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: `1px solid ${COLORS.border}`,
                      background: "transparent",
                      color: COLORS.textPrimary,
                      outline: "none",
                    }}
                  />
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => revealText(q.id)}
                      style={{
                        alignSelf: "flex-start",
                        padding: "8px 16px",
                        fontFamily: FONTS.sans,
                        fontSize: "13px",
                        fontWeight: 500,
                        color: COLORS.accent,
                        background: COLORS.accentDim,
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                      }}
                    >
                      Check answer
                    </button>
                  )}
                  {isRevealed && q.acceptedAnswers && (
                    <p style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, margin: "4px 0 0" }}>
                      Accepted: {q.acceptedAnswers.join(", ")}
                    </p>
                  )}
                </div>
              )}

              {/* Long Answer */}
              {q.type === "long_answer" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <textarea
                    value={textAnswers[q.id] ?? ""}
                    onChange={(e) => setTextAnswers((s) => ({ ...s, [q.id]: e.target.value }))}
                    disabled={isRevealed}
                    placeholder="Write your answer..."
                    rows={4}
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize,
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: `1px solid ${COLORS.border}`,
                      background: "transparent",
                      color: COLORS.textPrimary,
                      outline: "none",
                      resize: "vertical",
                    }}
                  />
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => revealText(q.id)}
                      style={{
                        alignSelf: "flex-start",
                        padding: "8px 16px",
                        fontFamily: FONTS.sans,
                        fontSize: "13px",
                        fontWeight: 500,
                        color: COLORS.accent,
                        background: COLORS.accentDim,
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                      }}
                    >
                      Check answer
                    </button>
                  )}
                  {isRevealed && q.acceptedAnswers && (
                    <p style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, margin: "4px 0 0" }}>
                      Sample answer: {q.acceptedAnswers[0]}
                    </p>
                  )}
                </div>
              )}

              {/* Explanation shown after reveal */}
              {isRevealed && q.explanation && (
                <p
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    color: COLORS.textSecondary,
                    margin: "12px 0 0",
                    padding: "10px 14px",
                    background: "rgba(196,117,0,0.06)",
                    borderRadius: "8px",
                    lineHeight: 1.5,
                  }}
                >
                  {q.explanation}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
})
