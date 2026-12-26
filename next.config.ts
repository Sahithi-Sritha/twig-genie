import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite ships WASM and loads its data files from disk at runtime (local dev only).
  // Keeping it external stops Next from bundling the WASM binary.
  serverExternalPackages: ['@electric-sql/pglite', 'postgres'],
  experimental: {
    // MCP and eval scripts can stream larger payloads than the default 1 MB.
    proxyClientMaxBodySize: '2mb',
  },
};

export default nextConfig;
