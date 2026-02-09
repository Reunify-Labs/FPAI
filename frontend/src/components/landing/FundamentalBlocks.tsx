"use client"

import { motion } from "framer-motion"

export function FundamentalBlocks() {
  return (
    <section className="py-24 bg-black relative overflow-hidden">
      <div className="container px-4 md:px-6 relative z-10 flex flex-col items-center text-center space-y-12">
        
        {/* Header */}
        <motion.div
           initial={{ opacity: 0, y: 20 }}
           whileInView={{ opacity: 1, y: 0 }}
           viewport={{ once: true }}
           transition={{ duration: 0.6 }}
           className="space-y-4"
        >
          <div className="h-px w-full max-w-xs bg-gradient-to-r from-transparent via-orange-500/50 to-transparent mx-auto mb-8" />
          <h2 className="text-3xl md:text-4xl font-bold text-white">
            Fundamental Blocks
          </h2>
          <p className="text-gray-400 max-w-xl mx-auto">
            We built a block interface that aligns with people's intuition and First Principle reasoning.
          </p>
        </motion.div>

        {/* Blocks Visual - CSS Hexagons */}
        <div className="relative w-full max-w-3xl h-[400px] flex items-center justify-center">
          
          {/* Center Block */}
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="w-64 h-64 md:w-80 md:h-80 relative flex items-center justify-center group cursor-pointer"
          >
             {/* Hexagon Shape using SVG for better control */}
             <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-2xl">
                <polygon points="50 0, 95 25, 95 75, 50 100, 5 75, 5 25" className="fill-gray-900 stroke-gray-700 stroke-1" />
                {/* Inner Hexagon */}
                <polygon points="50 10, 85 30, 85 70, 50 90, 15 70, 15 30" className="fill-black/50 stroke-gray-600 stroke-[0.5]" />
             </svg>
             
             {/* Inner Content */}
             <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-white font-bold text-xl tracking-widest opacity-80 group-hover:opacity-100 transition-opacity">
                  EXPLORE
                </span>
             </div>
             
             {/* Glow Effect */}
             <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500 rounded-full blur-xl" />
          </motion.div>

          {/* Floating Small Blocks */}
          <motion.div 
             animate={{ y: [0, -20, 0] }}
             transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
             className="absolute left-10 md:left-20 top-1/2 -translate-y-1/2 w-16 h-16 opacity-50"
          >
             <svg viewBox="0 0 100 100" className="w-full h-full">
                <polygon points="50 0, 95 25, 95 75, 50 100, 5 75, 5 25" className="fill-gray-800" />
             </svg>
          </motion.div>

           <motion.div 
             animate={{ y: [0, 20, 0] }}
             transition={{ repeat: Infinity, duration: 5, ease: "easeInOut", delay: 1 }}
             className="absolute right-10 md:right-20 top-1/3 w-12 h-12 opacity-50"
          >
              <svg viewBox="0 0 100 100" className="w-full h-full">
                <polygon points="50 0, 95 25, 95 75, 50 100, 5 75, 5 25" className="fill-gray-800" />
             </svg>
          </motion.div>

           <motion.div 
             animate={{ y: [0, -15, 0] }}
             transition={{ repeat: Infinity, duration: 6, ease: "easeInOut", delay: 0.5 }}
             className="absolute right-20 bottom-1/4 w-14 h-14 opacity-50"
          >
              <svg viewBox="0 0 100 100" className="w-full h-full">
                <polygon points="50 0, 95 25, 95 75, 50 100, 5 75, 5 25" className="fill-gray-800" />
             </svg>
          </motion.div>

        </div>

      </div>
    </section>
  )
}
