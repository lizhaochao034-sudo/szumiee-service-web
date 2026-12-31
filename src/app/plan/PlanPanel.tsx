'use client';

/** 以本人选择的规划范围展示并管理目标，顶部统一新增，列表按范围筛选而不挪动目标。 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMyPlan, deleteMyPlan, readMyPlans, updateMyPlan, type PlanItem } from '../../api/generated';
import FilterMenu from '../ta/FilterMenu';
import filterStyles from '../time-scope.module.css';
import styles from './plan.module.css';

type Scope = PlanItem['scope'];
type Filter = 'all' | Scope;
type Change = { remove: PlanItem } | { scope: Scope; content: string; date: string; edit?: PlanItem };
const scopeOptions: { value: Scope; label: string }[] = [
    { value: 'day', label: '今天' },
    { value: 'week', label: '本周' },
    { value: 'month', label: '本月' },
    { value: 'year', label: '本年' },
];
const scopeLabels: Record<Scope, string> = { day: '今天', week: '本周', month: '本月', year: '本年' };
const filterOptions: { value: Filter; label: string }[] = [{ value: 'all', label: '全部' }, ...scopeOptions];
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 顶部新增表单的默认目标完成日期采用本地日历日，不修改已有目标的日期。 */
function localDay() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * 办理本人规划，写入结果不明时先回读，不自动重放。
 * @param props 外层已确认的身份，换号时由外层卸载旧面板。
 */
