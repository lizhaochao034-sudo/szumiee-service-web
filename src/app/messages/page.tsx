// 接入公共页面框架并提供本人消息页面路由。
import Today from '../today/Today';

export const metadata = { title: '消息 · 卓工协会' };

/** 消息页复用本人会话和侧栏，职务不扩大收件范围。 */
export default function MessagesPage() {
    return <Today section="messages" />;
}
