import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(import.meta.dirname, "..");
const dev = process.env.NODE_ENV === "development";
const https = !(process.env.PUBLIC_ORIGIN ?? "https:").startsWith("http:");

// Every page gets a nonce policy from proxy.ts. These headers apply everywhere.
const common = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(https
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

// The owner's operations console counts visits with a cookieless tracker, served from this domain
// so no page names another host (web/server/ops.ts). Only these three paths go through; without
// OPS_ORIGIN at build time there are none, and the layout loads no tracker.
const opsOrigin = /^https:\/\/[a-z0-9.-]+$/.test(process.env.OPS_ORIGIN?.trim() ?? "")
  ? process.env.OPS_ORIGIN?.trim()
  : undefined;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,
  distDir: dev ? ".next-dev" : ".next",
  transpilePackages: ["@cohold/protocol"],
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  // The commit a deploy was built from, printed in every page's head (tools/site/deploy.sh checks it).
  env: { COHOLD_BUILD: process.env.COHOLD_BUILD?.trim() || "dev" },
  async rewrites() {
    return opsOrigin
      ? ["s.js", "v.js", "e"].map((f) => ({ source: `/_o/${f}`, destination: `${opsOrigin}/${f}` }))
      : [];
  },
  async headers() {
    return [
      { source: "/:path*", headers: common },
      {
        source: "/(home|drafts|key|signin|invite)(.*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/v/:slug/bundle.json",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          // Never cached: a verifier that reads a copy from before the latest signature would
          // disagree with the venture page for no reason anyone could see.
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
