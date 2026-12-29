/** 本人成就展示契约。基础 GET 已存在；可选扩展字段待后端逐步接入。 */
import { readMyAchievements, type BadgeDetail, type MemberProject, type MyAchievements } from '../../api/generated';

export type AchievementBadge = BadgeDetail & {
    /** 后端提供时按上海时区展示获得日期；缺失时不显示日期。 */
    awardedAt?: string | null;
};

export type AchievementProject = MemberProject & {
    /** 后端确认后可选返回项目角色与简介，未接入时不由前端补造。 */
    role?: string | null;
    summary?: string | null;
    /** 只有后端提供的项目日期才用于展示。 */
    startedAt?: string | null;
    completedAt?: string | null;
};

export type AchievementPage = Omit<MyAchievements, 'badges' | 'projects'> & {
    badges: AchievementBadge[];
    projects: AchievementProject[] | null;
};

/** 可选徽章图鉴接口类型；当前产品决定不展示该模块，类型保留供后续后端/产品需要时复用。 */
export type AchievementCatalogItem = {
    id: string;
    name: string;
    description: string;
    status: 'earned' | 'in_progress' | 'not_started' | 'unknown';
    awardedCount: number;
    iconKey: string | null;
    rarity: string | null;
    awardedAt?: string | null;
    progress: { current: number; required: number; label: string } | null;
};

export type AchievementCatalog = {
    accountId: string;
    available: boolean;
    items: AchievementCatalogItem[];
    total: number;
    earned: number;
};

export type AchievementCatalogReadResult =
    | { state: 'success'; data: AchievementCatalog }
    | { state: 'not-connected' | 'unavailable' | 'unauthorized' };

/** 成就页面按来源分别呈现三个必要状态，不把 404/503 折成空成就。 */
export type AchievementReadResult =
    | { state: 'success'; data: AchievementPage; response: Response }
    | { state: 'not-connected' | 'unavailable'; response?: Response }
    | { state: 'unauthorized'; response: Response };

/** 沿用现有 SDK GET；后端更新 OpenAPI 后这里的扩展字段由生成类型接管。 */
export async function readAchievementPage(options: {
    baseUrl: string;
    cache: 'no-store';
    signal: AbortSignal;
}): Promise<AchievementReadResult> {
    try {
        const { data, response } = await readMyAchievements(options);
        if (response?.status === 401) return { state: 'unauthorized', response };
        if (response?.status === 404) return { state: 'not-connected', response };
        if (!response?.ok || !data) return { state: 'unavailable', response };
        return { state: 'success', data: data as AchievementPage, response };
    } catch {
        return { state: 'unavailable' };
    }
}

/**
 * 读取后端可选提供的本人徽章图鉴。当前成就页不调用/不渲染图鉴模块，
 * 此适配保留供未来后端提供后另行启用；本地未实现时返回 not-connected。
 * @param signal 调用方卸载时主动中止请求。
 */
export async function readAchievementCatalog(signal?: AbortSignal): Promise<AchievementCatalogReadResult> {
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
    try {
        const response = await fetch(`${base}/api/v1/me/achievement-catalog`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal,
        });
        if (response.status === 401) return { state: 'unauthorized' };
        if (response.status === 404) return { state: 'not-connected' };
        if (!response.ok) return { state: 'unavailable' };
        const data = (await response.json()) as AchievementCatalog;
        const isCatalogValid =
            typeof data?.accountId === 'string' &&
            typeof data.available === 'boolean' &&
            Array.isArray(data.items) &&
            Number.isSafeInteger(data.total) &&
            data.total >= 0 &&
            Number.isSafeInteger(data.earned) &&
            data.earned >= 0 &&
            data.items.every(
                (item) =>
                    typeof item?.id === 'string' &&
                    !!item.id.trim() &&
                    typeof item.name === 'string' &&
                    typeof item.description === 'string' &&
                    ['earned', 'in_progress', 'not_started', 'unknown'].includes(item.status) &&
                    Number.isSafeInteger(item.awardedCount) &&
                    item.awardedCount >= 0 &&
                    (item.iconKey === null || typeof item.iconKey === 'string') &&
                    (item.rarity === null || typeof item.rarity === 'string') &&
                    (item.awardedAt === undefined || item.awardedAt === null || typeof item.awardedAt === 'string') &&
                    (item.progress === null ||
                        (typeof item.progress?.label === 'string' &&
                            Number.isFinite(item.progress.current) &&
                            Number.isFinite(item.progress.required)))
            );
        if (
            !isCatalogValid ||
            data.earned > data.total ||
            data.total !== data.items.length ||
            data.earned !== data.items.filter((item) => item.status === 'earned').length
        ) {
            return { state: 'unavailable' };
        }
        return { state: 'success', data };
    } catch {
        return { state: 'unavailable' };
    }
}
