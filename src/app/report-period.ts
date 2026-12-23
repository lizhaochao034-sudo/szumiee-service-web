/** 汇报只展示日历日期与明确时段；旧零点记录保留为日期，不臆造上午或下午。 */
export type ReportPeriod = '上午' | '下午';

export function reportTime(date: string | null | undefined, period?: ReportPeriod | '' | null) {
    return [date, period].filter(Boolean).join(' ');
}
