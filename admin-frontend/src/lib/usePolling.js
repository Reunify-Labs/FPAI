"use client"

import { useEffect, useRef } from "react"

export function usePolling(callback, intervalMs) {
  const cbRef = useRef(callback)

  useEffect(() => {
    cbRef.current = callback
  }, [callback])

  useEffect(() => {
    let active = true
    let timer = null

    const tick = async () => {
      if (!active) return
      await cbRef.current()
      if (!active) return
      timer = window.setTimeout(tick, intervalMs)
    }

    void tick()

    return () => {
      active = false
      if (timer) window.clearTimeout(timer)
    }
  }, [intervalMs])
}
