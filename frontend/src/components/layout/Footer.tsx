"use client"

import { useState, useRef, useEffect } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"

/* ——— Animated sound wave icon ———
   Unmuted: 5 bars oscillate at different phases (smooth sine wave motion)
   Muted:   all bars collapse to a flat line (no amplitude)
*/
function SoundWaveIcon({ muted }: { muted: boolean }) {
  const bars = [
    { delay: "0s" },
    { delay: "0.15s" },
    { delay: "0.3s" },
    { delay: "0.45s" },
    { delay: "0.6s" },
  ]
  const barWidth = 2
  const gap = 2.5
  const totalWidth = bars.length * barWidth + (bars.length - 1) * gap
  const centerY = 11 // center of the 22px viewBox

  return (
    <svg
      width="22"
      height="22"
      viewBox={`0 0 ${totalWidth} 22`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="relative z-10"
    >
      <style>{`
        @keyframes wave {
          0%, 100% { transform: scaleY(0.3); }
          50% { transform: scaleY(1); }
        }
      `}</style>
      {bars.map((bar, i) => {
        const x = i * (barWidth + gap)
        return (
          <rect
            key={i}
            x={x}
            y={centerY - 7}
            width={barWidth}
            height={14}
            rx={1}
            fill="white"
            style={{
              transformOrigin: `${x + barWidth / 2}px ${centerY}px`,
              animation: muted ? "none" : `wave 0.8s ease-in-out ${bar.delay} infinite`,
              transform: muted ? "scaleY(0.15)" : undefined,
              transition: "transform 0.3s ease-out",
            }}
          />
        )
      })}
    </svg>
  )
}

/* ——— Figma Glass values ———
   Light: -45°, 80%  →  specular highlight at 135deg CSS, high intensity
   Refraction: 80    →  strong backdrop blur (16px)
   Depth: 31         →  moderate inner/outer shadow layers
   Dispersion: 50    →  medium chromatic fringe (blue→red shift)
   Frost: 4          →  very subtle frosted overlay
   Splay: 8          →  tight glow spread
*/

/* Specular (Light -45°/80%) + Dispersion (50) overlay layers */
function GlassOverlays() {
  return (
    <>
      {/* Specular highlight — Light at -45° (CSS 135deg), 80% brightness */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          borderRadius: "inherit",
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 35%, transparent 55%, transparent 100%)",
        }}
      />
      {/* Dispersion — chromatic fringe: cool blue edge → warm red edge */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          borderRadius: "inherit",
          background:
            "linear-gradient(135deg, rgba(140,180,255,0.07) 0%, transparent 30%, transparent 70%, rgba(255,160,140,0.07) 100%)",
        }}
      />
      {/* Frost — very subtle frosted fill (Frost: 4) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          borderRadius: "inherit",
          background: "rgba(255,255,255,0.015)",
        }}
      />
    </>
  )
}

/* Shared glass background — Refraction 80 / Depth 31 / Splay 8 */
const glassBase: React.CSSProperties = {
  background: "rgba(0, 0, 0, 0.004)",
  backdropFilter: "blur(16px)",
  WebkitBackdropFilter: "blur(16px)",
  boxShadow:
    /* Outer glow — Splay 8, white tint */
    "0px 0px 4px rgba(255,255,255,0.9), " +
    /* Depth — soft outer shadow */
    "0px 2px 8px rgba(0,0,0,0.25), " +
    /* Inner highlight — top edge light reflection */
    "inset 0px 1px 1px rgba(255,255,255,0.08), " +
    /* Inner depth — bottom edge shadow */
    "inset 0px -1px 1px rgba(0,0,0,0.12)",
  border: "1px solid rgba(255,255,255,0.06)",
  borderRadius: "55px",
}

/* Shared font */
const fontStyle: React.CSSProperties = {
  fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
  fontWeight: 400,
  color: "#FFFFFF",
}

/* Social link placeholders */
const socials = [
  { label: "@", href: "mailto:wjustinliao@gmail.com", title: "Email" },
  { label: "X", href: "https://x.com/reunifylabs", title: "X / Twitter" },
  { label: "L", href: "https://www.linkedin.com/company/reunify-labs/", title: "LinkedIn" },
  { label: "I", href: "https://www.instagram.com/reunify_labs/", title: "Instagram" },
]

export function Footer() {
  const pathname = usePathname()
  const isAppPage = pathname.startsWith("/app")

  const [muted, setMuted] = useState(false)
  const [contactHovered, setContactHovered] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  /* Create audio on mount — but NEVER on /app pages.
     Plays once per page load on landing/about/team pages, starts unmuted.
     If the user later navigates to /app the audio is paused and listeners removed. */
  useEffect(() => {
    /* Skip audio entirely when starting on /app */
    if (isAppPage) return

    const audio = new Audio("/assets/MUSIC.mp3")
    audio.loop = false
    audio.muted = false
    audioRef.current = audio

    /* Cleanup helpers — shared between autoplay fallback and unmount */
    const removeListeners = () => {
      document.removeEventListener("click", startOnInteraction)
      document.removeEventListener("keydown", startOnInteraction)
      document.removeEventListener("touchstart", startOnInteraction)
    }

    const startOnInteraction = () => {
      if (audioRef.current && audioRef.current.paused) {
        audioRef.current.play().catch(() => {})
      }
      removeListeners()
    }

    /* Try autoplay — browsers may block unmuted autoplay */
    audio.play().catch(() => {
      /* Blocked — start on first user interaction anywhere on the page */
      document.addEventListener("click", startOnInteraction, { once: true })
      document.addEventListener("keydown", startOnInteraction, { once: true })
      document.addEventListener("touchstart", startOnInteraction, { once: true })
    })

    return () => {
      removeListeners()
      audio.pause()
      audio.src = ""
      audioRef.current = null
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- only run on mount */
  }, [])

  /* Pause audio when navigating INTO /app from another page */
  useEffect(() => {
    if (!audioRef.current) return
    if (isAppPage && !audioRef.current.paused) {
      audioRef.current.pause()
    }
  }, [isAppPage])

  /* Sync mute state to the audio element */
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted
    }
  }, [muted])

  return (
    <footer
      style={{
        position: "fixed",
        bottom: "0",
        left: "0",
        width: "100%",
        zIndex: 40,
        paddingLeft: "20px",
        paddingRight: "20px",
        paddingBottom: "20px",
        boxSizing: "border-box",
        margin: 0,
        /* Relative so the absolutely-centered copyright can anchor here */
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      {/* ——— Left: CONTACT ———
          Simple flex layout. Two adjustable spacings:
            1. marginLeft on icons container = gap between CONTACT and @
            2. gap on icons container = gap between @, X, L, I
      */}
      <div
        style={{
          ...glassBase,
          position: "relative",
          height: "45px",
          /* Default width: 131px | Hover width: 350px */
          width: contactHovered ? "365px" : "131px",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          /* Left/right padding — same as © Reunify Labs */
          paddingLeft: "25px",
          paddingRight: "25px",
          boxSizing: "border-box",
          cursor: "pointer",
          filter: contactHovered
            ? "drop-shadow(0px 0px 8px rgba(255, 255, 255, 0.5))"
            : "none",
          transition: "width 0.3s ease-out, filter 0.3s ease-out",
        }}
        onMouseEnter={() => setContactHovered(true)}
        onMouseLeave={() => setContactHovered(false)}
      >
        <GlassOverlays />
        {/* CONTACT — always first, never moves */}
        <span
          className="relative z-10"
          style={{
            ...fontStyle,
            fontSize: "18px",
            lineHeight: "45px",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          CONTACT
        </span>

        {/* Social icons container */}
        <div
          className="relative z-10"
          style={{
            display: "flex",
            alignItems: "center",
            flexShrink: 0,
            /* ↓ Gap between CONTACT and @ — adjust this */
            marginLeft: "40px",
            /* ↓ Gap between @, X, L, I — adjust this */
            gap: "45px",
            opacity: contactHovered ? 1 : 0,
            transition: "opacity 0.3s ease-out",
            pointerEvents: contactHovered ? "auto" : "none",
          }}
        >
          {socials.map((s) => (
            <Link
              key={s.label}
              href={s.href}
              title={s.title}
              className="hover:opacity-70 transition-opacity duration-200"
              style={{
                ...fontStyle,
                fontSize: "22px",
                lineHeight: "45px",
                ...(s.label === "@" ? { position: "relative" as const, top: "-2px" } : {}),
              }}
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ——— Center: © Reunify Labs ———
          Absolutely centered on the footer so it never shifts
          when CONTACT expands on the left.
      */}
      <div
        className="relative flex items-center justify-center overflow-hidden"
        style={{
          ...glassBase,
          height: "45px",
          paddingLeft: "25px",
          paddingRight: "25px",
          /* Absolute centering — stays fixed in the middle */
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        <GlassOverlays />
        <span
          className="relative z-10"
          style={{
            ...fontStyle,
            fontSize: "18px",
            lineHeight: "24px",
            whiteSpace: "nowrap",
          }}
        >
          © Reunify Labs
        </span>
      </div>

      {/* ——— Right: Sound toggle (circle glass) ——— */}
      <button
        onClick={() => {
          setMuted((prev) => {
            const next = !prev
            /* If unmuting, ensure audio is playing (in case autoplay was blocked) */
            if (!next && audioRef.current && audioRef.current.paused) {
              audioRef.current.play().catch(() => {})
            }
            return next
          })
        }}
        className="relative flex items-center justify-center overflow-hidden transition-all duration-200 hover:scale-105"
        style={{
          ...glassBase,
          width: "45px",
          height: "45px",
          borderRadius: "50%",
          cursor: "pointer",
          /* Strip default button styling that causes the arc artifact */
          border: "none",
          outline: "none",
          padding: 0,
        }}
        aria-label={muted ? "Unmute sound" : "Mute sound"}
      >
        <GlassOverlays />
        <SoundWaveIcon muted={muted} />
      </button>
    </footer>
  )
}
