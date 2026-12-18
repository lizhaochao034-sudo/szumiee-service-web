/** 设置页沿用公共侧栏、会话与退出流程。 */
import Today from '../today/Today';

export const metadata = { title: '设置 · 卓工协会' };

/** 打开本机偏好、资料和帮助入口。 */
export default function SettingsPage() { return <Today section="settings" />; }
