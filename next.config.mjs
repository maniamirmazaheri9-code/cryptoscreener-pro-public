/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Prisma is loaded at runtime only (see src/lib/db.ts) and must never be
    // bundled by webpack, otherwise an un-generated client breaks the build.
    serverComponentsExternalPackages: ['@prisma/client', 'prisma'],
  },
  eslint: {
    // Linting is a dedicated command (`npm run lint`) so that a style rule can
    // never block a production build.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
