"use client"

import { useEffect, useRef, useState } from "react"
import { PLACEHOLDERS } from "@/lib/constants"

/**
 * Typewriter effect that cycles through placeholder questions.
 * Pauses when `paused` is true (e.g. input focused or has value).
 * Returns the current partial text to display.
 */
export function useTypewriter(paused: boolean): string {
  const [typedText, setTypedText] = useState("")
  /* eslint-disable-next-line react-hooks/purity -- one-time random seed is intentional */
  const idxRef = useRef(Math.floor(Math.random() * PLACEHOLDERS.length))

  useEffect(() => {
    if (paused) {
      setTypedText("")
      return
    }

    let cancelled = false
    let timeout: ReturnType<typeof setTimeout>

    /* Pick a different question to avoid repeating */
    let next: number
    do {
      next = Math.floor(Math.random() * PLACEHOLDERS.length)
    } while (next === idxRef.current && PLACEHOLDERS.length > 1)
    idxRef.current = next

    const run = async () => {
      while (!cancelled) {
        const text = PLACEHOLDERS[idxRef.current]
        const charCount = text.length
        const baseDelay = 2000 / charCount

        /* Type forward */
        for (let i = 1; i <= charCount; i++) {
          if (cancelled) return
          const jitter = baseDelay * (0.4 + Math.random() * 1.2)
          await new Promise<void>((r) => {
            timeout = setTimeout(r, jitter)
          })
          if (cancelled) return
          setTypedText(text.slice(0, i))
        }

        /* Hold */
        await new Promise<void>((r) => {
          timeout = setTimeout(r, 3000)
        })
        if (cancelled) return

        /* Clear */
        setTypedText("")
        await new Promise<void>((r) => {
          timeout = setTimeout(r, 400)
        })
        if (cancelled) return

        /* Next question */
        let n: number
        do {
          n = Math.floor(Math.random() * PLACEHOLDERS.length)
        } while (n === idxRef.current && PLACEHOLDERS.length > 1)
        idxRef.current = n
      }
    }

    run()
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [paused])

  return typedText
}
