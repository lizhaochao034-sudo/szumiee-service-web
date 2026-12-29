// 接入公共页面框架并提供部长学生情况路由。
import Today from '../../today/Today';

export const metadata = { title: '学生情况 · 卓工协会' };

/** 复用职责导航并加载部长学生情况页面。 */
export default function StudentsPage() {
    return <Today section="mgmtStudents" />;
}
