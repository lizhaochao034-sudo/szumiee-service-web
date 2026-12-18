import type { NextConfig } from 'next'

// 部署到子路径时（例如 /servicesys）通过 NEXT_BASE_PATH 注入；本地开发留空。
const basePath = process.env.NEXT_BASE_PATH ?? ''
const apiProxyOrigin = process.env.API_PROXY_ORIGIN ?? 'http://127.0.0.1:8002'

const nextConfig: NextConfig = {
  output: 'standalone',
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  async redirects() {
    return ['/learning-progress.html', '/chapter.html'].map(source => ({
      source, destination: '/learning', permanent: false,
    }))
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiProxyOrigin}/api/:path*` }]
  },
  ...(basePath ? { basePath } : {}),
}

export default nextConfig
