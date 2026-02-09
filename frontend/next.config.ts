import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Disable the dev indicator so it doesn't overlap the footer */
  devIndicators: false,
  output: 'export',
  /* Generate /about/index.html instead of /about.html so S3/CloudFront
     can resolve subpaths like /about/ correctly */
  trailingSlash: true,
  // Disable image optimization for static export
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
