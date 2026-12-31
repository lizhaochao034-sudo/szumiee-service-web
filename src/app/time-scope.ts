/** 本人消息与待办共用的时间范围选项和本地日期区间换算。 */
export type TimeScope = 'all' | 'today' | 'week' | 'custom';

export const timeScopeOptions: [TimeScope, string][] = [
    ['all', '全部'],
    ['today', '今天'],
    ['week', '本周'],
    ['custom', '自定义时间范围'],
];

export type TimeRange = { startMs?: number; endMs?: number; error?: string };

/** 按本地零时计算半开区间，星期从周一开始且兼容夏令时。 */
export function timeRange(scope: TimeScope, from: string, until: string): TimeRange {
    if (scope === 'all') return {};
    if (scope === 'custom' && (!from || !until)) return { error: '请选择完整的开始和结束日期。' };
    const start = scope === 'custom' ? new Date(`${from}T00:00:00`) : new Date();
    start.setHours(0, 0, 0, 0);
    if (scope === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = scope === 'custom' ? new Date(`${until}T00:00:00`) : new Date(start);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return { error: '日期无效。' };
    if (start > end) return { error: '开始日期不能晚于结束日期。' };
    end.setDate(end.getDate() + (scope === 'week' ? 7 : 1));
    return { startMs: start.getTime(), endMs: end.getTime() };
}
