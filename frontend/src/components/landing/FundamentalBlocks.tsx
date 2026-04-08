"use client"

import { useRouter } from "next/navigation"
import { useState, useCallback, useRef, useEffect } from "react"
import { useAuth } from "@/context/AuthContext"

/* ——— Feature data ——— */
const FEATURES = [
  {
    title: "Multimodality",
    subtitle:
      "We bring multimodality into learning so ideas are not limited to plain text. We can generate 20+ block types, including charts, diagrams, animations, tables, and more, so each concept can be understood in the format that fits it best.",
    video: "/assets/multimodality.mp4",
    home: { top: "5%", right: "12%" } as React.CSSProperties,
  },
  {
    title: "NEVER LOSE CONTEXT",
    subtitle: "Traditional chat turns learning into a long scroll where you forget where you were. With the block interface, your main block stays visible and subblocks branch out, so you can track your progress and jump back anytime.",
    video: "/assets/neverlostcontext.mp4",
    home: { top: "50%", left: "16%" } as React.CSSProperties,
  },
  {
    title: "ADAPTIVE LEARNING",
    subtitle: "As you learn, the system remembers your background / levels and what you have already learned across the blocks you've created. Each new block you create is tailored to your current understanding, so the explanation stays consistent and picks up exactly where you left off.",
    video: "/assets/adaptivelearning.mp4",
    home: { top: "95%", right: "16%" } as React.CSSProperties,
  },
]

/* ——— Hexagon constants ——— */
const HEX_SIZE = 50
const HEX_VB = `0 0 ${HEX_SIZE} ${HEX_SIZE}`
const HEX_POINTS = "48,25 36.5,44.9 13.5,44.9 2,25 13.5,5.1 36.5,5.1"

function PauseIcon() {
  return (
    <>
      <rect x="18" y="17" width="5" height="16" rx="1" fill="#000000" />
      <rect x="27" y="17" width="5" height="16" rx="1" fill="#000000" />
    </>
  )
}

function PlayIcon() {
  return <polygon points="21,16 21,34 35,25" fill="#000000" />
}

/* ——— Static hex button — scales slightly on hover ——— */
function HexBlock({
  state,
  homeStyle,
  onMouseEnter,
  onMouseLeave,
  onHexClick,
}: {
  state: "default" | "playing" | "paused"
  homeStyle: React.CSSProperties
  onMouseEnter: () => void
  onMouseLeave: () => void
  onHexClick: () => void
}) {
  const active = state !== "default"
  const [hovered, setHovered] = useState(false)

  return (
    <div
      style={{
        position: "absolute",
        ...homeStyle,
        zIndex: 10,
      }}
    >
      <button
        type="button"
        onPointerEnter={(e) => {
          setHovered(true)
          /* Touch/stylus: activation is via click so we do not double-toggle pause */
          if (e.pointerType === "mouse") onMouseEnter()
        }}
        onPointerLeave={(e) => {
          setHovered(false)
          /* Touch lift would clear the overlay; mouse-only leave hides preview */
          if (e.pointerType === "mouse") onMouseLeave()
        }}
        onClick={onHexClick}
        style={{
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          width: `${HEX_SIZE}px`,
          height: `${HEX_SIZE}px`,
          outline: "none",
          touchAction: "manipulation",
          transform: hovered || active ? "scale(1.15)" : "scale(1)",
          transition: "transform 0.25s ease-out",
        }}
      >
        <svg
          width={HEX_SIZE}
          height={HEX_SIZE}
          viewBox={HEX_VB}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: "block", width: "100%", height: "100%", overflow: "visible" }}
        >
          <polygon
            points={HEX_POINTS}
            fill={active ? "#FFFFFF" : "rgba(255, 255, 255, 0.3)"}
            stroke="#FFFFFF"
            strokeWidth="1"
            style={{
              filter: active
                ? "drop-shadow(0px 0px 12px rgba(255, 255, 255, 0.9))"
                : "drop-shadow(0px 0px 8px rgba(255, 255, 255, 0.6))",
              transition: "fill 0.3s ease-out, filter 0.3s ease-out",
            }}
          />
          {state === "playing" && <PauseIcon />}
          {state === "paused" && <PlayIcon />}
        </svg>
      </button>
    </div>
  )
}

