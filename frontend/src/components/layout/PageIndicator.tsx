"use client"

import { usePathname } from "next/navigation"
import { useIsMobile } from "@/hooks/useIsMobile"

const pageLabels: Record<string, string> = {
  "/": "HOME",
  "/about": "ABOUT",
  "/team": "TEAM",
}

export function PageIndicator() {
  const pathname = usePathname()
  const isMobile = useIsMobile(900)
  /* Normalize: strip trailing slash so /about/ matches /about */
  const normPath = (pathname || "/").replace(/\/+$/, "") || "/"
  const label = pageLabels[normPath]

  /* Hidden on /app, /session, and any route without a label */
  if (isMobile || !label || normPath.startsWith("/app") || normPath.startsWith("/session")) return null

  return (
    <div
      style={{
        position: "fixed",
        /* Left-aligned with footer CONTACT / navbar logo (20px from edge) */
        left: "20px",
        /* Vertically centered on screen */
        top: "50%",
        transform: "translateY(-50%)",
        zIndex: 40,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      {label.split("").map((char, i) => (
        <span
          key={i}
          style={{
            fontFamily: "var(--font-overpass-mono), 'Overpass Mono', monospace",
            fontSize: "18px",
            fontWeight: 400,
            color: "#FFFFFF",
            lineHeight: "1.5",
            display: "block",
            textAlign: "center",
          }}
        >
          {char}
        </span>
      ))}
    </div>
  )
}
