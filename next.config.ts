import type { NextConfig } from "next";

// Static export: no server code. Served under /satsang-receipt-web/ on GitHub Pages
// (a project page, not a username.github.io root page), in dev and in the exported build alike.
export const BASE_PATH = "/satsang-receipt-web";

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  basePath: BASE_PATH,
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
};

export default nextConfig;