/* ——— Background stars (non-interactive, higher density) ——— */
function StarField() {
  /* Generate stars only on the client to avoid SSR/hydration mismatch from Math.random() */
  const [stars, setStars] = useState<{ x: number; y: number; size: number; opacity: number; dur: number; delay: number }[]>([])

  useEffect(() => {
    /* One-time client-side initialization — safe to set state here */
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setStars(
      Array.from({ length: 120 }, () => ({
        x: Math.random() * 100,
        y: Math.random() * 100,
        size: 0.8 + Math.random() * 2.5,
        opacity: 0.15 + Math.random() * 0.55,
        dur: 2 + Math.random() * 5,
        delay: Math.random() * 5,
      }))
    )
  }, [])

  if (stars.length === 0) return null

  const keyframes = stars.map(
    (s, i) => `@keyframes tw${i}{0%,100%{opacity:${s.opacity}}50%{opacity:${s.opacity * 0.12}}}`
  ).join("")

  return (
    <>
      <style>{keyframes}</style>
      {stars.map((s, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: `${s.size}px`,
            height: `${s.size}px`,
            borderRadius: "50%",
            background: "#FFFFFF",
            filter: s.size > 2 ? `blur(${s.size * 0.4}px)` : "none",
            animation: `tw${i} ${s.dur}s ease-in-out ${s.delay}s infinite`,
            pointerEvents: "none",
          }}
        />
      ))}
    </>
  )
}

/* ——— Shooting stars — top-right to bottom-left across full section ——— */
function ShootingStars() {
  /* Generate meteors only on the client to avoid SSR/hydration mismatch */
  const [meteors, setMeteors] = useState<{ id: number; startX: number; startY: number; length: number; width: number; dur: number; delay: number; pause: number; color: string; travel: number }[]>([])

  useEffect(() => {
    /* One-time client-side initialization — safe to set state here */
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setMeteors(
      Array.from({ length: 5 }, (_, i) => {
        const color = ["#FFFFFF", "#E0E0FF", "#FFE0C0", "#FFD8E0", "#D8E0FF"][i % 5]
        const length = 80 + Math.random() * 60
        return {
          id: i,
          startX: 65 + Math.random() * 35,
          startY: -2 + Math.random() * 15,
          length,
          width: 1 + Math.random() * 0.8,
          dur: 1.2 + Math.random() * 1,
          delay: 2 + i * 6 + Math.random() * 6,
          pause: 10 + Math.random() * 16,
          color,
          travel: 1800,
        }
      })
    )
  }, [])

  if (meteors.length === 0) return null

  /*
   * The wrapper is rotated 135deg so the streak travels
   * from top-right toward bottom-left.
   * Gradient: transparent → color (tail on the right = trailing edge)
   */
  const keyframes = meteors.map((m) => {
    const flyPct = Math.max(6, Math.round((m.dur / (m.dur + m.pause)) * 100))
    return `@keyframes meteor${m.id}{
      0%{opacity:0;transform:translateX(0)}
      1%{opacity:0.6}
      ${flyPct}%{opacity:0;transform:translateX(${m.travel}px)}
      100%{opacity:0;transform:translateX(${m.travel}px)}
    }`
  }).join("\n")

  return (
    <>
      <style>{keyframes}</style>
      {meteors.map((m) => (
        <div
          key={m.id}
          style={{
            position: "absolute",
            left: `${m.startX}%`,
            top: `${m.startY}%`,
            transform: "rotate(135deg)", /* top-right → bottom-left */
            transformOrigin: "0 0",
            pointerEvents: "none",
          }}
        >
          {/* Streak: gradient trails behind (transparent left = leading edge, color right = tail) */}
          <div
            style={{
              width: `${m.length}px`,
              height: `${m.width}px`,
              background: `linear-gradient(90deg, transparent, ${m.color})`,
              opacity: 0,
              borderRadius: "2px",
              filter: `blur(0.5px) drop-shadow(0px 0px 4px ${m.color})`,
              animation: `meteor${m.id} ${m.dur + m.pause}s linear ${m.delay}s infinite`,
            }}
          />
        </div>
      ))}
    </>
  )
}

