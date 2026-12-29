/** 设置页沿用公共侧栏、会话与退出流程。 */
import Today from '../today/Today';

export const metadata = { title: '设置 · 卓工协会' };

/** 打开设置页；外观本机保存，通知、资料、协会与模型 API 配置由后端提供。 */
export default function SettingsPage() {
    return <Today section="settings" />;
}
