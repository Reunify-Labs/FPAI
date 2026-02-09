import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Disable the dev indicator so it doesn't overlap the footer */
  devIndicators: false,
  output: 'export',
  // Disable image optimization for static export
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
