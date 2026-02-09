"use client"

import { motion } from "framer-motion"

export function Mission() {
  return (
    <section className="py-24 bg-black flex items-center justify-center">
      <div className="container px-4 md:px-6 text-center max-w-4xl">
        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="text-2xl md:text-3xl lg:text-4xl font-light leading-relaxed text-gray-300"
        >
          Our mission is to bring back the creative mind of humanity
          through curiosity, deep understanding of how things work, and
          the courage to build and innovate.
        </motion.p>
      </div>
    </section>
  )
}