export default function PlanPanel({ accountId }: { accountId?: string }) {
    const router = useRouter();
    const pending = useRef<AbortController | null>(null);
    const contentInput = useRef<HTMLInputElement>(null);
    const [items, setItems] = useState<PlanItem[]>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [unsupported, setUnsupported] = useState(false);
    const [filter, setFilter] = useState<Filter>('all');
    const [scope, setScope] = useState<Scope>('day');
    const [content, setContent] = useState('');
    const [date, setDate] = useState(localDay);
    const [fieldError, setFieldError] = useState('');
    const [edit, setEdit] = useState<PlanItem>();
    const [adding, setAdding] = useState(false);
    const composerOpen = adding || !!edit;
    const visible = items?.filter((item) => filter === 'all' || item.scope === filter);
    const locked = busy || !items;

    const load = useCallback(async () => {
        pending.current?.abort();
        const controller = new AbortController();
        pending.current = controller;
        setError('');
        setUnsupported(false);
        setItems(undefined);
        if (!accountId) return;
        try {
            const result = await readMyPlans({ ...options, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 404) {
                setUnsupported(true);
                return;
            }
            if (!result.data || result.data.accountId !== accountId) throw new Error();
            setItems(result.data.items);
        } catch {
            if (!controller.signal.aborted) setError('暂时无法读取本人规划，请重试。');
        } finally {
            if (pending.current === controller) pending.current = null;
        }
    }, [accountId, router]);

    useEffect(() => {
        const controller = new AbortController();
        // 首次读取和后续手动重读共用同一个卸载检查。
        const start = () => {
            if (!controller.signal.aborted) void load();
        };
        start();
        return () => {
            controller.abort();
            pending.current?.abort();
        };
    }, [load]);

    function resetForm(focus = false) {
        setEdit(undefined);
        setAdding(false);
        setScope('day');
        setContent('');
        setDate(localDay());
        setFieldError('');
        if (focus) contentInput.current?.focus();
    }

    function openComposer() {
        setEdit(undefined);
        setScope(filter === 'all' ? 'day' : filter);
        setContent('');
        setDate(localDay());
        setFieldError('');
        setAdding(true);
        requestAnimationFrame(() => contentInput.current?.focus());
    }

    function beginEdit(item: PlanItem) {
        setEdit(item);
        setAdding(false);
        setScope(item.scope);
        setContent(item.content);
        setDate(item.date);
        setFieldError('');
        requestAnimationFrame(() => contentInput.current?.focus());
    }

    async function save(change: Change) {
        if (!items || pending.current || !accountId) return false;
        const controller = new AbortController();
        pending.current = controller;
        const request = { ...options, signal: controller.signal };
        setBusy(true);
        try {
            const result =
                'remove' in change
                    ? await deleteMyPlan({
                          ...request,
                          path: { id: change.remove.id },
                          query: { expectedVersion: change.remove.version },
                      })
                    : change.edit
                      ? await updateMyPlan({
                            ...request,
                            path: { id: change.edit.id },
                            body: {
                                accountId,
                                content: change.content,
                                date: change.date,
                                expectedVersion: change.edit.version,
                            },
                        })
                      : await createMyPlan({
                            ...request,
                            body: {
                                accountId,
                                content: change.content,
                                date: change.date,
                                scope: change.scope,
                                requestKey: crypto.randomUUID(),
                            },
                        });
            if (controller.signal.aborted) return false;
            const status = result.response?.status;
            if (status === 401) {
                router.replace('/login');
                return false;
            }
            if (status === 404 || status === 409) {
                setError('规划或登录账号已变化，请重新读取后核对。');
                return false;
            }
            if ('remove' in change && status === 204) {
                setItems(items.filter((item) => item.id !== change.remove.id));
            } else if (!('remove' in change) && status === 200 && result.data) {
                const saved = result.data;
                if (saved.scope !== change.scope || (change.edit && saved.id !== change.edit.id)) throw new Error();
                setItems(change.edit ? items.map((item) => (item.id === saved.id ? saved : item)) : [...items, saved]);
            } else {
                throw new Error();
            }
            return true;
        } catch {
            if (!controller.signal.aborted) setError('操作结果尚未确认，请重新读取后核对，避免重复添加。');
            return false;
        } finally {
            if (!controller.signal.aborted) setBusy(false);
            if (pending.current === controller) pending.current = null;
        }
    }

    async function submit() {
        const trimmed = content.trim();
        if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            setFieldError('请填写规划内容和有效的目标完成日期。');
            return;
        }
        setFieldError('');
        const creating = !edit;
        const saved = await save({ scope: edit?.scope ?? scope, content: trimmed, date, ...(edit ? { edit } : {}) });
        if (!saved) return;
        if (creating) setFilter(scope);
        resetForm();
    }

    return (
        <section className={styles.panel} aria-label="本人规划" aria-busy={busy || (!items && !error && !unsupported)}>
            <header className={styles.header}>
                <h1>我的规划</h1>
                {items && <span>共 {visible?.length ?? 0} 项</span>}
            </header>
            <div className={filterStyles.filters} role="group" aria-label="规划时间筛选">
                {filterOptions.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        disabled={locked || composerOpen || unsupported}
                        aria-pressed={filter === option.value}
                        onClick={() => setFilter(option.value)}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
            {unsupported ? (
                <p role="status">当前后端版本暂未提供规划功能。</p>
            ) : error ? (
                <div role="alert">
                    {error} <button onClick={() => void load()}>重新读取</button>
                </div>
            ) : !items ? (
                <p role="status">正在读取规划…</p>
            ) : (
                <>
                    <div className={styles.list}>
                        <h2>
                            <span>共 {visible?.length ?? 0} 项</span>
                            <button
                                type="button"
                                className={styles.addButton}
                                disabled={busy || composerOpen || unsupported}
                                onClick={openComposer}
                            >
                                添加规划
                            </button>
                        </h2>
                        <form
                            noValidate
                            className={styles.composer}
                            aria-label={edit ? '编辑规划' : '添加规划'}
                            hidden={!composerOpen}
                            onSubmit={(event) => {
                                event.preventDefault();
                                void submit();
                            }}
                        >
                            <div className={styles.fields}>
                                <label className={`${styles.field} ${styles.contentField}`}>
                                    <span className={styles.fieldLabel}>规划内容</span>
                                    <input
                                        ref={contentInput}
                                        aria-label="规划内容"
                                        placeholder="写下你想完成的目标或安排"
                                        value={content}
                                        disabled={busy}
                                        onChange={(event) => setContent(event.target.value)}
                                    />
                                </label>
                                <div className={`${styles.field} ${styles.scopeField}`}>
                                    <span className={styles.fieldLabel}>规划时间范围</span>
                                    <FilterMenu
                                        wide
                                        label="规划时间范围"
                                        options={scopeOptions}
                                        value={scope}
                                        triggerLabel={scopeLabels[scope]}
                                        disabled={busy || !!edit}
                                        onChange={(value) => setScope(value as Scope)}
                                    />
                                </div>
                                <label className={`${styles.field} ${styles.dateField}`}>
                                    <span className={styles.fieldLabel}>目标完成日期</span>
                                    <input
                                        type="date"
                                        aria-label="目标完成日期"
                                        value={date}
                                        disabled={busy}
                                        onChange={(event) => setDate(event.target.value)}
                                    />
                                </label>
                                <div className={styles.actions}>
                                    <button type="submit" className={styles.primary} disabled={busy}>
                                        {edit ? '保存修改' : '确认添加'}
                                    </button>
                                    <button type="button" disabled={busy} onClick={() => resetForm(true)}>
                                        取消
                                    </button>
                                </div>
                            </div>
                            {fieldError && <p role="alert" className={styles.formNotice}>{fieldError}</p>}
                        </form>
                        <div role="list" aria-label="规划列表">
                            {visible?.length ? (
                                visible.map((item) => (
                                    <article
                                        key={item.id}
                                        className={styles.item}
                                        role="listitem"
                                        data-proto-plan={item.id}
                                    >
                                        <span className={styles.scopeBadge}>{scopeLabels[item.scope]}</span>
                                        <div className={styles.itemBody}>
                                            <strong className={styles.itemContent}>{item.content}</strong>
                                            <span className={styles.itemDate}>
                                                目标完成日期
                                                <time dateTime={item.date}>{item.date}</time>
                                            </span>
                                        </div>
                                        <div className={styles.itemActions}>
                                            <button type="button" disabled={busy} onClick={() => beginEdit(item)}>
                                                编辑
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.deleteButton}
                                                disabled={busy}
                                                onClick={async () => {
                                                    if ((await save({ remove: item })) && edit?.id === item.id)
                                                        resetForm();
                                                }}
                                            >
                                                删除
                                            </button>
                                        </div>
                                    </article>
                                ))
                            ) : (
                                <p className={styles.empty}>
                                    {composerOpen ? '填写上方信息后添加规划。' : '该时间范围暂无规划，点击右上角添加规划。'}
                                </p>
                            )}
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
