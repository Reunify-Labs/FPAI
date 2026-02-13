"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ROW_HEIGHT, MAX_INPUT_LINES } from "@/lib/constants"

function measureAndApply(ta: HTMLTextAreaElement): number {
  ta.style.height = `${ROW_HEIGHT}px`
  const maxH = ROW_HEIGHT * MAX_INPUT_LINES
  const raw = ta.scrollHeight
  const needed = Math.max(ROW_HEIGHT, Math.min(raw, maxH))
  ta.style.height = `${needed}px`
  ta.style.overflowY = raw > maxH ? "auto" : "hidden"
  return needed
}

/**
 * Returns a ref for the textarea, a change handler that auto-resizes it,
 * and inputHeight for the wrapper (so React doesn't overwrite on re-render).
 * Max height = ROW_HEIGHT * MAX_INPUT_LINES, then scrolls.
 */
export function useAutoResize(onValueChange: (value: string) => void, value?: string) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [inputHeight, setInputHeight] = useState(ROW_HEIGHT)

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value
      onValueChange(val)

      const ta = textareaRef.current
      if (!ta) return
      const needed = measureAndApply(ta)
      setInputHeight(needed)
    },
    [onValueChange],
  )

  /* Sync height when value changes externally (e.g. cleared, pasted from context) */
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    const needed = measureAndApply(ta)
    setInputHeight(needed)
  }, [value])

  return { textareaRef, handleChange, inputHeight }
}
