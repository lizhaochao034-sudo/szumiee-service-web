'use client';

/** 本人待办的筛选、进度、增删改与任务同步。 */
import { useState } from 'react';
import type { TodoItem } from '../../api/generated';
import TimeScopeFilter from '../TimeScopeFilter';
import TodoEditor from './TodoEditor';
import { useTaskChoices } from './useTaskChoices';
import { useTodos, type Scope } from './useTodos';
import styles from './todos.module.css';

/**
 * 默认展示全部时段，并在每个时间范围始终用同一条进度展示完成情况。
 * 添加、编辑、改期、删除直接显式呈现，不再重复学习页面入口或全局助手。
 * @param props 外层登录页已核对的身份，换号后面板会重建。
 */
export default function TodoPanel({ accountId }: { accountId?: string }) {
    const [scope, setScope] = useState<Scope>('all');
    const [date, setDate] = useState('');
    const [rangeEnd, setRangeEnd] = useState('');
    const [editing, setEditing] = useState<TodoItem | 'new'>();
    const choices = useTaskChoices(accountId);
    const { result, busy, notice, failed, unsupported, reload, save } = useTodos(accountId, scope, date, rangeEnd);
    const isRangeInvalid = scope === 'custom' && !!date && !!rangeEnd && date > rangeEnd;
    const isDisabled = busy || !!editing || !!unsupported;
    const isLoading =
        !result && !failed && !unsupported && !isRangeInvalid && !(scope === 'custom' && (!date || !rangeEnd));
    const percent = result ? (result.percent ?? 0) : null;

    return (
        <section className={styles.panel} aria-label="本人待办" aria-busy={busy || isLoading}>
            <header>
                <h1>待办</h1>
                {result && (
                    <span>
                        {result.total - result.completed} 项未完成  共 {result.total} 项
                    </span>
                )}
            </header>
            <TimeScopeFilter
                scope={scope === 'date' ? 'custom' : scope}
                from={date}
                until={rangeEnd}
                disabled={isDisabled}
                onScopeChange={(value) => {
                    setEditing(undefined);
                    setScope(value);
                    if (value === 'custom' && result) {
                        if (!date) setDate(result.today);
                        if (!rangeEnd) setRangeEnd(result.today);
                    }
                }}
                onFromChange={(value) => setDate(value)}
                onUntilChange={(value) => setRangeEnd(value)}
            />
            {notice && (
                <p role="status" className={styles.notice}>
                    {notice}
                </p>
            )}
            {unsupported ? (
                <p role="status">当前后端版本暂未提供待办功能。</p>
            ) : failed ? (
                <p role="alert">
                    暂时无法读取本人待办，请重试。<button onClick={reload}>重新读取</button>
                </p>
            ) : isRangeInvalid ? (
                <p role="status">开始日期不能晚于结束日期。</p>
            ) : scope === 'custom' && (!date || !rangeEnd) ? (
                <p role="status">请选择完整的开始和结束日期。</p>
            ) : (
                isLoading && <p role="status">正在读取待办…</p>
            )}
            <section className={styles.completion} aria-label="计划完成度">
                <b>计划完成度</b>
                {result ? <strong>{percent}%</strong> : <span>—</span>}
                {result && (
                    <>
                        <progress aria-label="计划完成度" max={100} value={percent ?? 0} />
                        <small>{result.total ? `${result.completed} / ${result.total} 项已完成` : '所选时间范围暂无安排'}</small>
                    </>
                )}
            </section>
            <section className={styles.list} aria-label="待办列表">
                <h2>
                    <span>共 {result ? result.total : '—'} 项</span>
                    <button
                        className={styles.addButton}
                        disabled={isDisabled || !result}
                        onClick={() => setEditing('new')}
                    >
                        添加待办
                    </button>
                </h2>
                {editing === 'new' && result && (
                    <TodoEditor
                        choices={choices}
                        initialDate={scope === 'custom' ? date : result.today}
                        busy={busy}
                        save={save}
                        cancel={() => setEditing(undefined)}
                    />
                )}
                {result?.items.map((item) => (
                    <article className={styles.item} key={item.id}>
                        <input
                            type="checkbox"
                            checked={item.done}
                            aria-label={item.content}
                            disabled={isDisabled || (!!item.task && item.task.locked !== false)}
                            onChange={() => void save({ action: 'complete', item })}
                        />
                        <div className={styles.itemBody}>
                            <b className={item.done ? styles.done : undefined}>{item.content}</b>
                            <div className={styles.itemMeta}>
                                <span className={styles.todoKind} data-linked={item.task ? 'true' : 'false'}>
                                    {item.task ? '学习任务待办' : '个人待办'}
                                </span>
                                <span className={styles.itemDate}>
                                    <span>安排日期</span>
                                    <strong>{item.date}</strong>
                                </span>
                            </div>
                        </div>
                        <div className={styles.itemActions}>
                            <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => setEditing(editing === item ? undefined : item)}
                            >
                                {item.task ? '改期' : '编辑'}
                            </button>
                            <button
                                type="button"
                                className={styles.deleteButton}
                                disabled={isDisabled}
                                onClick={() => {
                                    setEditing(undefined);
                                    void save({ action: 'delete', item });
                                }}
                            >
                                删除
                            </button>
                        </div>
                        {editing === item && (
                            <TodoEditor
                                choices={choices}
                                edit={item}
                                initialDate={item.date}
                                busy={busy}
                                save={save}
                                cancel={() => setEditing(undefined)}
                            />
                        )}
                    </article>
                ))}
            </section>
            {result?.lastDeleted && (
                <div className={styles.notice}>
                    已删除待办，学习状态未改变{' '}
                    <button
                        disabled={isDisabled}
                        onClick={() => {
                            if (result.lastDeleted) void save({ action: 'restore', item: result.lastDeleted });
                        }}
                    >
                        撤销最近删除
                    </button>
                </div>
            )}
        </section>
    );
}
