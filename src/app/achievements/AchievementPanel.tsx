/** 荣誉收藏墙：以真实奖章、原因与参与项目呈现本人成就；无数据时保留结构占位。 */
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { BadgeDetail, MemberProject } from '../../api/generated';
import {
    readAchievementCatalog,
    readAchievementPage,
    type AchievementCatalogReadResult,
    type AchievementReadResult,
} from './achievement-api';
import styles from './achievements.module.css';

/** 后端后续可补充的可选字段；缺失时仍按现有字段完整渲染。 */
type AchievementBadge = BadgeDetail & { awardedAt?: string | null };
type AchievementProject = MemberProject & {
    role?: string | null;
    summary?: string | null;
    startedAt?: string | null;
    completedAt?: string | null;
};

const statusNames = { active: '进行中', completed: '已结项', unknown: '待核对' };
const catalogStatusNames = {
    earned: '已获得', in_progress: '进行中', not_started: '未开始', unknown: '待核对',
} as const;
const iconMarks: Record<string, string> = { default: '★', learning: '✦', project: '◇', teamwork: '✧' };
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric',
});

function displayDate(value?: string | null) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? dateFormat.format(date) : null;
}

function text(value?: string | null) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** 只读本人的有效奖章、项目与可选图鉴；接口未接入与成功空数据分开呈现。 */
export default function AchievementPanel({ accountId }: { accountId?: string }) {
    const router = useRouter();
    const [result, setResult] = useState<{ key: string; value: AchievementReadResult }>();
    const [revision, setRevision] = useState(0);
    const [catalog, setCatalog] = useState<{ key: string; value: AchievementCatalogReadResult }>();
    const key = JSON.stringify([accountId, revision]);
    const current = result?.key === key ? result : undefined;
    const resultState = current?.value.state;
    const data = current?.value.state === 'success' ? current.value.data : undefined;
    const catalogKey = accountId ?? '';
    const currentCatalog = catalog?.key === catalogKey ? catalog.value : undefined;

    useEffect(() => {
        if (!accountId) return;
        const controller = new AbortController();
        void readAchievementPage({
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            cache: 'no-store',
            signal: controller.signal,
        }).then(reply => {
            if (controller.signal.aborted) return;
            if (reply.state === 'unauthorized') {
                router.replace('/login');
                return;
            }
            if (reply.state !== 'success') {
                setResult({ key, value: { state: reply.state === 'not-connected' ? 'not-connected' : 'unavailable' } });
                return;
            }
            if (reply.data.accountId !== accountId) {
                setResult({ key, value: { state: 'unavailable' } });
                return;
            }
            setResult({ key, value: reply });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ key, value: { state: 'unavailable' } });
        });
        return () => controller.abort();
    }, [accountId, key, router]);

    // 可选图鉴接口：只有后端返回合法目录时才显示扩展区，404/503 不阻断现有成就展示。
    useEffect(() => {
        if (!accountId) return;
        const controller = new AbortController();
        void readAchievementCatalog(controller.signal).then(reply => {
            if (controller.signal.aborted) return;
            if (reply.state === 'unauthorized') {
                router.replace('/login');
                return;
            }
            if (reply.state !== 'success' || reply.data.accountId !== accountId) {
                setCatalog({ key: catalogKey, value: { state: 'unavailable' } });
                return;
            }
            setCatalog({ key: catalogKey, value: reply });
        }).catch(() => {
            if (!controller.signal.aborted) setCatalog({ key: catalogKey, value: { state: 'unavailable' } });
        });
        return () => controller.abort();
    }, [accountId, catalogKey, router]);

    function retry() {
        setRevision(value => value + 1);
    }

    const total = data?.total ?? 0;
    const badges = data?.badges as AchievementBadge[] | undefined;
    const projects = data?.projects as AchievementProject[] | null | undefined;
    const catalogItems = currentCatalog?.state === 'success' && currentCatalog.data.available
        ? currentCatalog.data.items : [];

    return <div className={styles.page} aria-busy={data === undefined}>
        <section className={styles.hero} aria-label="荣誉徽章">
            <span className={styles.medal} data-size="hero" data-muted={!data || total === 0} aria-hidden="true">
                <span>★</span>
            </span>
            <div className={styles.heroBody}>
                <span className={styles.heroEyebrow}>荣誉徽章</span>
                <div className={styles.heroCount}>
                    <strong>{data ? total : '—'}</strong><span>枚已获得</span>
                </div>
                {current === undefined ? <p className={styles.heroLead} role="status">
                    {accountId ? '正在读取成就…' : '等待确认登录身份…'}
                </p> : resultState === 'not-connected' || resultState === 'unavailable'
                    ? <p className={`${styles.heroLead} ${styles.error}`} role="alert">
                        {resultState === 'not-connected' ? '成就接口尚未接入后端。' : '成就服务暂不可用。'}{' '}
                        <button type="button" onClick={retry}>重新读取</button>
                    </p>
                    : total > 0 ? <p className={styles.heroLead}>每一份努力，都在这里被记住。</p>
                    : <div className={styles.heroEmpty}>
                        <p className={styles.heroLead}>第一枚徽章，正在等你点亮。</p>
                        <Link className={styles.heroLink} href="/learning">去学习进度看看 <span aria-hidden="true">→</span></Link>
                    </div>}
            </div>
            <span className={styles.heroOrbit} aria-hidden="true" />
        </section>

        <div className={styles.columns}>
            <section className={`${styles.panel} ${styles.badgePanel}`} aria-label="已获得徽章">
                <header className={styles.panelHead}>
                    <div>
                        <span className={styles.eyebrow}>徽章收藏</span>
                        <h2>已获得徽章</h2>
                    </div>
                    <span className={styles.panelCount}>{badges ? `${badges.length} 种 · ${total} 枚` : '—'}</span>
                </header>
                {!badges ? <div className={styles.placeholder} aria-hidden="true">—</div>
                    : badges.length ? <ul className={styles.badgeGrid}>
                        {badges.map(badge => {
                            const awardedAt = displayDate(badge.awardedAt);
                            const reason = text(badge.reason) ?? '原因待补充';
                            return <li key={badge.id} className={styles.badgeCard}
                                aria-label={`${badge.name}，${reason}，${badge.count} 枚`}>
                                <span className={styles.medal} data-size="card" aria-hidden="true"><span>★</span></span>
                                <div className={styles.badgeBody}>
                                    <h3>{badge.name}</h3>
                                    <p>{reason}</p>
                                    {awardedAt && <time className={styles.badgeDate} dateTime={badge.awardedAt ?? undefined}>
                                        获得于 {awardedAt}
                                    </time>}
                                </div>
                                <span className={styles.badgeCount}>×{badge.count}</span>
                            </li>;
                        })}
                    </ul>
                    : <div className={styles.badgeEmpty}>
                        <span className={styles.emptyBadge} aria-hidden="true">☆</span>
                        <p>暂无已获得徽章</p>
                        <small>你的第一枚徽章会出现在这里。</small>
                    </div>}
            </section>

            <section className={`${styles.panel} ${styles.projectPanel}`} aria-label="参与项目">
                <header className={styles.panelHead}>
                    <div>
                        <span className={styles.eyebrow}>实践足迹</span>
                        <h2>参与项目</h2>
                    </div>
                    <span className={styles.panelCount}>{Array.isArray(projects) ? `${projects.length} 个` : '—'}</span>
                </header>
                {!data ? <div className={styles.placeholder} aria-hidden="true">—</div>
                    : projects === null ? <div className={styles.projectEmpty}>
                        <span className={styles.emptyProject} aria-hidden="true">◇</span>
                        <p>项目数据待接入</p>
                        <small>项目资料将由后端接入后显示。</small>
                    </div>
                    : projects?.length ? <ul className={styles.projectList}>
                        {projects.map(project => {
                            const startedAt = displayDate(project.startedAt);
                            const completedAt = displayDate(project.completedAt);
                            const role = text(project.role);
                            const summary = text(project.summary);
                            const status = Object.hasOwn(statusNames, project.status)
                                ? statusNames[project.status as keyof typeof statusNames] : '待核对';

                            return <li key={project.id} className={styles.projectCard}>
                                <div className={styles.projectInfo}>
                                    <strong>{project.name}</strong>
                                    {role && <span className={styles.projectRole}>{role}</span>}
                                    {summary && <p className={styles.projectSummary}>{summary}</p>}
                                    {startedAt && <time className={styles.projectDate} dateTime={project.startedAt ?? undefined}>
                                        开始于 {startedAt}
                                    </time>}
                                    {completedAt && <time className={styles.projectDate} dateTime={project.completedAt ?? undefined}>
                                        完成于 {completedAt}
                                    </time>}
                                </div>
                                <span className={styles.projectStatus} data-status={project.status}>{status}</span>
                            </li>;
                        })}
                    </ul>
                    : <div className={styles.projectEmpty}>
                        <span className={styles.emptyProject} aria-hidden="true">◇</span>
                        <p>暂无参与项目</p>
                        <small>确认参与项目后，会在这里留下记录。</small>
                    </div>}
            </section>
        </div>

        {catalogItems.length > 0 && currentCatalog?.state === 'success' && <section className={`${styles.panel} ${styles.catalogPanel}`} aria-label="徽章图鉴">
            <header className={styles.panelHead}>
                <div><span className={styles.eyebrow}>全部可获得</span><h2>徽章图鉴</h2></div>
                <span className={styles.panelCount}>{currentCatalog.data.earned}/{currentCatalog.data.total} 种已点亮</span>
            </header>
            <ul className={styles.catalogGrid}>
                {catalogItems.map(item => <li key={item.id} className={styles.catalogCard} data-status={item.status}>
                    <span className={styles.medal} data-size="card" data-muted={item.status !== 'earned'} aria-hidden="true">
                        <span>{iconMarks[item.iconKey ?? 'default'] ?? iconMarks.default}</span>
                    </span>
                    <div className={styles.badgeBody}>
                        <h3>{item.name}</h3><p>{item.description}</p>
                        {item.progress && <div className={styles.catalogProgress}>
                            <span>{item.progress.label}</span>
                            <progress aria-label={`${item.name}达成进度`} value={item.progress.current}
                                max={item.progress.required} />
                        </div>}
                        {displayDate(item.awardedAt) && <time className={styles.badgeDate}
                            dateTime={item.awardedAt ?? undefined}>获得于 {displayDate(item.awardedAt)}</time>}
                    </div>
                    <span className={styles.projectStatus} data-status={item.status}>
                        {catalogStatusNames[item.status]}
                    </span>
                    {item.awardedCount > 0 && <span className={styles.badgeCount}>×{item.awardedCount}</span>}
                </li>)}
            </ul>
        </section>}
    </div>;
}
