'use client';

import { readMyProfile, type MyProfile, type Progress } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import styles from './profile.module.css';

const titles = { basic: '初级工程师', mid: '中级工程师', high: '高级工程师', top: '卓越工程师' };
const camps = {
    camp: '卓工训练营',
    association: '深大协会',
} as const;
const associationStates = {
    in_association: '在会',
    withdrawn: '已退会',
    graduated: '已毕业',
    non_association: '非协会成员',
} as const;
type Affiliation = keyof typeof camps | null;

/**
 * 后端补充的本人档案展示字段。
 * 未提供或值不合法时保持字段为空，不按用户名或现有字段反推归属。
 */
type ProfileDetails = MyProfile & {
    affiliation?: string | null;
    associationStatus?: string | null;
    campPeriods?: number[] | null;
    seatInfo?: {
        campYear?: string | null;
        classroom?: string | null;
        seatNumber?: string | null;
    } | null;
};

/** 将数据库等级代码转换为稳定的中文展示名称；没有有效等级时显示未认证。 */
function levelText(levels: MyProfile['engineerLevels'] | undefined | null) {
    if (!Array.isArray(levels) || levels.length === 0 || levels.some(level => !Object.hasOwn(titles, level))) {
        return '尚未认证';
    }
    return levels.map(level => titles[level]).join('、');
}

function text(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function associationState(value: unknown) {
    const raw = text(value);
    if (!raw) return undefined;
    return associationStates[raw as keyof typeof associationStates] ?? raw;
}

/** 后端返回稳定枚举或最终中文名称；未知值不猜测。 */
function affiliationOf(value: unknown): Affiliation {
    const source = text(value);
    const key = source?.replace(/[\s_-]/g, '').toLowerCase();
    if (key === 'camp' || key === 'trainingcamp' || source === camps.camp) return 'camp';
    if (key === 'association' || key === 'szassociation' || source === camps.association) return 'association';
    return null;
}

/** 只有明确数组才认为培训经历已读取；营期最终以一段逗号连接的文本显示。 */
function campHistory(value: ProfileDetails['campPeriods']) {
    if (value === undefined || value === null) return null;
    if (!Array.isArray(value) || value.some(year => !Number.isInteger(year) || year < 1000 || year > 9999)) return null;
    return [...new Set(value)].sort((a, b) => b - a).map(year => `${year}年暑期训练营`);
}

function seatOf(profile: ProfileDetails) {
    const value = profile.seatInfo;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const campYear = text(value.campYear), classroom = text(value.classroom), seatNumber = text(value.seatNumber);
    if (!campYear && !classroom && !seatNumber) return null;
    return { campYear: campYear ?? '', classroom: classroom ?? '', seatNumber: seatNumber ?? '' };
}

function currentCourses(progress: Progress | undefined, _pending?: boolean) {
    if (!progress) return '';
    const names = progress.levels.filter(level => !level.locked)
        .flatMap(level => level.courses.map(course => text(course.name)));
    const available = [...new Set(names.filter((name): name is string => !!name))];
    return available.length ? available.join('、') : '';
}

function valueText(value: unknown) {
    return text(value) ?? '';
}

/** 只读本人资料；未取得数据时保留档案结构与字段标签，不显示读取中占位文案。 */
export default function ProfilePanel({ accountId, progress, progressPending }: {
    accountId?: string; progress?: Progress; progressPending?: boolean;
}) {
    const { data: profile } = usePersonalRead<MyProfile>(accountId, readMyProfile);
    const details = (profile ?? {}) as ProfileDetails;
    const affiliation = affiliationOf(details.affiliation);
    const history = campHistory(details.campPeriods);
    const seat = affiliation === 'camp' ? seatOf(details) : null;
    const name = text(profile?.name);
    const course = currentCourses(progress, progressPending);
    const base = [
        ['学校', valueText(profile?.school)],
        ['专业', valueText(profile?.major)],
        ['年级', valueText(profile?.grade)],
        ['部门', text(profile?.department) ?? '待补充'],
        ['身份', valueText(profile?.identity)],
    ] as const;
    const fields = affiliation === 'association' ? [
        ...base,
        ['协会状态', associationState(details.associationStatus) ?? ''],
        ['培训状态', valueText(profile?.trainingStatus)],
        ['当前课程', course],
        ['工程师等级', levelText(profile?.engineerLevels)],
    ] : [
        ...base,
        [affiliation === 'camp' ? '参训状态' : '培训状态', valueText(profile?.trainingStatus)],
        ['当前课程', course],
        ['工程师等级', levelText(profile?.engineerLevels)],
    ];

    return <section className={styles.profile} aria-label="本人档案">
        <div className={styles.header}>
            <span className={styles.avatar} aria-hidden="true">{name ? Array.from(name)[0] : ''}</span>
            <h2>{name}</h2>
            <span className={styles.unit} data-affiliation={affiliation ?? 'unknown'}
                aria-label={`归属单位：${affiliation ? camps[affiliation] : ''}`}>
                {affiliation ? camps[affiliation] : ''}
            </span>
        </div>
        <div className={styles.details}>
            <dl className={styles.fields}>
                {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {seat && <section className={styles.seat} aria-label="座位信息">
                <h3>座位信息</h3>
                <dl>
                    <div><dt>所属训练营年度</dt><dd>{seat.campYear}</dd></div>
                    <div><dt>教室</dt><dd>{seat.classroom}</dd></div>
                    <div><dt>座位号</dt><dd>{seat.seatNumber}</dd></div>
                </dl>
            </section>}
            <section className={styles.experience} aria-label="培训经历">
                <h3>培训经历</h3>
                {history === null ? <p /> : history.length
                    ? <p>{history.join('，')}</p>
                    : <p>暂无记录</p>}
            </section>
        </div>
        <p className={styles.note}>如需修改资料，请联系管理员。</p>
    </section>;
}
