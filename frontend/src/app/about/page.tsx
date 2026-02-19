"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { HexagonBackground } from "@/components/ui/HexagonBackground"
import { IcebergBottom } from "@/components/ui/IcebergBottom"
import { openWaitlistModal } from "@/components/layout/WaitlistModal"

/* ——— Scroll-triggered fade-in hook ——— */
function useReveal(threshold = 0.15, rootMargin = "0px 0px -10% 0px") {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect() } },
      { threshold, rootMargin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold, rootMargin])

  return { ref, visible }
}

/* ——— Section wrapper with reveal animation ——— */
function Section({
  children,
  delay = 0,
}: {
  children: React.ReactNode
  delay?: number
}) {
  const { ref, visible } = useReveal(0.1)
  return (
    <div
      ref={ref}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(36px)",
        transition: `opacity 1s ease-out ${delay}s, transform 1s ease-out ${delay}s`,
      }}
    >
      {children}
    </div>
  )
}

/* ——— Label style shared across sections ——— */
const labelStyle: React.CSSProperties = {
  fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
  fontSize: "11px",
  fontWeight: 400,
  letterSpacing: "0.2em",
  textTransform: "uppercase",
  color: "rgba(255,255,255,0.35)",
  marginBottom: "40px",
}

const leadStyle: React.CSSProperties = {
  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
  fontSize: "clamp(20px, 2.5vw, 26px)",
  fontWeight: 400,
  lineHeight: 1.7,
  color: "rgba(255,255,255,0.85)",
  margin: "0 0 32px 0",
}

const bodyStyle: React.CSSProperties = {
  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
  fontSize: "clamp(17px, 2vw, 20px)",
  fontWeight: 400,
  lineHeight: 1.8,
  color: "rgba(255,255,255,0.5)",
  margin: "0 0 32px 0",
}

/* ——— Separation SVG reused from home page ——— */
function SeparationLine() {
  return (
    <div style={{ width: "100%", padding: "0 40px", boxSizing: "border-box" }}>
      <Image
        src="/assets/seperation.svg"
        alt=""
        width={1200}
        height={2}
        style={{ width: "100%", height: "auto", opacity: 0.6 }}
        draggable={false}
      />
    </div>
  )
}

