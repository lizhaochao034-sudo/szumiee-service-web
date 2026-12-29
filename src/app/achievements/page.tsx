/** 成就入口沿用公共侧栏和本人会话。 */
import Today from '../today/Today';

export const metadata = { title: '我的成就 · 卓工协会' };

/** 展示个人奖章与项目，证书留在「工程师等级」。 */
export default function AchievementsPage() {
    return <Today section="achievements" />;
}
