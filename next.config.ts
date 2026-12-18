import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: { useTypeScriptCli: false, serverActions: { bodySizeLimit: "1mb" } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    }, {
      source: "/((?!_next/static|brand/|manifest.webmanifest|offline.html).*)",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    }];
  },
};
export default config;
