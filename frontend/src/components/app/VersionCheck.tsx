"use client"

import { useEffect, useRef } from "react"

/**
 * Fetches /version.json (no-cache) and forces a cache-busting reload if the
 * server build ID differs from the one baked into this bundle.
 */
export function VersionCheck() {
  const checkedRef = useRef(false)
  const VERSION_REFRESH_KEY = "fpai:version-refresh-attempt"

  useEffect(() => {
    if (checkedRef.current) return
    checkedRef.current = true

    const buildId = process.env.NEXT_PUBLIC_BUILD_ID
    if (!buildId) return

    fetch("/version.json", {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { buildId?: string } | null) => {
        if (!data?.buildId) return
        if (data.buildId === buildId) {
          try {
            sessionStorage.removeItem(VERSION_REFRESH_KEY)
          } catch { }
          return
        }

        const refreshPair = `${buildId}->${data.buildId}`
        let hasAttempted = false
        try {
          hasAttempted = sessionStorage.getItem(VERSION_REFRESH_KEY) === refreshPair
        } catch { }
        if (hasAttempted) return

        try {
          sessionStorage.setItem(VERSION_REFRESH_KEY, refreshPair)
        } catch { }

        const url = new URL(window.location.href)
        if (url.searchParams.get("_bust") !== data.buildId) {
          url.searchParams.set("_bust", data.buildId)
          window.location.replace(url.toString())
        }
      })
      .catch(() => {})
  }, [])

  return null
}
