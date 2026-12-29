/** 本人历史会话沿用公共菜单，与新建对话共用浮层。 */
import Today from '../today/Today';

export const metadata = { title: '历史聊天记录 · 卓工协会' };

/** 仅加载本人会话摘要，选中后再校验是否可继续。 */
export default function HistoryPage() {
    return <Today section="history" />;
}
