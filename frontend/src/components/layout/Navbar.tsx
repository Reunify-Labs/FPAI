"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import Image from "next/image"
import { useIsMobile } from "@/hooks/useIsMobile"
import { openWaitlistModal } from "@/components/layout/WaitlistModal"

const navLinks = [
  { href: "/", label: "HOME" },
  { href: "/about", label: "ABOUT" },
  { href: "/team", label: "TEAM" },
] as const

export function Navbar() {
  const pathname = usePathname()
  const isMobile = useIsMobile(900)
  const [scrolled, setScrolled] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const lastScrollY = useRef(0)

  /* Hide on app-shell routes — these pages render their own chrome */
  const isAppRoute = pathname.startsWith("/app") || pathname.startsWith("/session")

  /* Intro animation — flip after first paint */
  useEffect(() => {
    if (isAppRoute) return
    const t = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(t)
  }, [isAppRoute])

  useEffect(() => {
    if (isAppRoute) return
    const handleScroll = () => {
      if (isMobile) {
        setScrolled(false)
        return
      }

      const currentY = window.scrollY

      if (currentY <= 10) {
        setScrolled(false)
      } else if (currentY > lastScrollY.current + 5) {
        setScrolled(true)
      } else if (currentY < lastScrollY.current - 5) {
        setScrolled(false)
      }

      lastScrollY.current = currentY
    }
    window.addEventListener("scroll", handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener("scroll", handleScroll)
  }, [isMobile, isAppRoute])

  if (isAppRoute) return null

  return (
    <header className="fixed top-0 left-0 w-full z-50 m-0 p-0">
      <div
        className="w-full flex items-center justify-between"
        style={{
          height: isMobile ? "68px" : "90px",
          paddingLeft: isMobile ? "14px" : "20px",
          paddingRight: isMobile ? "14px" : "20px",
          background:
            "linear-gradient(180deg, rgba(0, 0, 0, 0.5) 85%, rgba(255, 255, 255, 0.25) 100%)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          boxSizing: "border-box",
        }}
      >
        <Link
          href="/"
          className="flex items-center no-underline text-white visited:text-white hover:text-white"
          style={{
            gap: isMobile ? "10px" : "15px",
            transition: "transform 0.6s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.6s ease-out",
            opacity: mounted ? 1 : 0,
            transform: !mounted
              ? "translateX(-20px)"
              : !isMobile && scrolled
                ? "translateX(calc(50vw - 50% - 20px))"
                : "translateX(0)",
          }}
        >
          <div className="relative shrink-0" style={{ width: isMobile ? 32 : 40, height: isMobile ? 32 : 40 }}>
            <Image
              src="/assets/logo.svg"
              alt="First Principle AI"
              width={isMobile ? 32 : 40}
              height={isMobile ? 32 : 40}
              className="object-contain"
              priority
            />
          </div>

          <span
            className="font-normal leading-none"
            style={{
              fontSize: isMobile ? "18px" : "25px",
              fontFamily: "var(--font-source-sans), 'Source Sans Pro', 'Source Sans 3', sans-serif",
              color: "#FFFFFF",
            }}
          >
            First Principle
          </span>
        </Link>

        {isMobile ? (
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {/* <Link
              href="/app"
              onClick={() => setMenuOpen(false)}
              style={{
                height: "36px",
                padding: "0 14px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.88)",
                border: "1px solid #BCBCBC",
                fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                fontSize: "12px",
                fontWeight: 600,
                color: "#000000",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              EXPLORE
            </Link> */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                openWaitlistModal({ source: "navbar-mobile" })
              }}
              style={{
                height: "36px",
                padding: "0 14px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.88)",
                border: "1px solid #BCBCBC",
                fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                fontSize: "12px",
                fontWeight: 600,
                color: "#000000",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              WAITLIST
            </button>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,0.28)",
                background: "rgba(0,0,0,0.45)",
                color: "#FFFFFF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {menuOpen ? (
                  <>
                    <path d="M6 6l12 12" />
                    <path d="M18 6l-12 12" />
                  </>
                ) : (
                  <>
                    <path d="M4 7h16" />
                    <path d="M4 12h16" />
                    <path d="M4 17h16" />
                  </>
                )}
              </svg>
            </button>
          </div>
        ) : (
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

              <div
                className="relative z-10 flex items-center"
                style={{ gap: "25px", paddingLeft: "35px", paddingRight: "35px" }}
              >
                {navLinks.map((link) => {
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
                EXPLORE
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
              onClick={() => openWaitlistModal({ source: "navbar-desktop" })}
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
          </div>
        )}
      </div>

      {isMobile && menuOpen && (
        <nav
          style={{
            position: "absolute",
            top: "68px",
            left: "12px",
            right: "12px",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(0,0,0,0.88)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            padding: "8px",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          {navLinks.map((link) => {
            const normPath = pathname.replace(/\/+$/, "") || "/"
            const normHref = link.href.replace(/\/+$/, "") || "/"
            const isActive = normPath === normHref
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                style={{
                  height: "42px",
                  borderRadius: "8px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                  fontSize: "14px",
                  color: isActive ? "#FFFFFF" : "rgba(255,255,255,0.7)",
                  background: isActive ? "rgba(255,255,255,0.1)" : "transparent",
                }}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
      )}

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
