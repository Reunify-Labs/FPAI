"use client"

import { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react"
import { Overpass_Mono } from "next/font/google"

const overpassMono = Overpass_Mono({ subsets: ["latin"], weight: ["300", "400"] })

/* ——— 12 inspirational people + quotes (alphabetically sorted) ——— */
const PEOPLE = [
  {
    name: "Albert Einstein",
    quote: "\u201CThe whole of science is nothing more than a refinement of everyday thinking.\u201D",
  },
  {
    name: "Aristotle",
    quote: "\u201CThe first principles and the causes are most knowable; for by reason of these, and from these, all other things come to be known.\u201D",
  },
  {
    name: "Brian Chesky",
    quote: "\u201CFirst principle thinking gets you away from dogma, and dogma is the death of being an entrepreneur.\u201D",
  },
  {
    name: "Charlie Munger",
    quote: "\u201CIf the facts don\u2019t hang together on a latticework of theory, you don\u2019t have them in a usable form.\u201D",
  },
  {
    name: "Elon Musk",
    quote: "\u201CPhysics teaches you to reason from first principles rather than by analogy.\u201D",
  },
  {
    name: "Isaac Newton",
    quote: "\u201CHypotheses non fingo.\u201D",
  },
  {
    name: "Leonardo da Vinci",
    quote: "\u201CNature is the source of all true knowledge. She has her own logic, her own laws, she has no effect without cause nor invention without necessity.\u201D",
  },
  {
    name: "Nikola Tesla",
    quote: "\u201CThe most important product of a creative mind is an invention. Its ultimate aim is the rule of mind over nature and the use of its forces for the needs of mankind.\u201D",
  },
  {
    name: "Paul Graham",
    quote: "\u201CThe best kind of thinking, or more precisely the best proof that one has thought well, is to make good new things.\u201D",
  },
  {
    name: "Peter Thiel",
    quote: "\u201CSuccessful people find value in unexpected places, and they do this by thinking about business from first principles instead of formulas.\u201D",
  },
  {
    name: "Richard Feynman",
    quote: "\u201CThe first principle is that you must not fool yourself\u2014and you are the easiest person to fool.\u201D",
  },
  {
    name: "Sam Altman",
    quote: "\u201CThinking from first principles and trying to generate new ideas is fun.\u201D",
  },
]

const SLIDE_DURATION = 800 /* ms for the slide transition between names */
const PAUSE_DURATION = 5000 /* ms to stay on each name */

/* ——— Name block with stone texture — dynamic width ——— */
function NameBlock({
  name,
  isActive,
  onClick,
  blockRef,
}: {
  name: string
  isActive: boolean
  onClick: () => void
  blockRef?: React.Ref<HTMLButtonElement>
}) {
  const [hovered, setHovered] = useState(false)
  const lit = isActive || hovered

  return (
    <button
      ref={blockRef}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        flexShrink: 0,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "0",
        margin: "0",
        background: "none",
        border: "none",
        outline: "none",
        cursor: "pointer",
        /* Block is always fully opaque — the belt gradient must not bleed through */
        opacity: 1,
        /* Clip overflow on left/right/top so only bottom shadow is visible */
        overflow: "hidden",
        paddingBottom: lit ? "8px" : "0px",
      }}
    >
      <div
        style={{
          height: "108px",
          padding: "0 36px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundImage: `linear-gradient(0deg, ${lit ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.8)"}, ${lit ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.8)"}), url(/assets/stone_texture.jpg)`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          boxShadow: lit
            ? "0px 4px 5px rgba(255, 255, 255, 0.5)"
            : "none",
          transition: "box-shadow 0.35s ease-out",
          flexShrink: 0,
        }}
      >
        <span
          className={overpassMono.className}
          style={{
            fontSize: "30px",
            fontWeight: 300,
            lineHeight: "38px",
            color: lit ? "#FFFFFF" : "#000000",
            textAlign: "center",
            transition: "color 0.35s ease-out",
            whiteSpace: "nowrap",
          }}
        >
          {name}
        </span>
      </div>
    </button>
  )
}

