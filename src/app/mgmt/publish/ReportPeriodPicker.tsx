'use client';

import type { ReportPeriod } from '../../report-period';

/** 发布和改期共用相同的上午、下午选择按键。 */
export default function ReportPeriodPicker({
    value,
    onChange,
    disabled = false,
    label = '汇报时段',
    caption = '时段',
}: {
    value: ReportPeriod | '';
    onChange: (period: ReportPeriod) => void;
    disabled?: boolean;
    label?: string;
    caption?: string;
}) {
    return (
        <div className="report-period-field" role="group" aria-label={label}>
            <span>{caption}</span>
            <div className="report-period-buttons">
                {(['上午', '下午'] as const).map((period) => (
                    <button
                        type="button"
                        key={period}
                        disabled={disabled}
                        aria-pressed={value === period}
                        onClick={() => onChange(period)}
                    >
                        {period}
                    </button>
                ))}
            </div>
        </div>
    );
}