export function FundamentalBlocks() {
  const router = useRouter()
  const { user, loading, openLoginModal } = useAuth()
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [locked, setLocked] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const featureVideoRef = useRef<HTMLVideoElement>(null)
  const [visible, setVisible] = useState(false)

  const handleExplore = useCallback(() => {
    if (loading) return
    if (!user) {
      openLoginModal("Sign in to explore First Principle.", "/app")
      return
    }
    router.push("/app")
  }, [loading, user, openLoginModal, router])

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setVisible(true); io.disconnect() } },
      { threshold: 0.01, rootMargin: "-15% 0px -15% 0px" }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const handleMouseEnter = useCallback((i: number) => {
    if (locked && activeIdx === i) return
    setActiveIdx(i)
    setPaused(false)
    setLocked(false)
  }, [locked, activeIdx])

  const handleMouseLeave = useCallback(() => {
    if (!locked) {
      setActiveIdx(null)
      setPaused(false)
    }
  }, [locked])

  const handleHexClick = useCallback(
    (i: number) => {
      if (activeIdx !== i) {
        setActiveIdx(i)
        setPaused(false)
        setLocked(false)
        return
      }
      setPaused((prev) => {
        const next = !prev
        setLocked(next)
        return next
      })
    },
    [activeIdx]
  )

  const getState = (i: number): "default" | "playing" | "paused" => {
    if (activeIdx !== i) return "default"
    return paused ? "paused" : "playing"
  }

  useEffect(() => {
    const v = featureVideoRef.current
    if (!v || activeIdx === null) return
    if (paused) {
      v.pause()
    } else {
      void v.play().catch(() => {})
    }
  }, [activeIdx, paused])

  /* Warm HTTP cache once the section is visible so the first hover/tap starts faster */
  useEffect(() => {
    if (!visible) return
    const warm: HTMLVideoElement[] = []
    for (const feat of FEATURES) {
      if (!feat.video) continue
      const v = document.createElement("video")
      v.preload = "auto"
      v.muted = true
      v.playsInline = true
      v.src = feat.video
      warm.push(v)
    }
    return () => {
      for (const v of warm) {
        v.removeAttribute("src")
        v.load()
      }
    }
  }, [visible])

  return (
    <section
      ref={sectionRef}
      style={{
        background: "#000000",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        position: "relative",
        paddingTop: "50px",
        paddingBottom: "60px",
        minHeight: "100vh",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      {/* ——— Stars wrapper — contains stars + content, stops before the separation line ——— */}
      <div style={{ position: "relative", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", overflow: "hidden" }}>
      {/* Background stars + shooting stars — clipped to this wrapper */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }}>
        <StarField />
        <ShootingStars />
      </div>

      {/* Title */}
      <h2
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "40px",
          fontWeight: 700,
          color: "#FFFFFF",
          textAlign: "center",
          margin: 0,
          position: "relative",
          zIndex: 1,
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(24px)",
          transition: "opacity 0.9s ease-out 0.15s, transform 0.9s ease-out 0.15s",
        }}
      >
        Fundamental Blocks
      </h2>

      {/* Subtitle */}
      <p
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "22px",
          fontWeight: 400,
          color: "#FFFFFF",
          textAlign: "center",
          margin: 0,
          marginTop: "12px",
          padding: "0 40px",
          whiteSpace: "nowrap",
          position: "relative",
          zIndex: 1,
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(24px)",
          transition: "opacity 0.9s ease-out 0.35s, transform 0.9s ease-out 0.35s",
        }}
      >
        We built a block interface that aligns with people&apos;s intuition and First Principle reasoning.
      </p>

      {/* Center area */}
      <div
        style={{
          position: "relative",
          width: "100%",
          display: "flex",
          justifyContent: "center",
          marginTop: "70px",
          zIndex: 1,
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(30px)",
          transition: "opacity 1s ease-out 0.55s, transform 1s ease-out 0.55s",
        }}
      >
        {/* Logo-anchored container */}
        <div style={{ position: "relative", width: "340px", height: "390px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/logo.svg"
            alt=""
            style={{
              width: "100%",
              height: "100%",
              filter: "blur(10px)",
              opacity: activeIdx !== null ? 0.15 : 0.6,
              userSelect: "none",
              pointerEvents: "none",
              transition: "opacity 0.4s ease-out",
            }}
          />

          {/* EXPLORE button — centered on logo */}
          {activeIdx === null && (
            <button
              onClick={handleExplore}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: "translate(-50%, -50%)",
                fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                fontSize: "50px",
                fontWeight: 400,
                lineHeight: "63px",
                textAlign: "center",
                color: "#FFFFFF",
                textShadow: "0px 4px 4px rgba(0, 0, 0, 0.25)",
                filter: "blur(2px)",
                transition: "filter 0.3s ease-out",
                cursor: "pointer",
                background: "transparent",
                border: "none",
                padding: 0,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.filter = "blur(0px)"
                const line = e.currentTarget.querySelector("span") as HTMLElement
                if (line) line.style.opacity = "1"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.filter = "blur(2px)"
                const line = e.currentTarget.querySelector("span") as HTMLElement
                if (line) line.style.opacity = "0"
              }}
            >
              EXPLORE
              <span
                style={{
                  display: "block",
                  width: "98%",
                  height: "3px",
                  background: "#FFFFFF",
                  margin: "4px auto 0",
                  opacity: 0,
                  transition: "opacity 0.3s ease-out",
                }}
              />
            </button>
          )}
        </div>

        {/* Feature content overlay */}
        {activeIdx !== null && (
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "-15px",
              transform: "translateX(-50%)",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              pointerEvents: "none",
            }}
          >
            <div
              key={`video-${activeIdx}`}
              style={{
                width: "750px",
                maxWidth: "80vw",
                aspectRatio: "873 / 441",
                borderRadius: "12px",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                animation: "featureFadeIn 0.5s ease-out both",
              }}
            >
              {FEATURES[activeIdx].video ? (
                <video
                  ref={featureVideoRef}
                  muted
                  loop
                  playsInline
                  preload="auto"
                  disablePictureInPicture
                  onCanPlay={() => {
                    if (!paused) void featureVideoRef.current?.play().catch(() => {})
                  }}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    display: "block",
                  }}
                  aria-label={`${FEATURES[activeIdx].title} demo`}
                >
                  <source src={FEATURES[activeIdx].video} type="video/mp4" />
                </video>
              ) : (
                <span
                  style={{
                    fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                    fontSize: "16px",
                    color: "rgba(255, 255, 255, 0.2)",
                  }}
                >
                  Video coming soon
                </span>
              )}
            </div>
            <h3
              key={`title-${activeIdx}`}
              style={{
                fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                fontSize: "28px",
                fontWeight: 400,
                color: "#FFFFFF",
                margin: 0,
                marginTop: "14px",
                textAlign: "left",
                textTransform: "uppercase",
                animation: "featureFadeIn 0.5s ease-out 0.1s both",
              }}
            >
              {FEATURES[activeIdx].title}
            </h3>
            <p
              key={`desc-${activeIdx}`}
              style={{
                fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                fontSize: "17px",
                fontWeight: 400,
                color: "rgba(255, 255, 255, 0.7)",
                margin: 0,
                marginTop: "6px",
                textAlign: "left",
                animation: "featureFadeIn 0.5s ease-out 0.2s both",
              }}
            >
              {FEATURES[activeIdx].subtitle}
            </p>
          </div>
        )}

        {/* ——— 3 Hexagon blocks (static position, scale on hover) ——— */}
        {FEATURES.map((feat, i) => (
          <HexBlock
            key={i}
            state={getState(i)}
            homeStyle={feat.home}
            onMouseEnter={() => handleMouseEnter(i)}
            onMouseLeave={handleMouseLeave}
            onHexClick={() => handleHexClick(i)}
          />
        ))}

        {/* Animation keyframes */}
        <style>{`
          @keyframes featureFadeIn {
            from { opacity: 0; transform: translateY(16px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `}</style>
      </div>

      {/* Bottom spacing inside stars wrapper — stars fill this area */}
      <div style={{ height: "250px", width: "100%", flexShrink: 0 }} />
      </div>{/* ← close stars wrapper */}

      {/* Separation line — outside stars wrapper, no stars here */}
      <div
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "center",
          position: "relative",
          zIndex: 1,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/seperation.svg"
          alt=""
          style={{
            width: "100%",
            maxWidth: "1512px",
            height: "auto",
            display: "block",
          }}
        />
      </div>
    </section>
  )
}
