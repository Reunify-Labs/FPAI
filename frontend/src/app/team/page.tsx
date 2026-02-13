"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { HexagonBackground } from "@/components/ui/HexagonBackground"
import { IcebergBottom } from "@/components/ui/IcebergBottom"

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

/* ——— Team member data ——— */
const TEAM = [
  {
    name: "Thomas Suen",
    role: "CTO",
    bio: "Engineering lead who takes ideas from prototype to production through fast, high-quality iteration. Sets the bar for reliability, performance, and clean execution so the product feels seamless and dependable.",
    image: "/assets/Thomas Suen.png",
    x: "https://x.com/owenisas",
    linkedin: "https://www.linkedin.com/in/thomas-suen-84776a262/",
  },
  {
    name: "Justin Liao",
    role: "CEO",
    bio: "Product lead with a strong technical background, focused on vision, design craftsmanship, and a relentless focus on the human experience. Leads the team, culture, and strategy while driving the business forward with speed and purpose.",
    image: "/assets/EDOM.png",
    x: "https://x.com/imjustinliao",
    linkedin: "https://www.linkedin.com/in/justin-liao23/",
  },
  {
    name: "Manish Ram",
    role: "CSO",
    bio: "R&D lead focused on advancing the technical frontier from day one. Constantly experiments, builds, and ships new breakthroughs that create new value and move the humanity forward.",
    image: "/assets/Manish Ram.png",
    x: "https://x.com/itsmee040",
    linkedin: "https://www.linkedin.com/in/manishram-saravanan/",
  },
]

/* ——— Person card component ——— */
function PersonCard({
  person,
  delay,
}: {
  person: (typeof TEAM)[number]
  delay: number
}) {
  const { ref, visible } = useReveal(0.05)
  const [hovered, setHovered] = useState(false)

  return (
    <div
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        flex: "1 1 300px",
        maxWidth: "360px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "36px 36px 32px",
        borderRadius: "2px",
        border: `1px solid ${hovered ? "rgba(196, 117, 0, 0.2)" : "rgba(255,255,255,0.06)"}`,
        background: hovered
          ? "rgba(255,255,255,0.03)"
          : "rgba(255,255,255,0.01)",
        transition: `opacity 1s ease-out ${delay}s, transform 1s ease-out ${delay}s, background 0.4s ease-out, border-color 0.4s ease-out`,
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(36px)",
        cursor: "default",
      }}
    >
      {/* Profile image */}
      <div
        style={{
          width: "96px",
          height: "96px",
          borderRadius: "50%",
          overflow: "hidden",
          marginBottom: "20px",
          border: `2px solid ${hovered ? "rgba(196, 117, 0, 0.35)" : "rgba(255,255,255,0.1)"}`,
          transition: "border-color 0.4s ease-out, transform 0.4s ease-out",
          transform: hovered ? "scale(1.05)" : "scale(1)",
          flexShrink: 0,
        }}
      >
        <Image
          src={person.image}
          alt={person.name}
          width={96}
          height={96}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
          draggable={false}
        />
      </div>

      {/* Name */}
      <h3
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "24px",
          fontWeight: 600,
          lineHeight: 1.2,
          color: "#FFFFFF",
          margin: "0 0 6px 0",
          textAlign: "center",
        }}
      >
        {person.name}
      </h3>

      {/* Role */}
      <p
        style={{
          fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
          fontSize: "11px",
          fontWeight: 400,
          letterSpacing: "0.15em",
          textTransform: "uppercase",
          color: "rgba(196, 117, 0, 0.7)",
          margin: "0 0 20px 0",
        }}
      >
        {person.role}
      </p>

      {/* Bio */}
      <p
        style={{
          fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
          fontSize: "15px",
          fontWeight: 400,
          lineHeight: 1.7,
          color: "rgba(255,255,255,0.45)",
          margin: "0 0 20px 0",
          textAlign: "center",
        }}
      >
        {person.bio}
      </p>

      {/* Social links — X, L style matching footer */}
      <div style={{ display: "flex", gap: "24px", marginTop: "auto" }}>
        {[
          { label: "X", href: person.x },
          { label: "L", href: person.linkedin },
        ].map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
              fontSize: "16px",
              fontWeight: 400,
              color: "rgba(255,255,255,0.3)",
              textDecoration: "none",
              transition: "color 0.3s ease-out",
              lineHeight: 1,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#FFFFFF")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.3)")}
          >
            {link.label}
          </a>
        ))}
      </div>
    </div>
  )
}

