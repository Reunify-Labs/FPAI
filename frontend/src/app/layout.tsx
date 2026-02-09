import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Sans_3, AR_One_Sans } from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Source Sans 3 — successor to Source Sans Pro (same design, latest maintained version)
const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
  subsets: ["latin"],
  weight: ["400"],
});

// AR One Sans — used for nav links and buttons
const arOneSans = AR_One_Sans({
  variable: "--font-ar-one-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "First Principle AI",
  description: "AI for all builders. Learn anything from the fundamental truth.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${sourceSans.variable} ${arOneSans.variable} antialiased bg-black text-white min-h-screen flex flex-col`}
      >
        <Navbar />
        <main className="flex-1 w-full flex flex-col pt-16">
          {children}
        </main>
      </body>
    </html>
  );
}
