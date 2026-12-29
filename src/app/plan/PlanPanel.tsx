'use client';

/** 以本人选择的层级展示目标，不按目标日期自动挪动条目。 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMyPlan, deleteMyPlan, readMyPlans, updateMyPlan, type PlanItem } from '../../api/generated';
import styles from './plan.module.css';

type Scope = PlanItem['scope'];
type Change = { remove: PlanItem } | { scope: Scope; content: string; date: string; edit?: PlanItem };
const cards = [
    ['year', '本年'],
    ['month', '本月'],
    ['week', '本周'],
    ['day', '今天'],
] as const;
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

function localDay() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${String(now.getDate()).padStart(2, '0')}`;
}

/** 每层使用独立表单；未取得规划时仍保留计数位、日期和操作骨架但不可提交。 */
function PlanCard({
    title,
    scope,
    items,
    busy,
    save,
}: {
    title: string;
    scope: Scope;
    items?: PlanItem[];
    busy: boolean;
    save: (change: Change) => Promise<boolean>;
}) {
    const [edit, setEdit] = useState<PlanItem>();
    const [content, setContent] = useState('');
    const [date, setDate] = useState(localDay);
    const [error, setError] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const rows = items ?? [];
    const locked = busy || !items;

    function fill(item?: PlanItem) {
        setEdit(item);
        setContent(item?.content ?? '');
        setDate(item?.date ?? localDay());
        setError('');
        if (item) input.current?.focus();
    }

    async function submit() {
        if (!content.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            setError('请填写规划内容和有效日期');
            return;
        }
        setError('');
        if (await save({ scope, edit, date, content: content.trim() })) fill();
    }

    return (
        <section className={styles.card} aria-label={title}>
            <h2>
                {title}
                <span>{items ? `${items.length} 项` : '—'}</span>
            </h2>
            {rows.map((item) => (
                <div className={styles.row} key={item.id}>
                    <div>
                        {item.content}
                        <small>
                            目标日期：<time dateTime={item.date}>{item.date}</time>
                        </small>
                    </div>
                    <button disabled={locked} onClick={() => fill(item)}>
                        编辑
                    </button>
                    <button
                        disabled={locked}
                        onClick={async () => {
                            if ((await save({ remove: item })) && edit?.id === item.id) fill();
                        }}
                    >
                        删除
                    </button>
                </div>
            ))}
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <input
                    ref={input}
                    aria-label={`${title}规划内容`}
                    placeholder={`${title}目标或安排`}
                    value={content}
                    disabled={locked}
                    onChange={(event) => setContent(event.target.value)}
                />
                <input
                    type="date"
                    aria-label={`${title}目标日期`}
                    value={date}
                    disabled={locked}
                    onChange={(event) => setDate(event.target.value)}
                />
                <button disabled={locked}>{edit ? '保存修改' : '添加规划'}</button>
                {edit && (
                    <button type="button" disabled={locked} onClick={() => fill()}>
                        取消
                    </button>
                )}
                {error && <p role="alert">{error}</p>}
            </form>
        </section>
    );
}

/**
 * 办理本人规划，写入结果不明时先回读，不自动重放。
 * @param props 外层已确认的身份，换号时由外层卸载旧面板。
 */
export default function PlanPanel({ accountId }: { accountId?: string }) {
    const router = useRouter();
    const pending = useRef<AbortController | null>(null);
    const [items, setItems] = useState<PlanItem[]>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [unsupported, setUnsupported] = useState(false);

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

    return (
        <>
            {unsupported ? (
                <p role="status">当前后端版本暂未提供规划功能。</p>
            ) : error ? (
                <div role="alert">
                    {error} <button onClick={() => void load()}>重新读取</button>
                </div>
            ) : (
                !items && <p role="status">正在读取规划…</p>
            )}
            {cards.map(([scope, title]) => (
                <PlanCard
                    key={scope}
                    scope={scope}
                    title={title}
                    items={items?.filter((item) => item.scope === scope)}
                    busy={busy}
                    save={save}
                />
            ))}
        </>
    );
}
