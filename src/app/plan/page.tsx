// 接入公共页面框架并提供本人规划页面路由。
import Today from '../today/Today';

export const metadata = { title: '我的规划 · 卓工协会' };

/** 复用本人登录与侧栏，只展示当前账号的独立规划。 */
export default function PlanPage() {
    return <Today section="plan" />;
}
