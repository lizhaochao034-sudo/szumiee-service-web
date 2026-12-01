import type { NextConfig } from 'next'

// 部署到子路径时（例如 /servicesys）通过 NEXT_BASE_PATH 注入；本地开发留空。
const basePath = process.env.NEXT_BASE_PATH ?? ''

const nextConfig: NextConfig = {
  output: 'standalone',
  ...(basePath ? { basePath } : {}),
}

export default nextConfig
