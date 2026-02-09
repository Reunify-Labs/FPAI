"use client"

import { useEffect, useRef } from "react"

interface Star {
  x: number
  y: number
  size: number
  color: string
  opacity: number
  blinkSpeed: number
  baseOpacity: number
  parallaxFactor: number // How much this star reacts to mouse
  phase: number // Random starting point for blink cycle
}

export function UniverseBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  
  // Ref for mouse position to use in animation loop without triggering re-renders
  const mouseRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let animationFrameId: number
    let stars: Star[] = []
    
    // Figma Properties
    // Noise Size: 1 (We'll use 1-1.5px)
    // Colors: #92611F (50%), #FFFFFF (25%)
    const COLORS = [
      { hex: "#92611F", opacity: 0.8 }, // Gold, bumping opacity slightly for visibility against black
      { hex: "#FFFFFF", opacity: 0.6 }  // White
    ]
    
    // Pre-render a few base sprites (colors) to avoid heavy canvas ops per frame
    const spriteMap = new Map<string, HTMLCanvasElement>();
    
    // Create a base sprite for a color
    const createBaseSprite = (color: string) => {
      const spriteCanvas = document.createElement("canvas");
      const size = 32; // Base high-res size to scale down from for quality
      const half = size / 2;
      spriteCanvas.width = size;
      spriteCanvas.height = size;
      
      const sCtx = spriteCanvas.getContext("2d");
      if (!sCtx) return spriteCanvas;

      // Soft glow gradient
      const gradient = sCtx.createRadialGradient(half, half, 0, half, half, half);
      gradient.addColorStop(0, color); // Core
      gradient.addColorStop(0.1, color);
      gradient.addColorStop(0.4, "rgba(255, 255, 255, 0.1)"); // Fade
      gradient.addColorStop(1, "transparent");

      sCtx.fillStyle = gradient;
      sCtx.beginPath();
      sCtx.arc(half, half, half, 0, Math.PI * 2);
      sCtx.fill();

      return spriteCanvas;
    };

    // Initialize base sprites for our colors
    COLORS.forEach(c => {
      spriteMap.set(c.hex, createBaseSprite(c.hex));
    });

    const initStars = (width: number, height: number) => {
      // Density: Significantly increased to match the "noise" feel while keeping performance manageable
      // 0.0035 is approx 3x previous density
      const starCount = Math.floor((width * height) * 0.0085); 
      
      const newStars: Star[] = [];
      for (let i = 0; i < starCount; i++) {
        const colorData = COLORS[Math.floor(Math.random() * COLORS.length)];
        
        // Depth: 0.1 (far) to 3.0 (very close)
        // Adjusted power to allow a few more "close" stars for high parallax sensitivity
        const depth = Math.pow(Math.random(), 3) * 3 + 0.1; 
        
        newStars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: depth * (Math.random() < 0.9 ? 1 : 2), // Slightly smaller base size to accommodate density
          color: colorData.hex,
          baseOpacity: colorData.opacity * (0.1 + Math.random() * 0.9), // Wider range of brightness
          opacity: 0, 
          blinkSpeed: 0.0005 + Math.random() * 0.002, // Random blink speed
          parallaxFactor: depth * 0.15, // Increased parallax factor for sensitivity
          phase: Math.random() * Math.PI * 2
        });
      }
      return newStars;
    };

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      stars = initStars(window.innerWidth, window.innerHeight);
    };

    // Initial Resize
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // Mouse Interaction
    const handleMouseMove = (e: MouseEvent) => {
      // Normalize mouse (-1 to 1)
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = (e.clientY / window.innerHeight) * 2 - 1;
      
      // Target movement range - High sensitivity
      mouseRef.current.targetX = x * 35; 
      mouseRef.current.targetY = y * 50;
    };
    window.addEventListener("mousemove", handleMouseMove);

    // Animation Loop
    const render = () => {
      if (!canvas || !ctx) return;
      
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Easing
      mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * 0.05;
      mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * 0.05;

      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      const time = Date.now();

      stars.forEach(star => {
        // Smooth sine wave breathing based on time + random phase
        // Value oscillates between -1 and 1
        const wave = Math.sin(time * star.blinkSpeed + star.phase);
        
        // Map wave to opacity change around baseOpacity
        // We allow it to dim down to 20% of base and go up to 100% (light shimmer)
        // calculatedOpacity = base + (wave * range)
        let calculatedOpacity = star.baseOpacity + (wave * 0.2);
        
        // Clamp
        if (calculatedOpacity < 0) calculatedOpacity = 0;
        if (calculatedOpacity > 1) calculatedOpacity = 1;

        // Parallax
        const moveX = mx * star.parallaxFactor;
        const moveY = my * star.parallaxFactor;
        
        const finalX = star.x + moveX;
        const finalY = star.y + moveY;

        const sprite = spriteMap.get(star.color);
        if (sprite) {
          ctx.globalAlpha = calculatedOpacity;
          const drawSize = star.size * 2; 
          const offset = drawSize / 2;
          ctx.drawImage(sprite, finalX - offset, finalY - offset, drawSize, drawSize);
        }
      });
      
      animationFrameId = requestAnimationFrame(render);
    };

    render()

    return () => {
      window.removeEventListener("resize", resizeCanvas)
      window.removeEventListener("mousemove", handleMouseMove)
      cancelAnimationFrame(animationFrameId)
    }
  }, [])

  return (
    <canvas 
      ref={canvasRef}
      className="absolute inset-0 z-0 pointer-events-none w-full h-full mix-blend-screen"
      style={{
        // "Blur Uniform 2" - applied directly to the canvas layer
        filter: "blur(0.5px)" 
      }}
    />
  )
}
