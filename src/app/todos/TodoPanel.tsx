'use client';

/** 本人待办的筛选、维护与任务同步。 */
import Link from 'next/link';
import { useState } from 'react';
import type { TodoItem } from '../../api/generated';
import TodoEditor from './TodoEditor';
import TodoCandidates, { type Draft } from './TodoCandidates';
import { useTaskChoices } from './useTaskChoices';
import { useTodos, type Scope } from './useTodos';
import styles from './todos.module.css';

const filters: [Scope, string][] = [
    ['week', '本周'],
    ['today', '今天'],
    ['all', '全部'],
    ['date', '日期'],
];

/**
 * 按筛选全集显示进度，并在每次写入后重新核对本人安排和学习状态。
 * @param props 外层登录页已核对的身份，换号后面板会重建。
 */
export default function TodoPanel({ accountId }: { accountId?: string }) {
    const [scope, setScope] = useState<Scope>('week');
    const [date, setDate] = useState('');
    const [editing, setEditing] = useState<TodoItem | 'new'>();
    const [menu, setMenu] = useState('');
    const [dateError, setDateError] = useState('');
    const [draft, setDraft] = useState<Draft>({ input: '', items: [] });
    const choices = useTaskChoices(accountId);
    const { result, busy, notice, failed, unsupported, reload, save } = useTodos(accountId, scope, date);
    const isDisabled = busy || !!editing || !!unsupported;
    const title =
        scope === 'week' ? '本周要做' : scope === 'today' ? '今天要做' : scope === 'date' ? '指定日期安排' : '全部安排';
    const isLoading = !result && !failed && !unsupported && !(scope === 'date' && !date);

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
            <div className={styles.filters} role="group" aria-label="待办筛选">
                {filters.map(([value, label]) => (
                    <button
                        key={value}
                        aria-pressed={scope === value}
                        disabled={isDisabled}
                        className={scope === value ? styles.selected : ''}
                        onClick={() => {
                            if (value === 'date' && !date && result) setDate(result.today);
                            setMenu('');
                            setScope(value);
                        }}
                    >
                        {label}
                    </button>
                ))}
                {scope === 'date' && (
                    <input
                        type="date"
                        aria-label="筛选日期"
                        value={date}
                        disabled={isDisabled}
                        onChange={(event) => setDate(event.target.value)}
                    />
                )}
            </div>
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
            ) : scope === 'date' && !date ? (
                <p role="status">请选择筛选日期。</p>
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
                        initialDate={scope === 'date' ? date : result.today}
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
                                {item.task ? '关联学习任务' : '个人待办'} · {item.done ? '已完成' : '未完成'}
                                {item.task?.locked && ' · 必做已锁定'}
                                {item.task?.locked === null && ' · 锁定状态待核'}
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
                    已删除待办，学习状态未改变 ·{' '}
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
