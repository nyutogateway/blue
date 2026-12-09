import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@bue/shared"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Asset uploads (photos, transcripts) go through a server action; the bucket itself caps files at 25 MB.
    serverActions: { bodySizeLimit: "26mb" },
    proxyClientMaxBodySize: "26mb",
  },
};

export default nextConfig;
