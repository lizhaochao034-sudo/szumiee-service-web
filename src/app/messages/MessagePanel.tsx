'use client';

/** 本人消息中心。筛选不改变已读，写入后以本人收件列表和全局计数为准。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
    deleteMyMessage,
    markAllMyMessagesRead,
    markMyMessageRead,
    readMyMessages,
    type InboxCount,
    type InboxItem,
    type InboxPage,
} from '../../api/generated';
import TimeScopeFilter from '../TimeScopeFilter';
import { timeRange, type TimeScope } from '../time-scope';
import styles from './messages.module.css';

type Scope = TimeScope;
type Props = { accountId?: string; counts?: InboxCount; report: (counts?: InboxCount) => void };
type Action = { kind: 'open' | 'delete'; item: InboxItem } | { kind: 'all' };
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 旧通知把点号、竖线当分隔符且保存了改名前名称；展示时统一留白并采用当前命名，不改接口原文。 */
function formatMessageText(text: string) {
    return text
        .replace(/\s*[·•｜|]\s*/g, '  ')
        .replace(/委屈恶气呃|联调助教/g, (legacyName) => (legacyName === '委屈恶气呃' ? 'C语言第一批' : '胡雅婷'));
}

/** 点击未读消息只写已读回执；列表本身已展示标题、正文和时间。 */
function perform(action: Action, accountId: string, signal: AbortSignal) {
    const request = { ...options, signal };
    const body = { accountId };
    if (action.kind === 'all') return markAllMyMessagesRead({ ...request, body });
    const path = { id: action.item.id };
    if (action.kind === 'delete') return deleteMyMessage({ ...request, path, query: body });
    return markMyMessageRead({ ...request, path, body });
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
    const [loaded, setLoaded] = useState<{ key: string; page?: InboxPage; unsupported?: boolean }>();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const active = useRef<AbortController | null>(null);
    const { startMs, endMs, error } = timeRange(scope, from, until);
    const key = JSON.stringify([accountId, scope, startMs, endMs, revision]);
    const current = loaded?.key === key ? loaded : undefined;
    const page = current?.page;

    useEffect(() => () => active.current?.abort(), []);
    useEffect(() => {
        if (error || !accountId) return;
        const controller = new AbortController();
        void readMyMessages({ ...options, signal: controller.signal, query: { startMs, endMs } })
            .then((response) => {
                if (controller.signal.aborted) return;
                if (response.response?.status === 401) return router.replace('/login');
                if (response.response?.status === 404) {
                    setLoaded({ key, unsupported: true });
                    report(undefined);
                    return;
                }
                const data = response.data;
                if (!data || data.accountId !== accountId) throw new Error();
                setLoaded({ key, page: data });
                report({ accountId, count: data.count, total: data.total });
            })
            .catch(() => {
                if (controller.signal.aborted) return;
                setLoaded({ key });
                report(undefined);
            });
        return () => controller.abort();
    }, [accountId, startMs, endMs, error, key, report, router]);

    function changeFilter(value: Scope) {
        setScope(value);
        setNotice('');
        setRevision((previous) => previous + 1);
    }

    async function act(action: Action) {
        if (!accountId || active.current || !page || (action.kind === 'open' && !action.item.unread)) return;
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
            }
        } catch {
            if (controller.signal.aborted) return;
            setNotice('操作结果未确认，请核对最新收件。');
        } finally {
            if (!controller.signal.aborted) {
                active.current = null;
                setBusy(false);
                setRevision((previous) => previous + 1);
            }
        }
    }

    return (
        <section aria-label="本人消息" aria-busy={busy} className={styles.panel}>
            <header>
                <h1>消息</h1>
                {counts && (
                    <span>
                        {counts.count} 条未读  共 {counts.total} 条
                    </span>
                )}
                <button disabled={busy || !page || !counts?.count} onClick={() => void act({ kind: 'all' })}>
                    全部已读
                </button>
            </header>
            <TimeScopeFilter
                scope={scope}
                from={from}
                until={until}
                disabled={busy || !!current?.unsupported}
                onScopeChange={changeFilter}
                onFromChange={(value) => {
                    setFrom(value);
                    setRevision((previous) => previous + 1);
                }}
                onUntilChange={(value) => {
                    setUntil(value);
                    setRevision((previous) => previous + 1);
                }}
            />
            {notice && <p role="status">{notice}</p>}
            {current?.unsupported ? (
                <p role="status">当前后端版本暂未提供消息功能。</p>
            ) : error ? (
                <p role="status">{error}</p>
            ) : !current ? (
                <p role="status">正在读取消息…</p>
            ) : !page ? (
                <p role="alert">
                    暂时无法读取消息。<button onClick={() => changeFilter(scope)}>重新读取</button>
                </p>
            ) : (
                <div className={styles.list}>
                    {!page.items.length && <p role="status">此时间范围暂无消息</p>}
                    {page.items.map((item) => {
                        const content = (
                            <>
                                <strong>{formatMessageText(item.title)}</strong>
                                <span>{formatMessageText(item.summary)}</span>
                            </>
                        );
                        return (
                            <article key={item.id} data-unread={item.unread}>
                                <span className={styles.dot} role="img" aria-label={item.unread ? '未读' : '已读'} />
                                {item.unread ? (
                                    <button
                                        className={styles.open}
                                        disabled={busy}
                                        onClick={() => void act({ kind: 'open', item })}
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className={styles.open}>{content}</div>
                                )}
                                <time dateTime={new Date(item.sentAtMs).toISOString()}>
                                    {new Date(item.sentAtMs).toLocaleString('zh-CN')}
                                </time>
                                <button
                                    aria-label={`删除消息：${formatMessageText(item.title)}`}
                                    disabled={busy}
                                    onClick={() => void act({ kind: 'delete', item })}
                                >
                                    删除
                                </button>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
