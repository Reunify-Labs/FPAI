"use client"

import { useEffect, useRef, useState } from "react"
import { UniverseBackground } from "./UniverseBackground"
import { NoiseTexture } from "./NoiseTexture"

export function Hero() {
  /* ——— Mouse parallax for geometric elements ——— */
  const sectionRef = useRef<HTMLDivElement>(null)
  const [mouse, setMouse] = useState({ x: 0, y: 0 })

  useEffect(() => {
    let raf: number
    const target = { x: 0, y: 0 }
    const current = { x: 0, y: 0 }

    const handleMove = (e: MouseEvent) => {
      /* Normalize to -1…1 */
      target.x = (e.clientX / window.innerWidth) * 2 - 1
      target.y = (e.clientY / window.innerHeight) * 2 - 1
    }

    const tick = () => {
      /* Ease toward target */
      current.x += (target.x - current.x) * 0.04
      current.y += (target.y - current.y) * 0.04
      setMouse({ x: current.x, y: current.y })
      raf = requestAnimationFrame(tick)
    }

    window.addEventListener("mousemove", handleMove)
    raf = requestAnimationFrame(tick)

    return () => {
      window.removeEventListener("mousemove", handleMove)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <section
      ref={sectionRef}
      className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden bg-black"
    >
      {/* ——— CSS Keyframes ——— */}
      <style>{`
        @keyframes starBreathe {
          0%, 100% { transform: scale(1); opacity: 1; }
          50%      { transform: scale(1.04); opacity: 0.92; }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.7; }
          50%      { transform: scale(1.1); opacity: 1; }
        }
        @keyframes flareSpin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes flareSpinReverse {
          from { transform: rotate(360deg); }
          to   { transform: rotate(0deg); }
        }
        @keyframes horizonPulse {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.85; }
        }
      `}</style>

      {/* 
        Main Background Gradient
        - First gradient: The "Diamond/Horizon" eye shape. 
        - Second gradient: The "Core/Sun" perfect circle.
      */}
      <div 
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background: `
            radial-gradient(85% 25% at 50% 50%, rgba(140, 90, 26, 0.4) 30%, transparent 100%), 
            radial-gradient(circle 150px at 50% 50%, #FEF2C2 13%, #FFE88A 24.05%, #8C5A1A 35.45%, #000000 100%)
          `,
          backgroundBlendMode: "screen, normal",
          filter: "blur(1px)",
          width: "100%",
          height: "100%",
          animation: "horizonPulse 8s ease-in-out infinite",
        }} 
      />
      
      {/* Dynamic Universe Noise Layer */}
      <UniverseBackground />
      
      {/* Static Noise Texture Overlay */}
      <NoiseTexture />

      {/* Geometric Elements (Circle & Triangle) */}
      {/* Circle — subtle mouse parallax */}
      <div 
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(890px, 90vh)",
          height: "min(890px, 90vh)",
          left: "50%",
          top: "50%",
          transform: `translate(calc(-50% + ${mouse.x * 8}px), calc(-35% + ${mouse.y * 6}px))`,
          border: "8px solid #C47500",
          borderRadius: "50%",
          boxSizing: "border-box",
          filter: "blur(50px)",
          transition: "transform 0.1s linear",
        }}
      />

      {/* Triangle — subtle mouse parallax (opposite direction for depth) */}
      <svg 
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(1100px, 140vh)",
          height: "min(1000px, 140vh)",
          left: "50%",
          bottom: "0",
          transform: `translateX(calc(-50% + ${mouse.x * -5}px)) translateY(${mouse.y * -4}px)`,
          filter: "blur(35px)",
          transition: "transform 0.1s linear",
        }}
        viewBox="0 0 1313 1313"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMax meet"
      >
        <path 
          d="M656.5 0 L1313 1313 L0 1313 Z" 
          stroke="#C47500" 
          strokeWidth="8"
          fill="none"
        />
      </svg>

      {/* The Star - Central Visual Anchor */}
      <div className="relative w-[180px] h-[180px] flex items-center justify-center z-10">

        {/* Star Core — breathing animation */}
        <div 
          className="absolute w-full h-full rounded-full z-10"
          style={{
            background: "radial-gradient(50% 50% at 50% 50%, #C47500 0%, #E9C386 100%)",
            boxShadow: "inset 0px 0px 15px 2px rgba(255, 255, 255, 0.7)",
            filter: "blur(1px)",
            /* No animation — star core stays solid */
          }}
        />

        {/* Flare / Lava Layer 1 — slow clockwise rotation */}
        <div
          className="absolute z-[15] pointer-events-none"
          style={{
            width: "180px",
            height: "180px",
            borderRadius: "50%",
            overflow: "hidden",
            animation: "flareSpin 35s linear infinite",
          }}
        >
          <svg
            width="180"
            height="180"
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: "blur(15px)" }}
          >
            <defs>
              <clipPath id="starClip1">
                <circle cx="90" cy="90" r="85" />
              </clipPath>
            </defs>
            <g clipPath="url(#starClip1)">
              {/* Dots */}
              <circle cx="72" cy="58" r="6" fill="#C9C9C9" opacity="0.7" />
              <circle cx="110" cy="75" r="4" fill="#C9C9C9" opacity="0.5" />
              <circle cx="55" cy="100" r="5" fill="#C9C9C9" opacity="0.6" />
              <circle cx="125" cy="105" r="7" fill="#C9C9C9" opacity="0.55" />
              <circle cx="90" cy="62" r="3" fill="#C9C9C9" opacity="0.8" />
              <circle cx="68" cy="125" r="5" fill="#C9C9C9" opacity="0.45" />
              {/* Lava veins */}
              <path d="M50 65 Q65 55 80 70 T110 68" stroke="#C9C9C9" strokeWidth="2.5" opacity="0.5" fill="none" />
              <path d="M65 95 Q80 80 100 90 T130 85" stroke="#C9C9C9" strokeWidth="2" opacity="0.45" fill="none" />
              <path d="M40 88 Q58 100 75 92 T105 100" stroke="#C9C9C9" strokeWidth="1.8" opacity="0.4" fill="none" />
              <path d="M70 110 Q90 95 110 108 T140 100" stroke="#C9C9C9" strokeWidth="2.2" opacity="0.35" fill="none" />
              {/* Blobs */}
              <ellipse cx="78" cy="82" rx="12" ry="8" fill="#C9C9C9" opacity="0.2" transform="rotate(-25 78 82)" />
              <ellipse cx="108" cy="92" rx="10" ry="14" fill="#C9C9C9" opacity="0.18" transform="rotate(15 108 92)" />
              <ellipse cx="95" cy="68" rx="14" ry="6" fill="#C9C9C9" opacity="0.22" transform="rotate(30 95 68)" />
              {/* Sparks */}
              <circle cx="48" cy="92" r="1.5" fill="#C9C9C9" opacity="0.85" />
              <circle cx="132" cy="78" r="1.5" fill="#C9C9C9" opacity="0.8" />
              <circle cx="88" cy="50" r="2" fill="#C9C9C9" opacity="0.6" />
            </g>
          </svg>
        </div>

        {/* Flare / Lava Layer 2 — slow counter-clockwise, different patterns */}
        <div
          className="absolute z-[14] pointer-events-none"
          style={{
            width: "180px",
            height: "180px",
            borderRadius: "50%",
            overflow: "hidden",
            animation: "flareSpinReverse 45s linear infinite",
            opacity: 0.6,
          }}
        >
          <svg
            width="180"
            height="180"
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: "blur(14px)" }}
          >
            <defs>
              <clipPath id="starClip2">
                <circle cx="90" cy="90" r="85" />
              </clipPath>
            </defs>
            <g clipPath="url(#starClip2)">
              {/* Different pattern set — offset positions for organic feel */}
              <circle cx="100" cy="65" r="5" fill="#C9C9C9" opacity="0.6" />
              <circle cx="60" cy="85" r="4" fill="#C9C9C9" opacity="0.55" />
              <circle cx="120" cy="115" r="6" fill="#C9C9C9" opacity="0.5" />
              <circle cx="80" cy="130" r="3" fill="#C9C9C9" opacity="0.7" />
              <circle cx="45" cy="70" r="4" fill="#C9C9C9" opacity="0.45" />
              {/* Veins */}
              <path d="M60 70 Q78 60 95 75 T125 72" stroke="#C9C9C9" strokeWidth="2" opacity="0.45" fill="none" />
              <path d="M45 105 Q65 90 85 100 T120 95" stroke="#C9C9C9" strokeWidth="1.8" opacity="0.4" fill="none" />
              <path d="M75 50 Q90 65 82 80" stroke="#C9C9C9" strokeWidth="2.2" opacity="0.5" fill="none" />
              <path d="M105 120 Q118 108 130 120" stroke="#C9C9C9" strokeWidth="1.5" opacity="0.4" fill="none" />
              {/* Blobs */}
              <ellipse cx="70" cy="95" rx="10" ry="7" fill="#C9C9C9" opacity="0.18" transform="rotate(20 70 95)" />
              <ellipse cx="115" cy="80" rx="8" ry="12" fill="#C9C9C9" opacity="0.15" transform="rotate(-35 115 80)" />
              <ellipse cx="90" cy="115" rx="11" ry="5" fill="#C9C9C9" opacity="0.2" transform="rotate(10 90 115)" />
              {/* Sparks */}
              <circle cx="135" cy="95" r="1.5" fill="#C9C9C9" opacity="0.75" />
              <circle cx="55" cy="55" r="1" fill="#C9C9C9" opacity="0.8" />
              <circle cx="110" cy="45" r="1.5" fill="#C9C9C9" opacity="0.65" />
              <circle cx="70" cy="140" r="1" fill="#C9C9C9" opacity="0.7" />
            </g>
          </svg>
        </div>

        {/* Internal Glow Ring — pulse animation */}
        <div 
          className="absolute w-[120px] h-[126px] rounded-full z-20"
          style={{
            border: "2px solid #C9C9C9",
            filter: "blur(7.5px)",
            animation: "ringPulse 4s ease-in-out infinite",
          }}
        />
      </div>

    </section>
  )
}
