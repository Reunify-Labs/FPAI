"use client"

import { useState, useRef, useEffect } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { useIsMobile } from "@/hooks/useIsMobile"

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
  const centerY = 11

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

function GlassOverlays() {
  return (
    <>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          borderRadius: "inherit",
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 35%, transparent 55%, transparent 100%)",
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          borderRadius: "inherit",
          background:
            "linear-gradient(135deg, rgba(140,180,255,0.07) 0%, transparent 30%, transparent 70%, rgba(255,160,140,0.07) 100%)",
        }}
      />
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

const glassBase: React.CSSProperties = {
  background: "rgba(0, 0, 0, 0.004)",
  backdropFilter: "blur(16px)",
  WebkitBackdropFilter: "blur(16px)",
  boxShadow:
    "0px 0px 4px rgba(255,255,255,0.9), " +
    "0px 2px 8px rgba(0,0,0,0.25), " +
    "inset 0px 1px 1px rgba(255,255,255,0.08), " +
    "inset 0px -1px 1px rgba(0,0,0,0.12)",
  border: "1px solid rgba(255,255,255,0.06)",
  borderRadius: "55px",
}

const fontStyle: React.CSSProperties = {
  fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
  fontWeight: 400,
  color: "#FFFFFF",
}

const socials = [
  { label: "@", href: "mailto:wjustinliao@gmail.com", title: "Email" },
  { label: "X", href: "https://x.com/reunifylabs", title: "X / Twitter" },
  { label: "L", href: "https://www.linkedin.com/company/reunify-labs/", title: "LinkedIn" },
  { label: "I", href: "https://www.instagram.com/reunify_labs/", title: "Instagram" },
]

type SharedMusicState = {
  audio: HTMLAudioElement
  muted: boolean
  hasStartedThisSession: boolean
  wasPlayingBeforeAppRoute: boolean
}

declare global {
  interface Window {
    __fpaiMusicState?: SharedMusicState
  }
}

function getMusicState(): SharedMusicState | null {
  if (typeof window === "undefined") return null
  if (!window.__fpaiMusicState) {
    const audio = new Audio("/assets/MUSIC.mp3")
    audio.loop = false
    window.__fpaiMusicState = {
      audio,
      muted: false,
      hasStartedThisSession: false,
      wasPlayingBeforeAppRoute: false,
    }
  }
  return window.__fpaiMusicState
}

export function Footer() {
  const pathname = usePathname()
  const isMobile = useIsMobile(900)
  const isAppRoute = pathname.startsWith("/app") || pathname.startsWith("/session")

  const [muted, setMuted] = useState(false)
  const [contactHovered, setContactHovered] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const state = getMusicState()
    if (!state) return
    const audio = state.audio
    audioRef.current = audio
    audio.muted = state.muted
    setMuted(state.muted)

    const tryPlay = () => {
      const latest = getMusicState()
      if (!latest || latest.muted) return
      if (!latest.audio.paused || latest.audio.ended) return
      latest.audio.play().then(() => {
        latest.hasStartedThisSession = true
      }).catch(() => {})
    }

    const removeListeners = () => {
      document.removeEventListener("click", startOnInteraction)
      document.removeEventListener("keydown", startOnInteraction)
      document.removeEventListener("touchstart", startOnInteraction)
    }

    const startOnInteraction = () => {
      tryPlay()
      removeListeners()
    }

    if (!isAppRoute) {
      if (!state.hasStartedThisSession && !state.muted) {
        audio.play().then(() => {
          state.hasStartedThisSession = true
        }).catch(() => {
          document.addEventListener("click", startOnInteraction, { once: true })
          document.addEventListener("keydown", startOnInteraction, { once: true })
          document.addEventListener("touchstart", startOnInteraction, { once: true })
        })
      } else if (state.wasPlayingBeforeAppRoute) {
        tryPlay()
        state.wasPlayingBeforeAppRoute = false
      }
    }

    return () => {
      removeListeners()
    }
  }, [isAppRoute])

  useEffect(() => {
    const state = getMusicState()
    if (!state) return

    const audio = state.audio
    audioRef.current = audio

    if (isAppRoute && !audio.paused) {
      state.wasPlayingBeforeAppRoute = true
      audio.pause()
      return
    }

    if (!isAppRoute && state.wasPlayingBeforeAppRoute && !state.muted && !audio.ended && audio.paused) {
      audio.play().catch(() => {})
      state.wasPlayingBeforeAppRoute = false
    }
  }, [isAppRoute])

  useEffect(() => {
    const state = getMusicState()
    if (!state) return
    state.muted = muted
    state.audio.muted = muted
  }, [muted])

  /* Hide entirely on app-shell routes — these pages render their own chrome */
  if (isAppRoute) return null

  if (isMobile) {
    return (
      <footer
        style={{
          position: "fixed",
          bottom: "0",
          left: "0",
          width: "100%",
          zIndex: 40,
          padding: "0 10px 10px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            ...glassBase,
            height: "50px",
            borderRadius: "14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 12px",
            gap: "10px",
            overflow: "hidden",
          }}
        >
          <GlassOverlays />
          <a
            href="mailto:wjustinliao@gmail.com"
            style={{
              ...fontStyle,
              position: "relative",
              zIndex: 1,
              fontSize: "12px",
              letterSpacing: "0.08em",
            }}
          >
            CONTACT
          </a>

          <div style={{ display: "flex", alignItems: "center", gap: "12px", position: "relative", zIndex: 1 }}>
            {socials.slice(1).map((s) => (
              <Link
                key={s.label}
                href={s.href}
                title={s.title}
                style={{ ...fontStyle, fontSize: "14px", opacity: 0.8 }}
              >
                {s.label}
              </Link>
            ))}
          </div>

          <button
            onClick={() => {
              setMuted((prev) => {
                const next = !prev
                if (!next && audioRef.current && audioRef.current.paused) {
                  audioRef.current.play().catch(() => {})
                }
                return next
              })
            }}
            className="relative flex items-center justify-center overflow-hidden"
            style={{
              ...glassBase,
              width: "34px",
              height: "34px",
              borderRadius: "50%",
              cursor: "pointer",
              border: "none",
              outline: "none",
              padding: 0,
              flexShrink: 0,
            }}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
          >
            <GlassOverlays />
            <SoundWaveIcon muted={muted} />
          </button>
        </div>
      </footer>
    )
  }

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
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <div
        style={{
          ...glassBase,
          position: "relative",
          height: "45px",
          width: contactHovered ? "365px" : "131px",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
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

        <div
          className="relative z-10"
          style={{
            display: "flex",
            alignItems: "center",
            flexShrink: 0,
            marginLeft: "40px",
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

      <div
        className="relative flex items-center justify-center overflow-hidden"
        style={{
          ...glassBase,
          height: "45px",
          paddingLeft: "25px",
          paddingRight: "25px",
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

      <button
        onClick={() => {
          setMuted((prev) => {
            const next = !prev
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
