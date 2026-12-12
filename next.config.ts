import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { securityHeaders } from "./src/lib/security/headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Lets two dev servers run side by side from one checkout (e.g. parallel agents): NEXT_DIST_DIR=.next-e2e
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  cacheComponents: true,
  poweredByHeader: false,
  // Security headers on every route (src/lib/security/headers.ts). /embed/form.js is loaded by other sites as a
  // script, which these headers do not restrict.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env) }];
  },
  partialPrefetching: true,
  images: {
    // Public site images: AVIF first, WebP fallback (ux-speed-motion.md). Qualities allowlist is required in Next 16.
    formats: ['image/avif', 'image/webp'],
    qualities: [60, 75],
    // No 2048/3840 variants: nothing on the site renders wider than 1920 CSS px, and each width adds srcset bytes per card.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
