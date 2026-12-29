// 接入公共页面框架并提供助教关注工作台路由。
import Today from '../../today/Today';

export const metadata = { title: '需要关注 · 卓工协会' };

/** 使用当前助教的日常分配读取关注学员，不从其他职责扩大范围。 */
export default function AttentionPage() {
    return <Today section="attention" />;
}
