"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface TableBlockProps {
  headers: string[]
  body: string[][]
  variant?: BlockVariant
  COLORS: ThemeColors
  renderCell: (text: string) => React.ReactNode
  /** Optional: callback for Analyze action (backend can explain table) */
  onAnalyze?: () => void
}

/** Table block — structured data. Optional Analyze button for backend explanation. */
export const TableBlock = React.memo(function TableBlock({
  headers,
  body,
  variant = "view",
  COLORS,
  renderCell,
  onAnalyze,
}: TableBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const padding = variant === "card" ? "4px 8px" : "6px 10px"
  const cellPadding = variant === "card" ? "4px 8px" : "5px 10px"

  return (
    <div style={{ overflowX: "auto", margin: variant === "card" ? "8px 0" : "10px 0" }}>
      {onAnalyze && variant !== "card" && (
        <div style={{ marginBottom: "8px", display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onAnalyze}
            style={{
              fontFamily: FONTS.sans,
              fontSize: "12px",
              fontWeight: 500,
              padding: "6px 12px",
              borderRadius: "6px",
              border: `1px solid ${COLORS.border}`,
              background: "rgba(255,255,255,0.04)",
              color: COLORS.accent,
              cursor: "pointer",
            }}
          >
            Analyze table
          </button>
        </div>
      )}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontFamily: FONTS.sans,
          fontSize: styles.table.fontSize,
        }}
      >
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th
                key={i}
                style={{
                  textAlign: "left",
                  padding,
                  borderBottom: `1px solid ${COLORS.borderLight}`,
                  color: COLORS.textSecondary,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                {renderCell(h.trim())}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  style={{
                    padding: cellPadding,
                    borderBottom: `1px solid ${COLORS.border}`,
                    color: COLORS.textMuted,
                    whiteSpace: "nowrap",
                  }}
                >
                  {renderCell(cell.trim())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
})
