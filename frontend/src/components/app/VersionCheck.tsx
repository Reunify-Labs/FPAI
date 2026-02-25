"use client"

import { useEffect, useRef } from "react"

/**
 * Fetches /version.json (no-cache) and forces a cache-busting reload if the
 * server build ID differs from the one baked into this bundle. This ensures
 * users with cached HTML/JS get the latest version after a deploy.
 */
export function VersionCheck() {
  const checkedRef = useRef(false)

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
        if (data.buildId !== buildId) {
          const url = new URL(window.location.href)
          url.searchParams.set("_bust", String(Date.now()))
          window.location.replace(url.toString())
        }
      })
      .catch(() => {})
  }, [])

  return null
}
