'use client';

/** 消息与待办共用的时间筛选组件，固定使用同一按钮顺序、选中态和日期区间。 */
import { timeScopeOptions, type TimeScope } from './time-scope';
import styles from './time-scope.module.css';

/**
 * 渲染统一时间筛选。
 * @param props 当前范围、日期区间、是否禁用和变化回调。
 * @returns 消息页与待办页共享的时间筛选工具。
 */
export default function TimeScopeFilter({
    scope,
    from,
    until,
    disabled = false,
    onScopeChange,
    onFromChange,
    onUntilChange,
}: {
    scope: TimeScope;
    from: string;
    until: string;
    disabled?: boolean;
    onScopeChange: (scope: TimeScope) => void;
    onFromChange: (value: string) => void;
    onUntilChange: (value: string) => void;
}) {
    return (
        <div className={styles.filters} role="group" aria-label="时间筛选">
            {timeScopeOptions.map(([value, label]) => (
                <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={scope === value}
                    className={scope === value ? styles.selected : undefined}
                    onClick={() => onScopeChange(value)}
                >
                    {label}
                </button>
            ))}
            {scope === 'custom' && (
                <div className={styles.dateRange}>
                    <label>
                        <span>开始日期</span>
                        <input
                            type="date"
                            aria-label="开始日期"
                            value={from}
                            disabled={disabled}
                            onChange={(event) => onFromChange(event.target.value)}
                        />
                    </label>
                    <span className={styles.rangeConnector} aria-hidden="true">至</span>
                    <label>
                        <span>结束日期</span>
                        <input
                            type="date"
                            aria-label="结束日期"
                            value={until}
                            disabled={disabled}
                            onChange={(event) => onUntilChange(event.target.value)}
                        />
                    </label>
                </div>
            )}
        </div>
    );
}
