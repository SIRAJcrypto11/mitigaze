import type { NextConfig } from "next";

const isStatic = process.env.STATIC_EXPORT === "true";
const apiTarget = process.env.API_PROXY_TARGET || "http://127.0.0.1:8000";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(isStatic
    ? { output: "export", images: { unoptimized: true }, trailingSlash: true }
    : {
        async rewrites() {
          return [
            { source: "/api/v1/:path*", destination: `${apiTarget}/api/v1/:path*` },
            { source: "/health/:path*", destination: `${apiTarget}/health/:path*` },
            { source: "/health", destination: `${apiTarget}/health` },
          ];
        },
      }),
};

export default config;
