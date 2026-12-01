import type { NextConfig } from "next";

// Built to plain files (apps/web/out) and served by the platform's own server (src/web.ts), which sets the headers.
const config: NextConfig = {
  output: "export",
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
};

export default config;
