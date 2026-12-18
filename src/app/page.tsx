import { redirect } from 'next/navigation';

/** 由本人首页统一确认登录状态。 */
export default function HomePage() { redirect('/today'); }