export function Inspiration() {
  const sectionRef = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [quoteFade, setQuoteFade] = useState(true)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const centerBlockRef = useRef<HTMLButtonElement>(null)
  const beltInnerRef = useRef<HTMLDivElement>(null)
  const offsetRef = useRef(0) /* current translateX in px */
  const isFirstRender = useRef(true)

  /* Intro observer */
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

  /* Center the active block in the viewport */
  useLayoutEffect(() => {
    const belt = beltInnerRef.current
    const center = centerBlockRef.current
    if (!belt || !center) return

    /* Step 1: Remove any existing transform so we measure from the natural position */
    belt.style.transition = "none"
    belt.style.transform = "translateX(0px)"
    void belt.offsetHeight /* force reflow */

    /* Step 2: Measure where the center block is vs viewport center */
    const parentRect = belt.parentElement!.getBoundingClientRect()
    const centerRect = center.getBoundingClientRect()
    const parentMid = parentRect.left + parentRect.width / 2
    const blockMid = centerRect.left + centerRect.width / 2
    const needed = parentMid - blockMid

    if (isFirstRender.current) {
      /* First render: snap instantly */
      isFirstRender.current = false
      belt.style.transform = `translateX(${needed}px)`
      offsetRef.current = needed
    } else {
      /* Subsequent: snap to OLD position instantly, then animate to NEW position */
      belt.style.transform = `translateX(${offsetRef.current}px)`
      void belt.offsetHeight /* force reflow with old position */
      belt.style.transition = `transform 700ms cubic-bezier(0.4, 0, 0.2, 1)`
      belt.style.transform = `translateX(${needed}px)`
      offsetRef.current = needed
    }
  }, [activeIdx])

  /* Start / restart the auto-cycle timer */
  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setQuoteFade(false)
      setTimeout(() => {
        setActiveIdx((prev) => (prev + 1) % PEOPLE.length)
        setQuoteFade(true)
      }, 400)
    }, PAUSE_DURATION)
  }, [])

  /* Auto-cycle on mount */
  useEffect(() => {
    startTimer()
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [startTimer])

  /* Click a name — smooth transition + restart timer */
  const handleNameClick = useCallback((realIdx: number) => {
    if (realIdx === activeIdx) return
    /* Stop auto-cycle immediately */
    if (timerRef.current) clearInterval(timerRef.current)
    /* Fade out quote, then switch */
    setQuoteFade(false)
    setTimeout(() => {
      setActiveIdx(realIdx)
      setQuoteFade(true)
      /* Restart auto-cycle after the switch */
      startTimer()
    }, 400)
  }, [activeIdx, startTimer])

  /* Scroll to top */
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  /*
   * Build the visible belt items — enough to fill the viewport and
   * provide seamless infinite looping. We render items from
   * -SIDE_COUNT to +SIDE_COUNT+1 around the active index.
   * The extra +1 on the right is for the incoming name during the slide.
   * Center of the array = index SIDE_COUNT (offset 0).
   */
  const SIDE_COUNT = 5
  const CENTER_I = SIDE_COUNT
  const beltItems: { realIdx: number; name: string }[] = []
  for (let offset = -SIDE_COUNT; offset <= SIDE_COUNT + 1; offset++) {
    const idx = ((activeIdx + offset) % PEOPLE.length + PEOPLE.length) % PEOPLE.length
    beltItems.push({ realIdx: idx, name: PEOPLE[idx].name })
  }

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
        paddingBottom: "0px",
        boxSizing: "border-box",
        minHeight: "80vh",
      }}
    >
      {/* Title */}
      <h2
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "40px",
          fontWeight: 700,
          color: "#FFFFFF",
          textAlign: "center",
          margin: 0,
          marginBottom: "40px",
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(24px)",
          transition: "opacity 0.9s ease-out 0.15s, transform 0.9s ease-out 0.15s",
        }}
      >
        Our Inspiration
      </h2>

      {/* ——— Roulette name belt ——— */}
      <div
        style={{
          width: "100%",
          overflow: "hidden",
          position: "relative",
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(20px)",
          transition: "opacity 0.9s ease-out 0.35s, transform 0.9s ease-out 0.35s",
        }}
      >
        {/* Radial gradient belt background — C47500 center → black sides, 30% opacity */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            width: "100%",
            height: "130px",
            transform: "translateY(-50%)",
            background: "radial-gradient(ellipse at center, rgba(196, 117, 0, 0.3) 0%, rgba(0, 0, 0, 0.3) 100%)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
        {/* Gradient fades on edges — stronger to hide off-screen names */}
        <div style={{ position: "absolute", top: 0, left: 0, width: "200px", height: "100%", background: "linear-gradient(to right, #000000 0%, transparent 100%)", zIndex: 2, pointerEvents: "none" }} />
        <div style={{ position: "absolute", top: 0, right: 0, width: "200px", height: "100%", background: "linear-gradient(to left, #000000 0%, transparent 100%)", zIndex: 2, pointerEvents: "none" }} />

        {/* Belt track — centered, slides left on transition */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px 0",
            position: "relative",
          }}
        >
          <div
            ref={beltInnerRef}
            style={{
              display: "flex",
              alignItems: "center",
              /* transform and transition managed via ref — no React inline style conflict */
            }}
          >
            {beltItems.map((item, i) => {
              const isCenter = i === CENTER_I

              return (
                <NameBlock
                  key={`${item.realIdx}-${i}`}
                  name={item.name}
                  isActive={isCenter}
                  onClick={() => handleNameClick(item.realIdx)}
                  blockRef={i === CENTER_I ? centerBlockRef : undefined}
                />
              )
            })}
          </div>
        </div>
      </div>

      {/* ——— Quote area ——— */}
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "100px 40px 80px",
          maxWidth: "1100px",
          textAlign: "center",
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(20px)",
          transition: "opacity 0.9s ease-out 0.55s, transform 0.9s ease-out 0.55s",
        }}
      >
        <p
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "25px",
            fontWeight: 400,
            fontStyle: "italic",
            color: "#FFFFFF",
            lineHeight: 1.7,
            margin: 0,
            opacity: quoteFade ? 1 : 0,
            transform: quoteFade ? "translateY(0)" : "translateY(10px)",
            transition: "opacity 0.5s ease-out, transform 0.5s ease-out",
          }}
        >
          {PEOPLE[activeIdx].quote}
        </p>
      </div>

      {/* ——— Bottom bar — black with upward white glow shadow ——— */}
      <div
        style={{
          width: "100%",
          height: "100px",
          background: "#000000",
          boxShadow: "0px -4px 5px rgba(255, 255, 255, 0.5)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {/* Scroll-to-top button — rotated send icon (pointing up) */}
        <button
          onClick={scrollToTop}
          style={{
            background: "none",
            border: "none",
            outline: "none",
            cursor: "pointer",
            padding: "8px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: 0.7,
            transition: "opacity 0.3s ease-out, transform 0.3s ease-out",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.opacity = "1"
            e.currentTarget.style.transform = "translateY(-3px)"
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.opacity = "0.7"
            e.currentTarget.style.transform = "translateY(0)"
          }}
          aria-label="Scroll to top"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/send_white.svg.svg"
            alt="Scroll to top"
            style={{
              width: "28px",
              height: "28px",
              transform: "rotate(0deg)", /* SVG already points up natively */
              filter: "drop-shadow(0px 0px 6px rgba(255, 255, 255, 0.5))",
            }}
          />
        </button>
      </div>
    </section>
  )
}
