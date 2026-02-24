"use client"

import type { BlockVariant, VariantStyle } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

/** Theme-dependent styles per variant. Memoize at call site. */
export function getVariantStyles(C: ThemeColors): Record<BlockVariant, VariantStyle> {
  return {
    view: {
      h2: { fontSize: "20px", margin: "28px 0 10px", color: C.textPrimary },
      h3: { fontSize: "16px", margin: "22px 0 8px", color: C.textPrimary },
      p: { fontSize: "15px", margin: "8px 0", color: C.textPrimary, lineHeight: 1.75 },
      bullet: { fontSize: "15px", color: C.textPrimary, lineHeight: "24px" },
      table: { fontSize: "14px" },
      code: { fontSize: "13px" },
      math: { margin: "14px 0" },
    },
    card: {
      h2: { fontSize: "13px", margin: "12px 0 4px", color: C.textPrimary },
      h3: { fontSize: "12px", margin: "10px 0 3px", color: C.textSecondary },
      p: { fontSize: "12px", margin: "4px 0", color: C.textMuted, lineHeight: 1.65 },
      bullet: { fontSize: "12px", color: C.textMuted, lineHeight: "18px" },
      table: { fontSize: "11px" },
      code: { fontSize: "11px" },
      math: { margin: "8px 0" },
    },
    chat: {
      h2: { fontSize: "16px", margin: "16px 0 6px", color: C.textPrimary },
      h3: { fontSize: "14px", margin: "12px 0 4px", color: C.textSecondary },
      p: { fontSize: "15px", margin: "6px 0", color: C.textPrimary, lineHeight: 1.65 },
      bullet: { fontSize: "15px", color: C.textPrimary, lineHeight: "24px" },
      table: { fontSize: "13px" },
      code: { fontSize: "13px" },
      math: { margin: "10px 0" },
    },
    textbook: {
      h2: { fontSize: "26px", margin: "48px 0 16px", color: C.textPrimary },
      h3: { fontSize: "20px", margin: "36px 0 12px", color: C.textPrimary },
      p: { fontSize: "16.5px", margin: "12px 0", color: C.textPrimary, lineHeight: 1.8 },
      bullet: { fontSize: "16px", color: C.textPrimary, lineHeight: "28px" },
      table: { fontSize: "14px" },
      code: { fontSize: "13.5px" },
      math: { margin: "20px 0" },
    },
  }
}
