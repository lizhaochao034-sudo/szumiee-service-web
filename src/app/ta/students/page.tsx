/** 助教日常负责名单独立路由，沿用统一身份检查。 */
import Today from '../../today/Today';

export const metadata = { title: '我负责的学员 · 卓工协会' };

/** 打开当前助教的六列名单，不使用现场汇报指派作为名单来源。 */
export default function StudentsPage() {
    return <Today section="students" />;
}
