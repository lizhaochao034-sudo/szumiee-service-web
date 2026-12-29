// 定义前端 ESLint 规则并排除构建产物和生成代码。
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

export default defineConfig([
    ...nextVitals,
    ...nextTypeScript,
    globalIgnores(['.next/**', 'out/**', 'next-env.d.ts', 'src/api/generated/**']),
]);
