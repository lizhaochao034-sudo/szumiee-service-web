/** 汇报只展示日历日期与明确时段；旧零点记录保留为日期，不臆造上午或下午。 */
export type ReportPeriod = '上午' | '下午';

/**
 * 以本地日历日期和明确时段生成汇报安排显示文字。
 * @param date 后端确认的本地日期；缺失时不补造。
 * @param period 明确的上午或下午时段；未知时段不推断。
 * @returns 日期与有效时段的空格分隔文本。
 */
export function reportTime(date: string | null | undefined, period?: ReportPeriod | '' | null) {
    return [date, period].filter(Boolean).join(' ');
}
