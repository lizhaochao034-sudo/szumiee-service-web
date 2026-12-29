// 接入公共页面框架并提供本人待办页面路由。
import Today from '../today/Today';

export const metadata = { title: '待办 · 卓工协会' };

/** 复用本人会话和侧栏，以统一的学习进度展示待办。 */
export default function TodosPage() {
    return <Today section="todos" />;
}
