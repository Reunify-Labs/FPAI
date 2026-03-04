import { useState, useEffect } from "react"

const CHAR_INTERVAL_MS = 14

/**
 * Returns a substring of content that catches up to full content one character at a time
 * when isStreaming, for a ChatGPT-like typewriter effect. When not streaming, returns content as-is.
 */
export function useStreamingDisplay(content: string, isStreaming: boolean): string {
  const [displayLength, setDisplayLength] = useState(0)

  useEffect(() => {
    if (!isStreaming) {
      queueMicrotask(() => setDisplayLength(content.length))
      return
    }
    queueMicrotask(() => setDisplayLength((prev) => Math.min(prev, content.length)))
  }, [isStreaming, content.length])

  useEffect(() => {
    if (!isStreaming) return
    const id = setInterval(() => {
      const target = content.length
      setDisplayLength((prev) => Math.min(prev + 1, target))
    }, CHAR_INTERVAL_MS)
    return () => clearInterval(id)
  }, [isStreaming, content])

  if (!isStreaming) return content
  return content.slice(0, displayLength)
}
