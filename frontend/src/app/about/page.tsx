import { Navbar } from "@/components/layout/Navbar"

export default function About() {
  return (
    <div className="flex flex-col min-h-screen bg-black text-white pt-20">
      <div className="container px-4 md:px-6 py-12">
        <h1 className="text-4xl font-bold mb-8">About Us</h1>
        <p className="text-gray-400">
          We are building the future of education with First Principle thinking.
        </p>
      </div>
    </div>
  )
}
