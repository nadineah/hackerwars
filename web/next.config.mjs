import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The theme format + validator live in ../theme-core and are shared with the browser extension.
  // (the largest a form may be: a picture of MAX_UPLOAD_BYTES and the rest of the form)
  experimental: { externalDir: true, serverActions: { bodySizeLimit: '5mb', allowedOrigins: ['web-whimsy.web.app', 'web-whimsy.firebaseapp.com', 'webwhimsy.com', 'www.webwhimsy.com'] } },
  // Node-only; kept out of the bundler.
  serverExternalPackages: ['sharp', 'firebase-admin', '@resvg/resvg-js'],
  poweredByHeader: false,
  outputFileTracingRoot: path.join(here, '..'),
  webpack(config) {
    // Explicit aliases: the extension repo and the site have separate lockfiles, so do not rely on tsconfig discovery.
    config.resolve.alias = { ...config.resolve.alias, '@': path.join(here, 'src'), '@theme-core': path.join(here, '..', 'theme-core', 'src', 'index.ts') };
    return config;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'" },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};
export default nextConfig;
