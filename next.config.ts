import type { NextConfig } from "next";

// Static export: no server code. Hosted on GitHub Pages (basePath is set when deployed).
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
