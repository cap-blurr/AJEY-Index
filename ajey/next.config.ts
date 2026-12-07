import path from "node:path";
import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // inlineCss: the stylesheets ride in the HTML, so first paint no longer waits for a second round trip.
  experimental: { globalNotFound: true, inlineCss: true },
  webpack(config, { isServer, webpack }) {
    // Next's client polyfills only patch features every supported browser already has (lib/no-polyfills.js).
    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/[\\/]build[\\/]polyfills[\\/]polyfill-module/, path.join(process.cwd(), "lib", "no-polyfills.js")));
    }
    return config;
  },
  serverExternalPackages: ["@meteora-ag/dlmm", "@coral-xyz/anchor"],
  async headers() {
    return [
      {
        // Pre-rendered landing photos carry a content hash in their name (scripts/build-images.mjs), so they can be cached forever.
        source: "/landing/v/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/landing/hero-podcast.mp4",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/landing/hero-podcast.en.vtt",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/favicon.svg",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; media-src 'self'; connect-src 'self' https://*.solana.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'`,
          },
        ],
      },
    ];
  },
};
export default nextConfig;
