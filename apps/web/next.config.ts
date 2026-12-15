import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const apiUrl = process.env.API_URL ?? 'http://localhost:4000';
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Linting runs in `pnpm lint` (flat config); don't repeat it inside `next build`.
  eslint: { ignoreDuringBuilds: true },
  // The browser only ever talks to /api/*; Next forwards it to the backend (mvp-plan §4).
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }];
  },
};

export default withNextIntl(nextConfig);
