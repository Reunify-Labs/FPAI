"use client"

import { useEffect, useState } from "react"

export function NoiseTexture() {
  const [dataUrl, setDataUrl] = useState<string>("")

  useEffect(() => {
    // Create a small off-screen canvas to generate the noise pattern
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    
    // 256x256 is usually enough for a seamless-looking noise pattern
    const size = 256
    canvas.width = size
    canvas.height = size
    
    if (ctx) {
      // Clear
      ctx.clearRect(0, 0, size, size)
      
      // Figma Settings:
      // Density: 20%
      // Colors: #92611F (50%), #FFFFFF (25%)
      
      const density = 0.20
      const pixelCount = size * size * density
      
      for (let i = 0; i < pixelCount; i++) {
        const x = Math.floor(Math.random() * size)
        const y = Math.floor(Math.random() * size)
        
        // Randomly choose between Gold and White
        const isGold = Math.random() > 0.5
        
        if (isGold) {
           ctx.fillStyle = "rgba(146, 97, 31, 0.50)" // #92611F at 50%
        } else {
           ctx.fillStyle = "rgba(255, 255, 255, 0.25)" // #FFFFFF at 25%
        }
        
        // Draw 1x1 pixel
        ctx.fillRect(x, y, 1, 1)
      }
      
      /* One-time client-side initialization — safe to set state here */
      /* eslint-disable-next-line react-hooks/set-state-in-effect */
      setDataUrl(canvas.toDataURL("image/png"))
    }
  }, [])

  if (!dataUrl) return null

  return (
    <div 
      className="absolute inset-0 pointer-events-none z-0 mix-blend-overlay opacity-70"
      style={{
        backgroundImage: `url(${dataUrl})`,
        backgroundRepeat: "repeat",
        // "Blur Uniform 2" simulation - slight blur on the noise texture itself if desired, 
        // or we can remove this if it looks too muddy. 
        // Based on "frosted glass" trends, we often leave noise sharp or slight blur.
        // User asked for "blur uniform 2".
        filter: "blur(0.5px)" 
      }}
    />
  )
}
