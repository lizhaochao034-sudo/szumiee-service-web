// 接入公共页面框架并提供工程师等级页面路由。
import Today from '../today/Today';

export const metadata = { title: '工程师等级 · 卓工协会' };

/** 使用当前登录学员的身份展示四档课程条件。 */
export default function LevelPage() {
    return <Today section="level" />;
}
