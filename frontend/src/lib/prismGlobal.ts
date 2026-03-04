/**
 * Sets the global Prism reference to prism-react-renderer's instance.
 * Must be imported BEFORE any prismjs/components/* imports so that
 * language grammars register on the correct Prism object.
 */
import { Prism } from "prism-react-renderer"

const g: Record<string, unknown> =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : ({} as Record<string, unknown>)

;(g as Record<string, unknown>).Prism = Prism

export { Prism }
