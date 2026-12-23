'use client';

import { readMyProfile, type MyProfile } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import styles from './profile.module.css';

const titles = { basic: '初级工程师', mid: '中级工程师', high: '高级工程师', top: '卓越工程师' };
const fields = [
    ['name', '姓名'], ['school', '学校'], ['major', '专业'], ['grade', '年级'],
    ['studentNumber', '学号'], ['department', '部门'], ['identity', '身份'], ['trainingStatus', '培训状态'],
] as const;

/** 仅展示已生效的工程师称谓，来源不明时不能写成尚未认定。 */
function levelText(levels: MyProfile['engineerLevels']) {
    if (!Array.isArray(levels) || levels.some(level => !Object.hasOwn(titles, level))) return '待核对';
    return levels.length ? levels.map(level => titles[level]).join('、') : '尚未认定';
}

/** 只读本人九项资料；账号由外层会话提供，切换账号时丢弃旧请求和结果。 */
export default function ProfilePanel({ accountId }: { accountId: string }) {
    const { data: profile, retry } = usePersonalRead<MyProfile>(accountId, readMyProfile);

    if (profile === undefined) return <p role="status">正在读取个人资料…</p>;
    if (!profile) return <div role="alert">个人资料暂不可用。{' '}
        <button onClick={retry}>重新读取</button>
    </div>;

    const name = profile.name?.trim();
    return <section className={styles.profile} aria-label="本人档案">
        <div className={styles.header}>
            <span aria-hidden="true">{name ? Array.from(name)[0] : '—'}</span><h2>{name || '待补充'}</h2>
        </div>
        <dl className={styles.fields}>
            {fields.map(([key, label]) => <div key={key}>
                <dt>{label}</dt><dd>{profile[key]?.trim() || '待补充'}</dd>
            </div>)}
            <div><dt>工程师等级</dt><dd>{levelText(profile.engineerLevels)}</dd></div>
        </dl>
        <p>如需修改资料，请联系管理员。</p>
    </section>;
}
