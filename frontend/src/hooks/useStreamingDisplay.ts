import { useState, useEffect, useRef } from "react"

const CHAR_INTERVAL_MS = 20

/**
 * Returns a substring of content that catches up to full content one character at a time
 * when isStreaming, for a ChatGPT-like typewriter effect. When not streaming, returns content as-is.
 */
export function useStreamingDisplay(content: string, isStreaming: boolean): string {
  const [displayLength, setDisplayLength] = useState(0)
  const contentRef = useRef(content)
  contentRef.current = content

  useEffect(() => {
    if (!isStreaming) {
      setDisplayLength(content.length)
      return
    }
  }, [isStreaming, content.length])

  useEffect(() => {
    if (!isStreaming) return
    const id = setInterval(() => {
      const target = contentRef.current.length
      setDisplayLength((prev) => Math.min(prev + 1, target))
    }, CHAR_INTERVAL_MS)
    return () => clearInterval(id)
  }, [isStreaming])

  useEffect(() => {
    if (!isStreaming) return
    setDisplayLength((prev) => Math.min(prev, content.length))
  }, [content, isStreaming])

  if (!isStreaming) return content
  return content.slice(0, displayLength)
}
