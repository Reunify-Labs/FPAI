"use client"

import { UniverseBackground } from "./UniverseBackground"
import { NoiseTexture } from "./NoiseTexture"

export function Hero() {
  return (
    <section className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden bg-black">
      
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
          height: "100%"
        }} 
      >
      </div>
      
      {/* Dynamic Universe Noise Layer */}
      <UniverseBackground />
      
      {/* Static Noise Texture Overlay */}
      <NoiseTexture />

      {/* Geometric Elements (Circle & Triangle) */}
      {/* Circle */}
      <div 
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(890px, 90vh)",
          height: "min(890px, 90vh)",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -35%)",
          border: "8px solid #C47500",
          borderRadius: "50%",
          boxSizing: "border-box",
          filter: "blur(50px)",
        }}
      />

      {/* Triangle */}
      <svg 
        className="absolute pointer-events-none z-[1]"
        style={{
          width: "min(1100px, 140vh)",
          height: "min(1000px, 140vh)",
          left: "50%",
          bottom: "0",
          transform: "translateX(-50%)",
          filter: "blur(35px)",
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
        {/* Star Core */}
        <div 
          className="absolute w-full h-full rounded-full z-10"
          style={{
            background: "radial-gradient(50% 50% at 50% 50%, #C47500 0%, #E9C386 100%)",
            boxShadow: "inset 0px 0px 15px 2px rgba(255, 255, 255, 0.7)",
            filter: "blur(2px)",
          }}
        />
        
        {/* Internal Glow Ring */}
        <div 
          className="absolute w-[120px] h-[126px] rounded-full z-20"
          style={{
            border: "2px solid #C9C9C9",
            filter: "blur(7.5px)",
          }}
        />
      </div>

    </section>
  )
}
