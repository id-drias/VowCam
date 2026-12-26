import { networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Phones on the same Wi-Fi and common HTTPS tunnels may load the dev server.
 * Production ignores this list.
 */
function devOrigins(): string[] {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => address!.address);
  return [...lan, '*.trycloudflare.com', '*.ngrok-free.app', '*.ngrok.app', '*.loca.lt'];
}

/** Storage on your own machine, such as MinIO, may speak plain HTTP. Every real provider is covered by `https:`. */
const storage = process.env.S3_ENDPOINT?.startsWith('http://') ? ` ${new URL(process.env.S3_ENDPOINT).origin}` : '';

const contentSecurityPolicy = [
  "default-src 'self'",
  // Photos, clips and voice notes come from blob: previews and the storage bucket's own host.
  "img-src 'self' blob: data: https:" + storage,
  "media-src 'self' blob: https:" + storage,
  "connect-src 'self' https:" + (isDev ? ' ws: wss: http:' : storage),
  "script-src 'self' 'unsafe-inline'" + (isDev ? " 'unsafe-eval'" : ''),
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  allowedDevOrigins: isDev ? devOrigins() : undefined,
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'sharp', 'harfbuzzjs'],
  // Both draw text, with fonts they read from disk. The keys are globs, so the brackets need their backslashes.
  outputFileTracingIncludes: {
    '/api/host/events/\\[id\\]/print': ['./assets/fonts/**/*', './node_modules/harfbuzzjs/dist/harfbuzz.wasm'],
    '/api/e/\\[slug\\]/card': ['./assets/fonts/**/*', './node_modules/harfbuzzjs/dist/harfbuzz.wasm'],
  },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