export default function Team() {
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
            marginBottom: "20px",
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "scale(1)" : "scale(0.85)",
            transition: "opacity 1.2s ease-out 0.1s, transform 1.2s ease-out 0.1s",
            position: "relative",
            zIndex: 10,
          }}
        >
          <Image
            src="/assets/Reunify_Logo.svg"
            alt="Reunify Labs"
            width={56}
            height={56}
            style={{
              opacity: 0.85,
              borderRadius: "5px",
              filter: "drop-shadow(0px 0px 4px rgba(255, 255, 255, 0.5))",
            }}
            draggable={false}
          />
        </div>

        <p
          style={{
            fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
            fontSize: "11px",
            fontWeight: 400,
            letterSpacing: "0.2em",
            textTransform: "uppercase",
            color: "rgba(255,255,255,0.35)",
            margin: "0 0 32px 0",
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "translateY(0)" : "translateY(20px)",
            transition: "opacity 1.2s ease-out 0.2s, transform 1.2s ease-out 0.2s",
            position: "relative",
            zIndex: 10,
          }}
        >
          Reunify Labs
        </p>

        <h1
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "clamp(24px, 3.5vw, 30px)",
            fontWeight: 100,
            lineHeight: 1.65,
            textAlign: "center",
            maxWidth: "780px",
            color: "rgba(255,255,255,0.8)",
            margin: 0,
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "translateY(0)" : "translateY(30px)",
            transition: "opacity 1.2s ease-out 0.4s, transform 1.2s ease-out 0.4s",
            position: "relative",
            zIndex: 10,
          }}
        >
          Life is about experience, filled with endless possibilities. Whether it&apos;s regarded as positive or negative, the delta must be intense enough to transcend human exploration.
        </h1>

        <p
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "clamp(22px, 3vw, 30px)",
            fontWeight: 600,
            color: "#FFFFFF",
            margin: "36px 0 0 0",
            opacity: heroVisible ? 1 : 0,
            transform: heroVisible ? "translateY(0)" : "translateY(20px)",
            transition: "opacity 1.2s ease-out 0.7s, transform 1.2s ease-out 0.7s",
            position: "relative",
            zIndex: 10,
          }}
        >
          Together, we defy the odds.
        </p>

        {/* Scroll indicator */}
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

      {/* ═══════════════ Founders ═══════════════ */}
      <section
        style={{
          width: "100%",
          maxWidth: "1200px",
          padding: "100px 40px 60px",
          margin: "0 auto",
        }}
      >
        <Section>
          <p
            style={{
              fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
              fontSize: "11px",
              fontWeight: 400,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "rgba(255,255,255,0.35)",
              marginBottom: "60px",
              textAlign: "center",
            }}
          >
            Founders
          </p>
        </Section>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "24px",
            justifyContent: "center",
          }}
        >
          {TEAM.map((person, i) => (
            <PersonCard key={person.name} person={person} delay={i * 0.15} />
          ))}
        </div>
      </section>

      {/* ═══════════════ Reach out ═══════════════ */}
      <section
        style={{
          width: "100%",
          maxWidth: "720px",
          padding: "80px 40px 120px",
          margin: "0 auto",
          textAlign: "center",
        }}
      >
        <Section delay={0}>
          <p
            style={{
              fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
              fontSize: "clamp(18px, 2.2vw, 22px)",
              fontWeight: 400,
              lineHeight: 1.7,
              color: "rgba(255, 255, 255, 0.7)",
              margin: "0 0 24px 0",
            }}
          >
            If you have any questions, please reach out to us:
          </p>
        </Section>
        <Section delay={0.1}>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText("wjustinliao@gmail.com")
                const btn = document.getElementById("team-email-copy")
                if (btn) {
                  const orig = btn.textContent
                  btn.textContent = "Copied!"
                  setTimeout(() => { btn.textContent = orig }, 1500)
                }
              } catch {
                /* fallback: open mailto if clipboard fails */
                window.location.href = "mailto:wjustinliao@gmail.com"
              }
            }}
            id="team-email-copy"
            style={{
              fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
              fontSize: "clamp(16px, 2vw, 20px)",
              fontWeight: 500,
              letterSpacing: "0.05em",
              color: "rgba(255, 255, 255, 0.85)",
              background: "none",
              border: "1px solid transparent",
              padding: "12px 24px",
              borderRadius: "4px",
              cursor: "pointer",
              display: "inline-block",
              transition: "color 0.3s ease, border-color 0.3s ease, background 0.3s ease, box-shadow 0.3s ease",
            }}
            onMouseEnter={(e) => {
              const el = e.currentTarget
              el.style.color = "#FFFFFF"
              el.style.borderColor = "rgba(196, 117, 0, 0.4)"
              el.style.background = "rgba(196, 117, 0, 0.08)"
              el.style.boxShadow = "0 0 24px rgba(196, 117, 0, 0.12)"
            }}
            onMouseLeave={(e) => {
              const el = e.currentTarget
              el.style.color = "rgba(255, 255, 255, 0.85)"
              el.style.borderColor = "transparent"
              el.style.background = "transparent"
              el.style.boxShadow = "none"
            }}
          >
            wjustinliao@gmail.com
          </button>
        </Section>
      </section>

      <IcebergBottom />
    </div>
  )
}
