/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return ['/auth/:path*', '/register', '/api/auth/:path*'].map((source) => ({
      source, headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'no-store, max-age=0' },
      ],
    }));
  },
  async rewrites() {
    const backendUrl = process.env.BACKEND_API_URL || "http://localhost:8080";
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
