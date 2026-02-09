import { Hero } from "@/components/landing/Hero"
import { Mission } from "@/components/landing/Mission"
import { FundamentalBlocks } from "@/components/landing/FundamentalBlocks"
import { Inspiration } from "@/components/landing/Inspiration"

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen">
      <Hero />
      <Mission />
      <FundamentalBlocks />
      <Inspiration />
      {/* Footer is now in layout.tsx (fixed, global) */}
    </div>
  )
}
