// 提供全站 HTML 根布局、中文语言和默认页面标题。
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { PreferencesProvider } from './settings/usePreferences';

export const metadata: Metadata = {
    title: '培养服务平台',
};

/** 提供服务平台各页面共用的文档结构和中文语言设置。 */
export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="zh-CN">
            <body>
                <PreferencesProvider>{children}</PreferencesProvider>
            </body>
        </html>
    );
}
