/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  outputFileTracingIncludes: {
    '/*': ['./docs/private-api.md'],
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
