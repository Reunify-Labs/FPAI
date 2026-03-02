import { useEffect, useRef } from "react"

const SCROLL_VISIBLE_MS = 800

/**
 * Shows the scrollbar thumb only while the user is scrolling (or shortly after).
 * Add data-fp-scrollbar to the same element; use this hook with its ref.
 */
export function useScrollbarOnScroll(ref: React.RefObject<HTMLDivElement | null>) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const show = () => {
      el.setAttribute("data-fp-scroll-visible", "true")
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      timeoutRef.current = setTimeout(() => {
        el.removeAttribute("data-fp-scroll-visible")
        timeoutRef.current = null
      }, SCROLL_VISIBLE_MS)
    }

    el.addEventListener("scroll", show, { passive: true })
    return () => {
      el.removeEventListener("scroll", show)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [ref])
}
