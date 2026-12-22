import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      // Cloudflare R2 bucket `klarone-medusa` public development URL (dev/staging).
      // Production switches to the custom CDN domain (cdn.klarone.in) before launch.
      {
        protocol: "https",
        hostname: "pub-98dc5c447b17459c9b269fd2dd08048e.r2.dev",
        pathname: "/products/**",
      },
    ],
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

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG ?? "klarone",
  project: process.env.SENTRY_PROJECT ?? "klarone-storefront",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: {
    upload: Boolean(process.env.SENTRY_AUTH_TOKEN),
  },
});
