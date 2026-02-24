/* ═══════════════════════════════════════════════════════════
 *  Block Type Schemas
 *
 *  Shared types for block-type components used across
 *  main blocks, sub-blocks, and responses.
 * ═══════════════════════════════════════════════════════════ */

/** Display variant — affects typography and spacing */
export type BlockVariant = "view" | "card" | "chat" | "textbook"

/** Style overrides per variant */
export interface VariantStyle {
  h2: { fontSize: string; margin: string; color: string }
  h3: { fontSize: string; margin: string; color: string }
  p: { fontSize: string; margin: string; color: string; lineHeight: number }
  bullet: { fontSize: string; color: string; lineHeight: string }
  table: { fontSize: string }
  code: { fontSize: string }
  math: { margin: string }
}
