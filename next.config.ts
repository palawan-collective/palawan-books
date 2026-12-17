import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

const nextConfig: NextConfig = {
  output: "standalone",
  // SUSI reads its playbook and per-business memory from markdown at runtime.
  outputFileTracingIncludes: {
    "/api/v1/susi": ["./SUSI.md", "./memory/**/*.md"],
  },
};

const withMDX = createMDX();

export default withMDX(nextConfig);
