/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,

  // Enable gzip compression for all responses
  compress: true,

  // Remove the X-Powered-By header (minor security + removes unnecessary bytes)
  poweredByHeader: false,

  // Tree-shake large packages to only import what's used
  experimental: {
    optimizePackageImports: ['sweetalert2'],
  },

  // PWA: never cache the service worker itself; let it control the whole site.
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
    ];
  },
};

export default nextConfig;
