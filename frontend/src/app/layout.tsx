import type { Metadata } from "next";
import Script from "next/script";
import {
  Geist,
  Geist_Mono,
  Source_Sans_3,
  AR_One_Sans,
  Overpass_Mono,
  Merriweather,
} from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import { PageIndicator } from "@/components/layout/PageIndicator";
import { Footer } from "@/components/layout/Footer";
import { WaitlistModal } from "@/components/layout/WaitlistModal";
import { AuthProvider } from "@/context/AuthContext";
import { VersionCheck } from "@/components/app/VersionCheck";
import "katex/dist/katex.min.css";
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

// Overpass Mono — used for page indicator
const overpassMono = Overpass_Mono({
  variable: "--font-overpass-mono",
  subsets: ["latin"],
  weight: ["400"],
});

// AR One Sans — used for nav links and buttons
// Merriweather — serif font for textbook editorial headings
const merriweather = Merriweather({
  variable: "--font-merriweather",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const arOneSans = AR_One_Sans({
  variable: "--font-ar-one-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

/* metadataBase resolves relative image paths to absolute URLs.
   Update this to your production domain when deployed. */
const BASE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://dn8xgw7mpxgwe.cloudfront.net";

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: "First Principle AI",
  description:
    "AI for all builders. Learn anything from the fundamental truth.",
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    title: "First Principle AI",
    description:
      "AI for all builders. Learn anything from the fundamental truth.",
    siteName: "First Principle AI",
    url: BASE_URL,
    images: [
      {
        url: "/assets/Card.png",
        width: 1512,
        height: 982,
        alt: "First Principle AI",
        type: "image/png",
      },
    ],
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "First Principle AI",
    description:
      "AI for all builders. Learn anything from the fundamental truth.",
    images: [
      {
        url: "/assets/Card.png",
        width: 1512,
        height: 982,
        alt: "First Principle AI",
      },
    ],
  },
  other: {
    /* Discord */
    "theme-color": "#000000",
  },
};

const GA_MEASUREMENT_ID = "G-JVTBK6ESSP";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${sourceSans.variable} ${overpassMono.variable} ${arOneSans.variable} ${merriweather.variable} antialiased bg-black text-white min-h-screen flex flex-col`}
      >
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_MEASUREMENT_ID}');
          `}
        </Script>
        <VersionCheck />
        <AuthProvider>
          <WaitlistModal />
          <Navbar />
          <PageIndicator />
          <main className="flex-1 w-full flex flex-col pt-16">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
