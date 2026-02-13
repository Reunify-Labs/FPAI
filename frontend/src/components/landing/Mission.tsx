"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

const MISSION_TEXT =
  "Our mission is to bring back the creative mind of humanity through curiosity, deep understanding of how things work, and the courage to build and innovate."

/* ——— Drip data ——— */
const DRIPS = [
  { left: 3, w: "2px", h: "180px", o: 0.35 },
  { left: 8, w: "3px", h: "240px", o: 0.25 },
  { left: 14, w: "1.5px", h: "140px", o: 0.3 },
  { left: 19, w: "2.5px", h: "200px", o: 0.2 },
  { left: 25, w: "2px", h: "260px", o: 0.3 },
  { left: 31, w: "1.5px", h: "160px", o: 0.25 },
  { left: 37, w: "3px", h: "220px", o: 0.35 },
  { left: 42, w: "2px", h: "190px", o: 0.2 },
  { left: 48, w: "2.5px", h: "250px", o: 0.3 },
  { left: 53, w: "1.5px", h: "170px", o: 0.25 },
  { left: 58, w: "3px", h: "230px", o: 0.35 },
  { left: 63, w: "2px", h: "150px", o: 0.2 },
  { left: 69, w: "2.5px", h: "210px", o: 0.3 },
  { left: 74, w: "1.5px", h: "270px", o: 0.25 },
  { left: 80, w: "2px", h: "185px", o: 0.35 },
  { left: 85, w: "3px", h: "240px", o: 0.2 },
  { left: 90, w: "2px", h: "160px", o: 0.3 },
  { left: 95, w: "1.5px", h: "200px", o: 0.25 },
]

/* Hoverable gap block between two adjacent drip streaks */
function GapBlock({ leftPct, widthPct, height }: { leftPct: number; widthPct: number; height: string }) {
  const [hovered, setHovered] = useState(false)
  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "absolute",
        top: 0,
        left: `${leftPct}%`,
        width: `${widthPct}%`,
        height,
        cursor: "default",
        zIndex: 3,
      }}
    >
      {/* Glow overlay — fades in on hover */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(to bottom, rgba(255, 255, 255, 0.2) 0%, rgba(196, 117, 0, 0.25) 25%, rgba(196, 117, 0, 0.06) 65%, transparent 100%)",
          filter: "blur(8px)",
          opacity: hovered ? 1 : 0,
          transition: "opacity 0.4s ease-out",
          pointerEvents: "none",
        }}
      />
    </div>
  )
}

/* Renders drip streaks + hoverable gap blocks between them */
function DripStreaks() {
  /* Build gap blocks from adjacent drip pairs */
  const gaps = DRIPS.slice(0, -1).map((drip, i) => {
    const next = DRIPS[i + 1]
    const tallest = Math.max(parseInt(drip.h), parseInt(next.h))
    return {
      leftPct: drip.left,
      widthPct: next.left - drip.left,
      height: `${tallest}px`,
    }
  })

  return (
    <>
      {/* Gap blocks — hoverable zones between drips */}
      {gaps.map((g, i) => (
        <GapBlock key={`gap-${i}`} leftPct={g.leftPct} widthPct={g.widthPct} height={g.height} />
      ))}
      {/* Drip streaks themselves */}
      {DRIPS.map((drip, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            top: 0,
            left: `${drip.left}%`,
            width: drip.w,
            height: drip.h,
            background: `linear-gradient(to bottom, rgba(255, 255, 255, ${drip.o * 0.8}) 0%, rgba(196, 117, 0, ${drip.o}) 20%, rgba(196, 117, 0, ${drip.o * 0.3}) 60%, transparent 100%)`,
            filter: "blur(4px)",
            pointerEvents: "none",
          }}
        />
      ))}
    </>
  )
}

