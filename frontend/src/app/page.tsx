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
      
      {/* Simple Footer */}
      <footer className="py-8 border-t border-white/10 text-center text-xs text-gray-600">
        <p>&copy; {new Date().getFullYear()} First Principle AI. All rights reserved.</p>
      </footer>
    </div>
  )
}
