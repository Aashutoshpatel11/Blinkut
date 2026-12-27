import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `http://${process.env.BACKEND_EC2_IP}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;