// 配置 Next.js 子路径、重定向与独立部署输出。
import type { NextConfig } from 'next';

// 部署到子路径时（例如 /servicesys）通过 NEXT_BASE_PATH 注入；本地开发留空。
const basePath = process.env.NEXT_BASE_PATH ?? '';

const nextConfig: NextConfig = {
    output: 'standalone',
    // 本地联调使用 127.0.0.1 访问时允许 Next.js 开发资源和 HMR。
    allowedDevOrigins: ['127.0.0.1', 'localhost'],
    env: { NEXT_PUBLIC_BASE_PATH: basePath },
    async redirects() {
        return ['/learning-progress.html', '/chapter.html'].map((source) => ({
            source,
            destination: '/learning',
            permanent: false,
        }));
    },
    ...(basePath ? { basePath } : {}),
};

export default nextConfig;
