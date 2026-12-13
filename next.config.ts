import type { NextConfig } from "next";

const deploymentId = process.env.RENDER_GIT_COMMIT || process.env.NEXT_DEPLOYMENT_ID;

const nextConfig: NextConfig = {
  deploymentId,
  env: { NEXT_PUBLIC_APP_RELEASE: deploymentId || "local" },
  async redirects() {
    return [
      { source: "/admin-malam/dashboard", destination: "/menu-utama/dashboard", permanent: true },
    ];
  },
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()",
          },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  devIndicators: false,
  // Folder terpisah untuk pengujian lokal; build normal tetap menggunakan .next.
  distDir: process.env.HRIS_TEST_DIST_DIR || ".next",
  cacheComponents: false,
  experimental: { cpus: 2 },
  partialPrefetching: false,
  webpack(config) {
    // Keep the local webpack fallback consistent with the Tailwind Turbopack build.
    const inject = (rules: unknown[]) => {
      for (const rule of rules) {
        if (!rule || typeof rule !== "object") continue;
        const entry = rule as { oneOf?: unknown[]; rules?: unknown[]; use?: unknown[] };
        if (entry.oneOf) inject(entry.oneOf);
        if (entry.rules) inject(entry.rules);
        if (Array.isArray(entry.use) && entry.use.some(loader =>
          !!loader && typeof loader === "object" && "loader" in loader && String(loader.loader).includes("postcss-loader"))) {
          entry.use.push({ loader: "@tailwindcss/turbopack", options: { base: process.cwd() + "/src" } });
        }
      }
    };
    inject(config.module.rules);
    return config;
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

export default nextConfig;
