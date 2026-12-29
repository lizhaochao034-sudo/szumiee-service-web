// 接入公共页面框架并提供部长汇报发布路由。
import Today from '../../today/Today';
import '../../report-period.css';

export const metadata = { title: '汇报发布 · 卓工协会' };

/** 在统一职责菜单下进入部长的汇报发布页。 */
export default function PublishPage() {
    return <Today section="publish" />;
}
