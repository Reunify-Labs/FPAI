"use client"

import { useCallback, useRef } from "react"
import { ROW_HEIGHT, MAX_INPUT_LINES } from "@/lib/constants"

/**
 * Returns a ref for the textarea and a change handler that auto-resizes it.
 * Max height = ROW_HEIGHT * MAX_INPUT_LINES, then scrolls.
 */
export function useAutoResize(onValueChange: (value: string) => void) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value
      onValueChange(val)

      const ta = textareaRef.current
      if (!ta) return

      /* Reset to single line to get true scrollHeight */
      ta.style.height = `${ROW_HEIGHT}px`
      const maxH = ROW_HEIGHT * MAX_INPUT_LINES
      const raw = ta.scrollHeight
      const needed = Math.max(ROW_HEIGHT, Math.min(raw, maxH))
      ta.style.height = `${needed}px`
      ta.style.overflowY = raw > maxH ? "auto" : "hidden"

      /* Also resize the wrapper so flex layout accommodates */
      const wrapper = ta.parentElement
      if (wrapper) wrapper.style.height = `${needed}px`
    },
    [onValueChange],
  )

  return { textareaRef, handleChange }
}
