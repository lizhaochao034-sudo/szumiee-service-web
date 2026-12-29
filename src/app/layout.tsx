import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
import { PreferencesProvider } from './settings/usePreferences'

export const metadata: Metadata = {
  title: '培养服务平台',
}

/** 提供服务平台共用的文档结构、中文语言和账号外观运行时状态。 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body><PreferencesProvider>{children}</PreferencesProvider></body>
    </html>
  )
}
