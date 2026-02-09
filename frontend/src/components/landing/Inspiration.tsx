"use client"

import { motion } from "framer-motion"

// Placeholder component for inspiration figures
const InspirationItem = ({ name, id }: { name: string, id: string }) => (
  <div className="flex flex-col items-center space-y-4 group cursor-pointer">
    <div className="w-24 h-24 md:w-32 md:h-32 rounded-full overflow-hidden grayscale hover:grayscale-0 transition-all duration-500 border-2 border-transparent hover:border-white/20">
       <div className="w-full h-full bg-gray-800 flex items-center justify-center text-gray-500 text-xs">
          {/* Placeholder for image */}
          {name} Img
       </div>
    </div>
    <span className="text-sm md:text-base font-medium text-gray-400 group-hover:text-white transition-colors tracking-wide">
      {name}
    </span>
  </div>
)

export function Inspiration() {
  return (
    <section className="py-24 bg-black border-t border-white/5">
      <div className="container px-4 md:px-6 flex flex-col items-center space-y-16">
        
        <h2 className="text-3xl md:text-4xl font-bold text-white text-center">
          Our Inspiration
        </h2>

        {/* Figures Grid */}
        <div className="flex flex-wrap justify-center gap-8 md:gap-16 w-full max-w-5xl">
          <InspirationItem name="Sam Altman" id="1" />
          <InspirationItem name="Albert Einstein" id="2" />
          <div className="flex flex-col items-center space-y-4">
             <div className="w-28 h-28 md:w-40 md:h-40 rounded-full border-4 border-white/10 glow-white flex items-center justify-center bg-gray-900 relative">
               <div className="absolute inset-0 rounded-full bg-white/5 blur-lg" />
               <span className="relative z-10 text-white font-bold">Aristotle</span>
             </div>
             <span className="text-lg font-bold text-white">Aristotle</span>
          </div>
          <InspirationItem name="Brian Chesky" id="3" />
          <InspirationItem name="Charlie Munger" id="4" />
        </div>

        {/* Quote Section */}
        <div className="relative w-full max-w-4xl text-center pt-10">
           {/* Spotlight Effect */}
           <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-64 bg-white/10 blur-[100px] rounded-full pointer-events-none" />
           
           <motion.blockquote 
             initial={{ opacity: 0 }}
             whileInView={{ opacity: 1 }}
             viewport={{ once: true }}
             className="relative z-10 text-xl md:text-2xl font-light italic text-gray-300 leading-relaxed"
           >
             "The first principles and the causes are most knowable; for by reason of these,
             and from these, all other things come to be known..."
           </motion.blockquote>
           
           <div className="mt-8 flex justify-center">
              <div className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[15px] border-b-white/50" />
           </div>
        </div>

      </div>
    </section>
  )
}
