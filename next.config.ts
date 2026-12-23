import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Isolated build output for demo instances (e.g., Azarraga Glass)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // SUSI reads its playbook, accountant agent definition and per-business
  // memory from markdown at runtime.
  outputFileTracingIncludes: {
    "/api/v1/susi": ["./SUSI.md", "./agents/**/*.md", "./memory/**/*.md"],
    "/api/v1/susi/**": ["./SUSI.md", "./agents/**/*.md", "./memory/**/*.md"],
    "/api/mcp": ["./SUSI.md", "./agents/**/*.md", "./memory/**/*.md"],
  },
};

const withMDX = createMDX();

export default withMDX(nextConfig);