export default function About() {
  const [heroVisible, setHeroVisible] = useState(false)

  useEffect(() => {
    const t = requestAnimationFrame(() => setHeroVisible(true))
    return () => cancelAnimationFrame(t)
  }, [])

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        background: "#000000",
        color: "#FFFFFF",
        minHeight: "100vh",
      }}
    >
      {/* ═══════════════ HERO — with hexagon background ═══════════════ */}
      <section
        style={{
          width: "100%",
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 40px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <HexagonBackground />

        {/* Logo */}
        <div
          style={{
            marginBottom: "40px",
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "scale(1)" : "scale(0.85)",
            transition: "opacity 1.2s ease-out 0.1s, transform 1.2s ease-out 0.1s",
            position: "relative",
            zIndex: 10,
          }}
        >
          <Image
            src="/assets/logo.svg"
            alt="First Principle"
            width={64}
            height={64}
            style={{
              opacity: 0.85,
              filter: "drop-shadow(0px 0px 4px rgba(255, 255, 255, 0.5))",
            }}
            draggable={false}
          />
        </div>

        <h1
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "clamp(48px, 7vw, 80px)",
            fontWeight: 600,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
            textAlign: "center",
            margin: 0,
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "translateY(0)" : "translateY(30px)",
            transition: "opacity 1.2s ease-out 0.3s, transform 1.2s ease-out 0.3s",
            position: "relative",
            zIndex: 10,
          }}
        >
          First Principle
        </h1>

        <p
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "clamp(18px, 2.2vw, 24px)",
            fontWeight: 400,
            color: "rgba(255, 255, 255, 0.45)",
            textAlign: "center",
            maxWidth: "600px",
            lineHeight: 1.6,
            margin: "24px 0 0 0",
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "translateY(0)" : "translateY(20px)",
            transition: "opacity 1.2s ease-out 0.6s, transform 1.2s ease-out 0.6s",
            position: "relative",
            zIndex: 10,
          }}
        >
          Think from the ground up.
        </p>

        {/* Scroll indicator line */}
        <div
          style={{
            position: "absolute",
            bottom: "40px",
            left: "50%",
            transform: "translateX(-50%)",
            width: "1px",
            height: "50px",
            background: "linear-gradient(to bottom, transparent, rgba(255,255,255,0.4))",
            opacity: heroVisible ? 0.4 : 0,
            transition: "opacity 1.5s ease-out 1.2s",
            zIndex: 10,
          }}
        />
      </section>

      {/* ═══════════════ WHAT IS FIRST PRINCIPLE ═══════════════ */}
      <section style={{ width: "100%", maxWidth: "720px", padding: "120px 40px 0", margin: "0 auto" }}>
        <Section>
          <p style={labelStyle}>What Is First Principle</p>
        </Section>

        <Section delay={0.1}>
          <p style={leadStyle}>
            First Principle is built to bring back a way of thinking that has driven every major breakthrough in human history. Not memorizing outcomes, but breaking things down to the fundamental truth, then rebuilding from the ground up.
          </p>
        </Section>

        <Section delay={0.15}>
          <p style={{ ...bodyStyle, margin: "0 0 100px 0" }}>
            This is for builders, founders, and curious minds who want to go beyond surface-level answers and actually think through problems like a scientist. When the fundamentals are clear, creation becomes natural.
          </p>
        </Section>
      </section>

      <SeparationLine />

      {/* ═══════════════ TWO PILLARS ═══════════════ */}
      <section style={{ width: "100%", maxWidth: "720px", padding: "100px 40px 0", margin: "0 auto" }}>
        <Section>
          <p style={labelStyle}>Two Pillars</p>
        </Section>

        <Section delay={0.1}>
          <p style={leadStyle}>
            First Principle is built on two things working together: a block interface, and a reasoning model.
          </p>
        </Section>

        <Section delay={0.15}>
          <p style={bodyStyle}>
            The block interface keeps thinking structured. You start with a main block, then create subblocks only when you want to go deeper. Over time, your understanding becomes something you can navigate, revisit, and build on — instead of a conversation that disappears into a scroll.
          </p>
        </Section>

        <Section delay={0.2}>
          <p style={{ ...bodyStyle, margin: "0 0 100px 0" }}>
            Polaris Union is the model behind it. It is trained to reason with first principles, so the system is not just generating text — it is trying to stay grounded in what is true and what follows from it.
          </p>
        </Section>
      </section>

      <SeparationLine />

      {/* ═══════════════ INTRODUCING POLARIS UNION ═══════════════ */}
      <section style={{ width: "100%", maxWidth: "720px", padding: "100px 40px 100px", margin: "0 auto" }}>
        <Section>
          <p style={labelStyle}>Introducing</p>
        </Section>

        <Section delay={0.1}>
          <h2
            style={{
              fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
              fontSize: "clamp(36px, 5vw, 56px)",
              fontWeight: 600,
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
              margin: "0 0 48px 0",
            }}
          >
            Polaris Union
          </h2>
        </Section>

        <Section delay={0.15}>
          <p style={leadStyle}>
            Our flagship reasoning model focused on STEM through creative reasoning. It uses First Principle thinking by breaking ideas into fundamental truths, then reconstructing new paths or solutions from the ground up.
          </p>
        </Section>

        <Section delay={0.2}>
          <p style={{ ...bodyStyle, margin: "0 0 48px 0" }}>
            It reasons with structure, using things like axioms, definitions, proven theorems, and facts to keep the explanation consistent. This helps improve accuracy and reduces hallucination, especially when the topic gets technical.
          </p>
        </Section>

        <Section delay={0.25}>
          {/* <Link
            href="/app"
            className="group relative flex items-center justify-center h-[45px] rounded-[55px] transition-all duration-200 ease-out"
            style={{
              width: "105px",
              background: "rgba(255, 255, 255, 0.8)",
              border: "1px solid #BCBCBC",
              fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
              fontSize: "15px",
              fontWeight: 600,
              lineHeight: "20px",
              color: "#000000",
            }}
            onMouseEnter={(e) => {
              const el = e.currentTarget
              el.style.width = "120px"
              el.style.background = "#FFFFFF"
              el.style.boxShadow = "0px 0px 8px 2px rgba(255, 255, 255, 0.25)"
            }}
            onMouseLeave={(e) => {
              const el = e.currentTarget
              el.style.width = "105px"
              el.style.background = "rgba(255, 255, 255, 0.8)"
              el.style.boxShadow = "none"
            }}
          >
            <svg
              className="absolute opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              style={{ left: "16px" }}
              width="9"
              height="9"
              viewBox="0 0 10 10"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M5 0.5L9.33 2.75V7.25L5 9.5L0.67 7.25V2.75L5 0.5Z"
                fill="#000000"
              />
            </svg>
            <span className="transition-transform duration-200 group-hover:translate-x-[6px]">
              TRY NOW
            </span>
          </Link> */}
          <button
            type="button"
            className="group relative flex items-center justify-center h-[45px] rounded-[55px] transition-all duration-200 ease-out"
            style={{
              width: "105px",
              background: "rgba(255, 255, 255, 0.8)",
              border: "1px solid #BCBCBC",
              fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
              fontSize: "15px",
              fontWeight: 600,
              lineHeight: "20px",
              color: "#000000",
              cursor: "pointer",
            }}
            onClick={() => openWaitlistModal({ source: "about-page" })}
            onMouseEnter={(e) => {
              const el = e.currentTarget
              el.style.width = "120px"
              el.style.background = "#FFFFFF"
              el.style.boxShadow = "0px 0px 8px 2px rgba(255, 255, 255, 0.25)"
            }}
            onMouseLeave={(e) => {
              const el = e.currentTarget
              el.style.width = "105px"
              el.style.background = "rgba(255, 255, 255, 0.8)"
              el.style.boxShadow = "none"
            }}
          >
            <svg
              className="absolute opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              style={{ left: "16px" }}
              width="9"
              height="9"
              viewBox="0 0 10 10"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M5 0.5L9.33 2.75V7.25L5 9.5L0.67 7.25V2.75L5 0.5Z"
                fill="#000000"
              />
            </svg>
            <span className="transition-transform duration-200 group-hover:translate-x-[6px]">
              WAITLIST
            </span>
          </button>
        </Section>
      </section>

      <SeparationLine />

      {/* ═══════════════ WHY THIS MATTERS ═══════════════ */}
      <section style={{ width: "100%", maxWidth: "720px", padding: "100px 40px 0", margin: "0 auto" }}>
        <Section>
          <p style={labelStyle}>Why This Matters</p>
        </Section>

        <Section delay={0.1}>
          <p style={leadStyle}>
            Most tools help you move faster. First Principle helps you go deeper. It gives you a way to build understanding that compounds, so you can tackle harder problems, connect ideas across domains, and turn learning into real creation.
          </p>
        </Section>

        <Section delay={0.15}>
          <p style={{ ...bodyStyle, margin: "0 0 100px 0" }}>
            We believe the next era of progress will come from people who can think clearly, reason from fundamentals, and build new things with courage.
          </p>
        </Section>
      </section>

      <SeparationLine />

      {/* ═══════════════ OUR VISION ═══════════════ */}
      <section style={{ width: "100%", maxWidth: "720px", padding: "100px 40px 80px", margin: "0 auto" }}>
        <Section>
          <p style={labelStyle}>Our Vision</p>
        </Section>

        <Section delay={0.1}>
          <p style={leadStyle}>
            Our vision is to build a foundational model with creative reasoning that thinks like a scientist. Not just answering questions, but forming hypotheses, testing ideas, and creating new directions that lead to real breakthroughs.
          </p>
        </Section>

        <Section delay={0.15}>
          <p
            style={{
              ...bodyStyle,
              fontWeight: 500,
              color: "rgba(255,255,255,0.85)",
              margin: "0 0 48px 0",
            }}
          >
            In the future, First Principle becomes an AI scientist — a system that helps humanity create new knowledge and new inventions by reasoning from fundamental truth.
          </p>
        </Section>

        <Section delay={0.2}>
          <Link
            href="/team"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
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
            Meet our team
          </Link>
        </Section>
      </section>

      <IcebergBottom />
    </div>
  )
}
