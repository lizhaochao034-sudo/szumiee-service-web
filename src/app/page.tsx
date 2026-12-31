// 将站点根路径重定向到登录后首页。
import { redirect } from 'next/navigation';

/** 未登录时展示登录页；已有有效 HttpOnly 会话的浏览器进入统一首页确认身份。 */
export default function HomePage() {
    redirect('/today');
}
