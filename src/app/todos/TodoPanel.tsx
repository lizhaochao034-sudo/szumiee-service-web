'use client';

/** 本人待办的筛选、维护与任务同步。 */
import Link from 'next/link';
import { useState } from 'react';
import type { TodoItem } from '../../api/generated';
import TodoEditor from './TodoEditor';
import TodoCandidates, { type Draft } from './TodoCandidates';
import { useTaskChoices } from './useTaskChoices';
import TimeScopeFilter from '../TimeScopeFilter';
import { useTodos, type Scope } from './useTodos';
import styles from './todos.module.css';

/**
 * 按筛选全集显示进度，并在每次写入后重新核对本人安排和学习状态。
 * @param props 外层登录页已核对的身份，换号后面板会重建。
 */
export default function TodoPanel({ accountId }: { accountId?: string }) {
    const [scope, setScope] = useState<Scope>('week');
    const [date, setDate] = useState('');
    const [rangeEnd, setRangeEnd] = useState('');
    const [editing, setEditing] = useState<TodoItem | 'new'>();
    const [menu, setMenu] = useState('');
    const [dateError, setDateError] = useState('');
    const [draft, setDraft] = useState<Draft>({ input: '', items: [] });
    const choices = useTaskChoices(accountId);
    const { result, busy, notice, failed, unsupported, reload, save } = useTodos(accountId, scope, date, rangeEnd);
    const isRangeInvalid = scope === 'custom' && !!date && !!rangeEnd && date > rangeEnd;
    const isDisabled = busy || !!editing || !!unsupported;
    const title =
        scope === 'week' ? '本周要做' : scope === 'today' ? '今天要做' : scope === 'custom' ? '指定日期安排' : '全部安排';
    const isLoading =
        !result && !failed && !unsupported && !isRangeInvalid && !(scope === 'custom' && (!date || !rangeEnd));

    function reschedule(item: TodoItem, value: string) {
        if (!value) {
            setDateError('请选择有效日期。');
            return;
        }
        setDateError('');
        if (item.date !== value) void save({ action: 'edit', item, date: value });
    }

    return (
        <section className={styles.panel} aria-label="本人待办" aria-busy={busy || isLoading}>
            <TimeScopeFilter
                scope={scope === 'date' ? 'custom' : scope}
                from={date}
                until={rangeEnd}
                disabled={isDisabled}
                onScopeChange={(value) => {
                    setMenu('');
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
            {dateError && <p role="alert">{dateError}</p>}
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
                {!result ? (
                    <span>—</span>
                ) : result.percent === null ? (
                    <span role="status">暂无安排</span>
                ) : (
                    <strong>{result.percent}%</strong>
                )}
                {result && result.percent !== null && (
                    <>
                        <progress aria-label="计划完成度" max={100} value={result.percent} />
                        <small>
                            {result.completed} / {result.total} 项已完成
                        </small>
                    </>
                )}
            </section>
            <section className={styles.list} aria-label="待办列表">
                <h2>
                    {title}
                    <span>{result ? `${result.total} 项` : '—'}</span>
                    <button
                        disabled={isDisabled || !result}
                        onClick={() => {
                            setMenu('');
                            setEditing('new');
                        }}
                    >
                        添加待办
                    </button>
                </h2>
                {!editing && (
                    <TodoCandidates
                        draft={draft}
                        update={setDraft}
                        choices={choices}
                        today={result?.today ?? ''}
                        busy={busy || !result}
                        save={save}
                    />
                )}
                {editing && result && (
                    <TodoEditor
                        choices={choices}
                        edit={editing === 'new' ? undefined : editing}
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
                        <div>
                            <b className={item.done ? styles.done : undefined}>{item.content}</b>
                            <small>
                                <span className={styles.todoKind} data-linked={item.task ? 'true' : 'false'}>
                                    {item.task ? '学习任务待办' : '个人待办'}
                                </span>
                                {item.task?.locked && <span className={styles.todoTag}>必做已锁定</span>}
                                {item.task?.locked === null && <span className={styles.todoTag}>锁定状态待核</span>}
                            </small>
                        </div>
                        <label>
                            安排日期{' '}
                            <input
                                type="date"
                                value={item.date}
                                disabled={isDisabled}
                                onChange={(event) => reschedule(item, event.target.value)}
                            />
                        </label>
                        {item.task && (
                            <Link
                                href={{
                                    pathname: '/learning',
                                    query: {
                                        courseId: item.task.courseId,
                                        chapter: item.task.chapterId,
                                    },
                                }}
                            >
                                前往学习
                            </Link>
                        )}
                        <button
                            aria-label="待办菜单"
                            aria-expanded={menu === item.id}
                            disabled={isDisabled}
                            onClick={() => setMenu(menu === item.id ? '' : item.id)}
                        >
                            ⋯
                        </button>
                        {menu === item.id && (
                            <>
                                {!item.task && (
                                    <button
                                        disabled={isDisabled}
                                        onClick={() => {
                                            setMenu('');
                                            setEditing(item);
                                        }}
                                    >
                                        编辑待办
                                    </button>
                                )}
                                <button
                                    disabled={isDisabled}
                                    onClick={() => {
                                        setMenu('');
                                        void save({ action: 'delete', item });
                                    }}
                                >
                                    删除待办
                                </button>
                            </>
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
