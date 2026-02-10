"use client"

import { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react"
import { Overpass_Mono } from "next/font/google"

const overpassMono = Overpass_Mono({ subsets: ["latin"], weight: ["300", "400"] })

/* ——— 12 inspirational people + quotes (alphabetically sorted) ——— */
const PEOPLE: { name: string; quote: string; statue?: string }[] = [
  {
    name: "Albert Einstein",
    quote: "\u201CThe whole of science is nothing more than a refinement of everyday thinking.\u201D",
    statue: "/assets/Statues/Albert.png",
  },
  {
    name: "Aristotle",
    quote: "\u201CThe first principles and the causes are most knowable; for by reason of these, and from these, all other things come to be known.\u201D",
    statue: "/assets/Statues/Aristotle.png",
  },
  {
    name: "Brian Chesky",
    quote: "\u201CFirst principle thinking gets you away from dogma, and dogma is the death of being an entrepreneur.\u201D",
    statue: "/assets/Statues/Brian.png",
  },
  {
    name: "Elon Musk",
    quote: "\u201CPhysics teaches you to reason from first principles rather than by analogy.\u201D",
    statue: "/assets/Statues/Elon.png",
  },
  {
    name: "Isaac Newton",
    quote: "\u201CHypotheses non fingo.\u201D",
    statue: "/assets/Statues/Isaac.png",
  },
  {
    name: "Leonardo da Vinci",
    quote: "\u201CNature is the source of all true knowledge. She has her own logic, her own laws, she has no effect without cause nor invention without necessity.\u201D",
    statue: "/assets/Statues/DaVc.png",
  },
  {
    name: "Nikola Tesla",
    quote: "\u201CThe most important product of a creative mind is an invention. Its ultimate aim is the rule of mind over nature and the use of its forces for the needs of mankind.\u201D",
    statue: "/assets/Statues/Nikola.png",
  },
  {
    name: "Paul Graham",
    quote: "\u201CThe best kind of thinking, or more precisely the best proof that one has thought well, is to make good new things.\u201D",
    statue: "/assets/Statues/Paul.png",
  },
  {
    name: "Peter Thiel",
    quote: "\u201CSuccessful people find value in unexpected places, and they do this by thinking about business from first principles instead of formulas.\u201D",
    statue: "/assets/Statues/Peter.png",
  },
  {
    name: "Richard Feynman",
    quote: "\u201CThe first principle is that you must not fool yourself\u2014and you are the easiest person to fool.\u201D",
    statue: "/assets/Statues/Richard.png",
  },
  {
    name: "Sam Altman",
    quote: "\u201CThinking from first principles and trying to generate new ideas is fun.\u201D",
    statue: "/assets/Statues/Sam.png",
  },
]

const SLIDE_DURATION = 800 /* ms for the slide transition between names */
const PAUSE_DURATION = 7000 /* ms to stay on each name */

/* ——— Name block with stone texture — dynamic width ——— */
function NameBlock({
  name,
  isActive,
  spotlightOn,
  onClick,
  blockRef,
}: {
  name: string
  isActive: boolean
  spotlightOn: boolean
  onClick: () => void
  blockRef?: React.Ref<HTMLButtonElement>
}) {
  const [hovered, setHovered] = useState(false)
  const lit = (isActive && spotlightOn) || hovered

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
        opacity: 1,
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
          transition: "box-shadow 0.5s ease-out, background-image 0.5s ease-out",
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
            transition: "color 0.5s ease-out",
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
  const [centerBlockW, setCenterBlockW] = useState(0)
  const [beltBottom, setBeltBottom] = useState(0)
  const [lightOn, setLightOn] = useState(false)
  const cycleRef = useRef<{ on?: number; off?: number; sw?: number }>({})
  const beltWrapperRef = useRef<HTMLDivElement>(null)
  const centerBlockRef = useRef<HTMLButtonElement>(null)
  const beltInnerRef = useRef<HTMLDivElement>(null)
  const offsetRef = useRef(0) /* current translateX in px */
  const prevIdxRef = useRef(0) /* track previous activeIdx for smooth belt animation */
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

    const SIDE = 5 /* must match SIDE_COUNT */

    /* Step 1: Remove transform so we measure from natural (untransformed) position */
    belt.style.transition = "none"
    belt.style.transform = "translateX(0px)"
    void belt.offsetHeight /* force reflow */

    /* Step 2: Measure where the NEW center block sits naturally */
    const parentRect = belt.parentElement!.getBoundingClientRect()
    const parentMid = parentRect.left + parentRect.width / 2
    const centerRect = center.getBoundingClientRect()
    const needed = parentMid - (centerRect.left + centerRect.width / 2)

    /* Measure center block width for the spotlight */
    setCenterBlockW(center.offsetWidth)

    /* Measure belt bottom position relative to the section */
    if (beltWrapperRef.current && sectionRef.current) {
      const sectionTop = sectionRef.current.getBoundingClientRect().top
      const beltRect = beltWrapperRef.current.getBoundingClientRect()
      setBeltBottom(beltRect.bottom - sectionTop)
    }

    if (isFirstRender.current) {
      /* First render: snap instantly */
      isFirstRender.current = false
      belt.style.transform = `translateX(${needed}px)`
      offsetRef.current = needed
      prevIdxRef.current = activeIdx
      return
    }

    /*
     * Fix overshoot: find where the OLD active item sits in the NEW layout.
     * In the new beltItems array, the old active (prevIdxRef.current) is at
     * child index SIDE + (prevIdx - activeIdx), accounting for wrapping.
     */
    let diff = prevIdxRef.current - activeIdx
    if (diff > PEOPLE.length / 2) diff -= PEOPLE.length
    if (diff < -PEOPLE.length / 2) diff += PEOPLE.length
    const oldChildIdx = SIDE + diff
    const children = belt.children

    let startX: number
    if (oldChildIdx >= 0 && oldChildIdx < children.length) {
      const oldChild = children[oldChildIdx] as HTMLElement
      const oldRect = oldChild.getBoundingClientRect()
      startX = parentMid - (oldRect.left + oldRect.width / 2)
    } else {
      startX = offsetRef.current
    }

    /* Snap to old visual position instantly */
    belt.style.transform = `translateX(${startX}px)`
    offsetRef.current = needed
    prevIdxRef.current = activeIdx

    /* Use double-rAF to guarantee browser has painted the start position
       before we apply the transition — eliminates any jump/overshoot */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        belt.style.transition = `transform 800ms cubic-bezier(0.25, 0.1, 0.25, 1)`
        belt.style.transform = `translateX(${needed}px)`
      })
    })
  }, [activeIdx])

  /*
   * Full 7-second cycle schedule:
   * t=0.0s  Name block arrives at center (activeIdx just changed)
   * t=0.5s  Light drops ON + quote fades in
   * t=6.0s  Light turns OFF + quote fades out
   * t=7.0s  Switch to next name
   */
  const clearCycle = useCallback(() => {
    clearTimeout(cycleRef.current.on)
    clearTimeout(cycleRef.current.off)
    clearTimeout(cycleRef.current.sw)
  }, [])

  const startCycle = useCallback(() => {
    clearCycle()

    /* t=0.5s — light on */
    cycleRef.current.on = window.setTimeout(() => {
      setLightOn(true)
    }, 500)

    /* t=6s — light off + quote fade out (1s before next switch) */
    cycleRef.current.off = window.setTimeout(() => {
      setLightOn(false)
      setQuoteFade(false)
    }, 6000)

    /* t=7s — advance to next name + quote back in */
    cycleRef.current.sw = window.setTimeout(() => {
      setActiveIdx((prev) => (prev + 1) % PEOPLE.length)
      setQuoteFade(true)
    }, 7000)
  }, [clearCycle])

  /* Kick off cycle whenever activeIdx changes */
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setLightOn(false) /* light off while belt slides */
    startCycle()
    return clearCycle
  }, [activeIdx, startCycle, clearCycle])

  /* Click a name — let light fully close first, then switch cleanly */
  const clickTimerRef = useRef<number>(0)
  const handleNameClick = useCallback((realIdx: number) => {
    if (realIdx === activeIdx) return
    clearCycle()
    clearTimeout(clickTimerRef.current)
    setLightOn(false)
    setQuoteFade(false)
    /* Wait for the light-off CSS transition (0.8s) to fully finish before switching */
    clickTimerRef.current = window.setTimeout(() => {
      setActiveIdx(realIdx)
      setQuoteFade(true)
      /* startCycle called automatically by the useEffect on activeIdx */
    }, 900)
  }, [activeIdx, clearCycle])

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
        paddingTop: "80px",
        paddingBottom: "0px",
        boxSizing: "border-box",
        height: "100vh",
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
        ref={beltWrapperRef}
        style={{
          width: "100%",
          overflowX: "hidden",
          overflowY: "hidden",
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
                  spotlightOn={lightOn}
                  onClick={() => handleNameClick(item.realIdx)}
                  blockRef={i === CENTER_I ? centerBlockRef : undefined}
                />
              )
            })}
          </div>
        </div>
      </div>

      {/* ——— Trapezoid spotlight — single blurred beam ——— */}
      {centerBlockW > 0 && beltBottom > 0 && (() => {
        const spread = centerBlockW * 0.4
        const topW = centerBlockW
        const botW = topW + spread * 2
        return (
          <div
            style={{
              position: "absolute",
              top: `${beltBottom}px`,
              left: "50%",
              width: `${botW}px`,
              bottom: 0,
              pointerEvents: "none",
              zIndex: 1,
              clipPath: `polygon(${spread}px 0, ${topW + spread}px 0, 100% 100%, 0 100%)`,
              background: "linear-gradient(180deg, rgba(255, 255, 255, 0.7) 24.89%, rgba(0, 0, 0, 0.7) 100%)",
              filter: "blur(50px)",
              transform: `translateX(-50%) scaleY(${lightOn ? 1 : 0})`,
              transformOrigin: "top center",
              opacity: lightOn ? 1 : 0,
              transition: lightOn
                ? "transform 1s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.6s ease-out, width 0.7s cubic-bezier(0.4, 0, 0.2, 1)"
                : "transform 0.8s cubic-bezier(0.55, 0, 1, 0.45), opacity 0.8s ease-in, width 0.7s cubic-bezier(0.4, 0, 0.2, 1)",
            }}
          />
        )
      })()}

      {/* ——— Statue image (Albert, Aristotle, Elon, Peter) ——— */}
      {PEOPLE[activeIdx].statue && (
        <div
          key={PEOPLE[activeIdx].name}
          style={{
            position: "absolute",
            top: `${beltBottom + 30}px`, /* 30px gap below belt */
            bottom: "200px",
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2, /* above spotlight */
            pointerEvents: "none",
            opacity: lightOn ? 1 : 0,
            transition: lightOn
              ? "opacity 1s ease-out 0.3s"
              : "opacity 0.6s ease-in",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={PEOPLE[activeIdx].statue}
            alt={PEOPLE[activeIdx].name}
            style={{
              maxHeight: "100%",
              maxWidth: "420px",
              objectFit: "contain",
              filter: "drop-shadow(0 0 30px rgba(255,255,255,0.15))",
            }}
          />
        </div>
      )}

      {/* ——— Quote area — sits near bottom of statue ——— */}
      <div
        style={{
          position: "absolute",
          bottom: "210px",
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          padding: "0 40px",
          maxWidth: "1100px",
          margin: "0 auto",
          zIndex: 3, /* above statue */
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

      {/* ——— Bottom: solid black with flipped iceberg stalactites on top ——— */}
      <div
        style={{
          width: "100%",
          flexShrink: 0,
          marginTop: "auto",
          pointerEvents: "none",
          position: "relative",
          zIndex: 4,
          background: "#000000", /* solid black — blocks spotlight from bleeding through */
        }}
      >
        {/* Flipped iceberg — rotated 180° so drips hang downward from the top edge */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "50px",
            overflow: "visible",
            transform: "scaleY(-1)",
          }}
        >
          {/* Bright white edge line (now at top after flip) */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              width: "100%",
              height: "3px",
              background: "rgba(255, 255, 255, 0.6)",
              filter: "blur(2px)",
            }}
          />
          {/* White glow halo */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              width: "100%",
              height: "30px",
              background: "linear-gradient(to top, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.05) 60%, transparent 100%)",
              filter: "blur(6px)",
            }}
          />
          {/* Soft white wash */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              width: "100%",
              height: "100%",
              background: "linear-gradient(to top, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 30%, transparent 70%)",
              filter: "blur(12px)",
            }}
          />
          {/* Drip streaks — after flip these hang downward */}
          {[
            { left: "3%", w: "2px", h: "80px", o: 0.3 },
            { left: "8%", w: "3px", h: "100px", o: 0.2 },
            { left: "14%", w: "1.5px", h: "60px", o: 0.25 },
            { left: "19%", w: "2.5px", h: "85px", o: 0.18 },
            { left: "25%", w: "2px", h: "110px", o: 0.25 },
            { left: "31%", w: "1.5px", h: "70px", o: 0.2 },
            { left: "37%", w: "3px", h: "95px", o: 0.3 },
            { left: "42%", w: "2px", h: "75px", o: 0.18 },
            { left: "48%", w: "2.5px", h: "105px", o: 0.25 },
            { left: "53%", w: "1.5px", h: "72px", o: 0.2 },
            { left: "58%", w: "3px", h: "100px", o: 0.3 },
            { left: "63%", w: "2px", h: "65px", o: 0.18 },
            { left: "69%", w: "2.5px", h: "90px", o: 0.25 },
            { left: "74%", w: "1.5px", h: "115px", o: 0.2 },
            { left: "80%", w: "2px", h: "80px", o: 0.3 },
            { left: "85%", w: "3px", h: "100px", o: 0.18 },
            { left: "90%", w: "2px", h: "68px", o: 0.25 },
            { left: "95%", w: "1.5px", h: "88px", o: 0.2 },
          ].map((drip, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                bottom: 0,
                left: drip.left,
                width: drip.w,
                height: drip.h,
                background: `linear-gradient(to top, rgba(255, 255, 255, ${drip.o}) 0%, rgba(255, 255, 255, ${drip.o * 0.5}) 40%, transparent 100%)`,
                filter: "blur(4px)",
              }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
