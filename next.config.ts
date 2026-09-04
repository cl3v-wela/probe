import type { NextConfig } from "next";

// The Tauri CLI sets TAURI_ENV_PLATFORM for its before-dev/before-build hooks;
// PROBE_TARGET=tauri lets you produce the same static build by hand.
const isTauri =
  Boolean(process.env.TAURI_ENV_PLATFORM) ||
  process.env.PROBE_TARGET === "tauri";

const nextConfig: NextConfig = isTauri
  ? {
      // Tauri serves a static bundle from a webview; there is no Node server.
      // API routes live in `route.web.ts` files, which this extension list
      // deliberately does not recognise, so they drop out of the export.
      output: "export",
      // Separate from `.next` so `tauri dev` and `next dev` can run together.
      distDir: ".next-tauri",
      images: { unoptimized: true },
      // The Tauri window loads the dev server as 127.0.0.1; Next 16 blocks
      // /_next/* for hosts it does not know, which prevents hydration.
      allowedDevOrigins: ["127.0.0.1", "localhost"],
      pageExtensions: ["tsx", "ts"],
      env: { NEXT_PUBLIC_PROBE_TARGET: "tauri" },
    }
  : {
      serverExternalPackages: ["playwright"],
      pageExtensions: ["web.ts", "tsx", "ts"],
      env: { NEXT_PUBLIC_PROBE_TARGET: "web" },
    };

export default nextConfig;
