'use client';

/** 本人消息中心。筛选不改变已读，写入后以本人收件列表和全局计数为准。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { deleteMyMessage, markAllMyMessagesRead, markMyMessageRead, readMyMessage, readMyMessages,
    type InboxCount, type InboxDetail, type InboxItem, type InboxPage } from '../../api/generated';
import styles from './messages.module.css';

type Scope = 'all' | 'today' | 'week' | 'custom';
type Props = { accountId: string; counts?: InboxCount; report: (counts?: InboxCount) => void };
type Range = { startMs?: number; endMs?: number; error?: string };
type Action = { kind: 'open' | 'delete'; item: InboxItem } | { kind: 'all' };
const filters: [Scope, string][] = [['all', '全部'], ['today', '今天'], ['week', '本周'], ['custom', '自定义时间范围']];
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 以本地零时计算半开区间，跨夏令时不能直接加 24 小时。 */
function timeRange(scope: Scope, from: string, until: string): Range {
    if (scope === 'all') return {};
    if (scope === 'custom' && (!from || !until)) return { error: '请选择完整的开始和结束日期。' };
    const start = scope === 'custom' ? new Date(`${from}T00:00:00`) : new Date();
    start.setHours(0, 0, 0, 0);
    if (scope === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    const end = scope === 'custom' ? new Date(`${until}T00:00:00`) : new Date(start);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return { error: '日期无效。' };
    if (start > end) return { error: '开始日期不能晚于结束日期。' };
    end.setDate(end.getDate() + (scope === 'week' ? 7 : 1));
    return { startMs: start.getTime(), endMs: end.getTime() };
}

/** 已读详情只使用 GET，未读详情由显式的已读写入返回。 */
function perform(action: Action, accountId: string, signal: AbortSignal) {
    const request = { ...options, signal };
    const body = { accountId };
    if (action.kind === 'all') return markAllMyMessagesRead({ ...request, body });
    const path = { id: action.item.id };
    if (action.kind === 'delete') return deleteMyMessage({ ...request, path, query: body });
    return action.item.unread ? markMyMessageRead({ ...request, path, body }) : readMyMessage({ ...request, path });
}

/**
 * 列表和详情只属于当前登录账号。切换账号会卸载旧组件并中止所有未完成请求。
 * @param props 页面身份、全局计数与侧栏同步回调。
 */
export default function MessagePanel({ accountId, counts, report }: Props) {
    const router = useRouter();
    const [scope, setScope] = useState<Scope>('all');
    const [from, setFrom] = useState('');
    const [until, setUntil] = useState('');
    const [revision, setRevision] = useState(0);
    const [loaded, setLoaded] = useState<{ key: string; page?: InboxPage }>();
    const [detail, setDetail] = useState<InboxDetail>();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const active = useRef<AbortController | null>(null);
    const { startMs, endMs, error } = timeRange(scope, from, until);
    const key = JSON.stringify([accountId, scope, startMs, endMs, revision]);
    const current = loaded?.key === key ? loaded : undefined;
    const page = current?.page;

    useEffect(() => () => active.current?.abort(), []);
    useEffect(() => {
        if (error) return;
        const controller = new AbortController();
        void readMyMessages({ ...options, signal: controller.signal, query: { startMs, endMs } }).then(response => {
            if (controller.signal.aborted) return;
            if (response.response?.status === 401) return router.replace('/login');
            const data = response.data;
            if (!data || data.accountId !== accountId) throw new Error();
            setLoaded({ key, page: data });
            report({ accountId, count: data.count, total: data.total });
        }).catch(() => {
            if (controller.signal.aborted) return;
            setLoaded({ key });
            setDetail(undefined);
            report(undefined);
        });
        return () => controller.abort();
    }, [accountId, startMs, endMs, error, key, report, router]);

    function changeFilter(value: Scope) {
        setScope(value);
        setDetail(undefined);
        setNotice('');
        setRevision(previous => previous + 1);
    }

    async function act(action: Action) {
        if (active.current || !page) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        setNotice('');
        try {
            const response = await perform(action, accountId, controller.signal);
            if (controller.signal.aborted) return;
            if (response.response?.status === 401) return router.replace('/login');
            const result = response.data;
            if (!result || result.accountId !== accountId) throw new Error();
            if (action.kind === 'open') {
                if (!('item' in result) || result.item.id !== action.item.id || result.item.unread) throw new Error();
                setDetail(result);
            } else if (action.kind === 'delete' && detail?.item.id === action.item.id) {
                setDetail(undefined);
            }
        } catch {
            if (controller.signal.aborted) return;
            setDetail(undefined);
            setNotice('操作结果未确认，请核对最新收件。');
        } finally {
            if (!controller.signal.aborted) {
                active.current = null;
                setBusy(false);
                setRevision(previous => previous + 1);
            }
        }
    }

    return <section aria-label="本人消息" aria-busy={busy} className={styles.panel}>
        <header><h1>消息</h1>{counts && <span>{counts.count} 条未读 · 共 {counts.total} 条</span>}
            <button disabled={busy || !page || !counts?.count} onClick={() => void act({ kind: 'all' })}>
                全部已读
            </button>
        </header>
        <div className={styles.tools} role="group" aria-label="消息时间筛选">
            {filters.map(([value, label]) => <button key={value} disabled={busy} aria-pressed={scope === value}
                onClick={() => changeFilter(value)}>{label}</button>)}
            {scope === 'custom' && <>
                <label>开始日期 <input type="date" value={from} disabled={busy}
                    onChange={event => { setFrom(event.target.value); changeFilter(scope); }} /></label>
                <label>结束日期 <input type="date" value={until} disabled={busy}
                    onChange={event => { setUntil(event.target.value); changeFilter(scope); }} /></label>
            </>}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error ? <p role="status">{error}</p>
            : !current ? <p role="status">正在读取消息…</p>
                : !page ? <p role="alert">暂时无法读取消息。<button onClick={() => changeFilter(scope)}>重新读取</button></p>
                    : <div className={styles.list}>
                        {!page.items.length && <p role="status">此时间范围暂无消息</p>}
                        {page.items.map(item => <article key={item.id} data-unread={item.unread}>
                            <span className={styles.dot} role="img" aria-label={item.unread ? '未读' : '已读'} />
                            <button className={styles.open} disabled={busy} aria-expanded={detail?.item.id === item.id}
                                onClick={() => void act({ kind: 'open', item })}>
                                <strong>{item.title}</strong><span>{item.summary}</span>
                            </button>
                            <time dateTime={new Date(item.sentAtMs).toISOString()}>
                                {new Date(item.sentAtMs).toLocaleString('zh-CN')}
                            </time>
                            <button aria-label={`删除消息：${item.title}`} disabled={busy}
                                onClick={() => void act({ kind: 'delete', item })}>删除</button>
                        </article>)}
                    </div>}
        {page && detail && page.items.some(item => item.id === detail.item.id) &&
            <section className={styles.detail} aria-label="消息详情">
                <header><h2>{detail.item.title}</h2><button onClick={() => setDetail(undefined)}>关闭详情</button></header>
                <time>{new Date(detail.item.sentAtMs).toLocaleString('zh-CN')}</time>
                {detail.content && detail.content !== detail.item.summary && <p>{detail.item.summary}</p>}
                <p>{detail.content || detail.item.summary}</p>
            </section>}
    </section>;
}
