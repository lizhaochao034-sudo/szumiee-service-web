/** 以同一次本人成就回读渲染奖章、获得原因与项目。 */
'use client';

import { readMyAchievements, type MyAchievements } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import styles from './achievements.module.css';

const statusNames = { active: '进行中', completed: '已结项', unknown: '待核对' };

/** 使用重复图案绘制一枚一星，避免按数量创建大量节点。 */
function MedalRow({ total }: { total: number }) {
    return <div className={styles.medals} aria-hidden="true">
        <svg width={total * 54 - 10} height="44">
            <defs>
                <pattern id="achievement-medal" width="54" height="44" patternUnits="userSpaceOnUse">
                    <circle cx="22" cy="22" r="21" fill="var(--tint)" stroke="var(--edge)" strokeWidth="1.5" />
                    <text x="22" y="29" fill="var(--accent)" textAnchor="middle" fontSize="21">★</text>
                </pattern>
            </defs>
            <rect width="100%" height="44" fill="url(#achievement-medal)" />
        </svg>
    </div>;
}

/** 只读本人的有效奖章和项目；未取得数据时保留三块结构与数据占位。 */
export default function AchievementPanel({ accountId }: { accountId?: string }) {
    const { data, retry } = usePersonalRead<MyAchievements>(accountId, readMyAchievements);

    return <div className={styles.layout} aria-busy={data === undefined}>
        {data === undefined && <p className={styles.state} role="status">正在读取成就…</p>}
        {data === null && <p className={`${styles.state} ${styles.error}`} role="alert">成就暂不可用。{' '}
            <button onClick={retry}>重新读取</button>
        </p>}
        <section className={styles.summary} aria-label="全部成就">
            <h2>全部成就 <span>{data ? `共 ${data.total} 枚` : '—'}</span></h2>
            {!data ? <div className={styles.emptyMedals} aria-hidden="true">—</div>
                : data.total > 0 ? <MedalRow total={data.total} />
                    : <div className={styles.emptyMedals} role="status">暂无</div>}
        </section>
        <section aria-label="奖章明细">
            <h2>奖章明细</h2>
            {!data ? <p>—</p> : data.badges.length ? <ul>{data.badges.map(badge => <li key={badge.id}>
                <b>{badge.name}</b><span>{badge.reason ?? '原因待补充'}</span><small>{badge.count} 枚</small>
            </li>)}</ul> : <p>暂无</p>}
        </section>
        <section aria-label="我的项目">
            <h2>我的项目</h2>
            {!data ? <p>—</p> : data.projects === null ? <p>暂无</p> : data.projects.length ? <ul>
                {data.projects.map(project => <li key={project.id}>
                    <b>{project.name}</b><small>{statusNames[project.status] ?? '待核对'}</small>
                </li>)}
            </ul> : <p>暂无</p>}
        </section>
    </div>;
}