export function Mission() {
  const textRef = useRef<HTMLParagraphElement>(null)
  const charsRef = useRef<HTMLSpanElement[]>([])
  const sectionRef = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)

  /* Intro: observe when section enters viewport — fires once.
     rootMargin "-15% 0px" means it only triggers when the section's top edge
     is 15% past the viewport bottom — so the user is well into scrolling. */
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

  /* Split text into characters, preserving spaces */
  const chars = MISSION_TEXT.split("")

  useEffect(() => {
    const textEl = textRef.current
    if (!textEl) return

    const update = () => {
      const rect = textEl.getBoundingClientRect()
      const viewH = window.innerHeight

      /* Reveal starts when the text top enters the bottom of the viewport,
         and completes when the text center reaches the viewport center.
         This makes the animation start much earlier. */
      const revealStart = viewH          // text top at viewport bottom
      const revealEnd = viewH * 0.4      // text top at 40% from top (well before center)

      const raw = (revealStart - rect.top) / (revealStart - revealEnd)
      const progress = Math.max(0, Math.min(1, raw))

      /* How many characters to fully reveal */
      const total = charsRef.current.length
      const revealCount = progress * total

      for (let i = 0; i < total; i++) {
        const span = charsRef.current[i]
        if (!span) continue
        const charProgress = Math.max(0, Math.min(1, revealCount - i))
        const opacity = 0.15 + charProgress * 0.85
        span.style.opacity = String(opacity)
      }
    }

    window.addEventListener("scroll", update, { passive: true })
    update()

    return () => window.removeEventListener("scroll", update)
  }, [])

  return (
    <section
      ref={sectionRef}
      style={{
        background: "#000000",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        paddingTop: "141px",
        paddingBottom: "80px",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Light dripping from top — blocks between drips glow on hover */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "300px",
          overflow: "hidden",
        }}
      >
        {/* Bright white edge line */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "3px",
            background: "rgba(255, 255, 255, 0.6)",
            filter: "blur(2px)",
            pointerEvents: "none",
          }}
        />
        {/* White glow halo just below the edge */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "30px",
            background: "linear-gradient(to bottom, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.05) 60%, transparent 100%)",
            filter: "blur(6px)",
            pointerEvents: "none",
          }}
        />
        {/* Warm wash */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            background: "linear-gradient(to bottom, rgba(255, 255, 255, 0.1) 0%, rgba(196, 117, 0, 0.12) 15%, rgba(196, 117, 0, 0.03) 50%, transparent 100%)",
            filter: "blur(12px)",
            pointerEvents: "none",
          }}
        />
        {/* Drip streaks + hoverable gap blocks between them */}
        <DripStreaks />
      </div>

      {/* Title */}
      <h2
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "18px",
          fontWeight: 400,
          letterSpacing: "0.15em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.5)",
          textAlign: "center",
          margin: 0,
          marginBottom: "40px",
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(20px)",
          transition: "opacity 0.9s ease-out 0.15s, transform 0.9s ease-out 0.15s",
        }}
      >
        AI For Innovators
      </h2>

      {/* Mission text — each character opacity driven by scroll */}
      <p
        ref={textRef}
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "40px",
          fontWeight: 400,
          lineHeight: 1.6,
          textAlign: "center",
          maxWidth: "1000px",
          padding: "0 40px",
          margin: 0,
          color: "#FFFFFF",
        }}
      >
        {chars.map((char, i) => (
          <span
            key={i}
            ref={(el) => {
              if (el) charsRef.current[i] = el
            }}
            style={{ opacity: 0.15 }}
          >
            {char}
          </span>
        ))}
      </p>

      {/* LEARN MORE — understated, matches section tone */}
      <Link
        href="/about"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: "96px",
          padding: "14px 32px",
          fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
          fontSize: "12px",
          fontWeight: 500,
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.7)",
          background: "transparent",
          border: "1px solid rgba(255, 255, 255, 0.15)",
          borderRadius: "2px",
          textDecoration: "none",
          transition: "color 0.25s ease, border-color 0.25s ease, background 0.25s ease, box-shadow 0.25s ease",
        }}
        onMouseEnter={(e) => {
          const el = e.currentTarget
          el.style.color = "#FFFFFF"
          el.style.borderColor = "rgba(196, 117, 0, 0.5)"
          el.style.background = "rgba(196, 117, 0, 0.06)"
          el.style.boxShadow = "0 0 20px rgba(196, 117, 0, 0.15)"
        }}
        onMouseLeave={(e) => {
          const el = e.currentTarget
          el.style.color = "rgba(255, 255, 255, 0.7)"
          el.style.borderColor = "rgba(255, 255, 255, 0.15)"
          el.style.background = "transparent"
          el.style.boxShadow = "none"
        }}
      >
        Learn more
      </Link>

      {/* Separation line */}
      <div
        style={{
          marginTop: "141px",
          width: "100%",
          display: "flex",
          justifyContent: "center",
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
