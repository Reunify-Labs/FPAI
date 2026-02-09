"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import Image from "next/image"

const navLinks = [
  { href: "/", label: "HOME" },
  { href: "/about", label: "ABOUT" },
  { href: "/team", label: "TEAM" },
] as const

export function Navbar() {
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [mounted, setMounted] = useState(false)
  const lastScrollY = useRef(0)

  /* Intro animation — flip after first paint */
  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(t)
  }, [])

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY

      // At the very top — always show full navbar
      if (currentY <= 10) {
        setScrolled(false)
      }
      // Scrolling DOWN (past a small threshold to avoid jitter)
      else if (currentY > lastScrollY.current + 5) {
        setScrolled(true)
      }
      // Scrolling UP
      else if (currentY < lastScrollY.current - 5) {
        setScrolled(false)
      }

      lastScrollY.current = currentY
    }
    window.addEventListener("scroll", handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  return (
    <header className="fixed top-0 left-0 w-full z-50 m-0 p-0">
      {/* Intro animations handled via mounted state + transitions */}
      {/* 
        Navbar background:
        Figma values — Linear gradient (top→bottom), 50% fill opacity, 8px layer blur.
      */}
      <div
        className="w-full flex items-center justify-between"
        style={{
          height: "90px",
          paddingLeft: "20px",
          paddingRight: "20px",
          background:
            "linear-gradient(180deg, rgba(0, 0, 0, 0.5) 85%, rgba(255, 255, 255, 0.25) 100%)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          boxSizing: "border-box",
        }}
      >
        {/* ——— Left: Logo + Brand Name ——— */}
        {/* Slides to center on scroll via translateX(calc(50vw - 50% - 20px)) */}
        <Link
          href="/"
          className="flex items-center gap-[15px] no-underline text-white visited:text-white hover:text-white"
          style={{
            transition: "transform 0.6s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.6s ease-out",
            opacity: mounted ? 1 : 0,
            transform: !mounted
              ? "translateX(-20px)"
              : scrolled
                ? "translateX(calc(50vw - 50% - 20px))"
                : "translateX(0)",
          }}
        >
          <div className="relative w-10 h-10 shrink-0">
            <Image
              src="/assets/logo.svg"
              alt="First Principle AI"
              width={40}
              height={40}
              className="object-contain"
              priority
            />
          </div>

          <span
            className="text-[25px] font-normal leading-none"
            style={{
              fontFamily: "var(--font-source-sans), 'Source Sans Pro', 'Source Sans 3', sans-serif",
              color: "#FFFFFF",
            }}
          >
            First Principle
          </span>
        </Link>

        {/* ——— Right: Nav Links (liquid glass container) + Explore Button ——— */}
        {/* 
          To adjust spacing between nav container and EXPLORE button,
          change gap-[15px] below (e.g. gap-[10px], gap-[20px]).
        */}
        <div
          className="flex items-center gap-[15px]"
          style={{
            transition: "opacity 0.6s cubic-bezier(0.4, 0, 0.2, 1), transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)",
            opacity: !mounted ? 0 : scrolled ? 0 : 1,
            transform: !mounted
              ? "translateX(20px)"
              : scrolled
                ? "translateX(20px)"
                : "translateX(0)",
            pointerEvents: scrolled ? "none" : "auto",
          }}
        >
          {/*
            Liquid Glass Nav Container
            Figma Glass values:
              Light: -45°, 80%  |  Refraction: 80  |  Depth: 31
              Dispersion: 50    |  Frost: 4        |  Splay: 8
            Fill: black 25% transparency
            Size: 290×46, corner radius 55px
            Padding: 45px left/right, 30px between links
          */}
          <nav
            className="relative flex items-center justify-center overflow-hidden"
            style={{
              width: "270px",
              height: "45px",
              borderRadius: "55px",
              background: "rgba(0, 0, 0, 0.25)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              boxShadow:
                "0px 0px 4px rgba(255,255,255,0.9), " +
                "0px 2px 8px rgba(0,0,0,0.25), " +
                "inset 0px 1px 1px rgba(255,255,255,0.08), " +
                "inset 0px -1px 1px rgba(0,0,0,0.12)",
              border: "1px solid rgba(255, 255, 255, 0.06)",
            }}
          >
            {/* Specular highlight — Light -45°/80% */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                borderRadius: "inherit",
                background:
                  "linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 35%, transparent 55%, transparent 100%)",
              }}
            />
            {/* Dispersion — chromatic fringe */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                borderRadius: "inherit",
                background:
                  "linear-gradient(135deg, rgba(140,180,255,0.07) 0%, transparent 30%, transparent 70%, rgba(255,160,140,0.07) 100%)",
              }}
            />
            {/* Frost (4) */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                borderRadius: "inherit",
                background: "rgba(255,255,255,0.015)",
              }}
            />

            {/* Nav links */}
            <div
              className="relative z-10 flex items-center"
              style={{ gap: "25px", paddingLeft: "35px", paddingRight: "35px" }}
            >
              {navLinks.map((link) => {
                /* Normalize trailing slash so /about/ matches /about */
                const normPath = pathname.replace(/\/+$/, "") || "/"
                const normHref = link.href.replace(/\/+$/, "") || "/"
                const isActive = normPath === normHref
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-[15px] font-normal transition-colors duration-200"
                    style={{
                      fontFamily:
                        "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                      color: isActive ? "#FFFFFF" : "#BCBCBC",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = "#FFFFFF"
                    }}
                    onMouseLeave={(e) => {
                      const np = pathname.replace(/\/+$/, "") || "/"
                      const nh = link.href.replace(/\/+$/, "") || "/"
                      e.currentTarget.style.color = np === nh ? "#FFFFFF" : "#BCBCBC"
                    }}
                  >
                    {link.label}
                  </Link>
                )
              })}
            </div>
          </nav>

          {/* 
            Explore Button
            Default: 105×46, white 80%, border #BCBCBC, text black 500, centered
            Hover: 120×46, white 100%, glow shadow, polygon icon appears
          */}
          <Link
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
            {/* Polygon icon — absolutely positioned so it doesn't affect centering */}
            {/* Regular hexagon — uniform 9×9 */}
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
            {/* Text shifts right slightly on hover to make room for icon */}
            <span className="transition-transform duration-200 group-hover:translate-x-[6px]">
              EXPLORE
            </span>
          </Link>
        </div>

        {/* TODO: Add mobile menu for small screens later */}
      </div>

      {/* Subtle bottom gradient line */}
      <div
        className="absolute bottom-0 left-0 w-full h-px pointer-events-none"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 50%, transparent 100%)",
        }}
      />
    </header>
  )
}
