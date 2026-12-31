/** 本人历史只搜索标题，过期会话保留摘要，不请求消息。 */
'use client';

import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { readMyChats, type ChatItem, type ChatPage } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import { deleteSavedChatContext } from './chat-api';
import styles from './history.module.css';

type Props = { accountId?: string; open: (id?: string, newConversation?: boolean) => void; expired: () => void; canCreate?: boolean };

/** 按本机日历的零点划分昨天，避免换月和夏令时导致分组错位。 */
function grouped(items: ChatItem[]) {
    const midnight = new Date();
    const today = midnight.setHours(0, 0, 0, 0);
    const yesterday = midnight.setDate(midnight.getDate() - 1);
    const groups: Record<string, ChatItem[]> = { 今天: [], 昨天: [], 更早: [] };

    for (const item of items) {
        const time = Date.parse(item.updatedAt);
        groups[time >= today ? '今天' : time >= yesterday ? '昨天' : '更早'].push(item);
    }
    return Object.entries(groups).filter(([, rows]) => rows.length);
}

function TrashIcon() {
    return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M4.5 7.5h15M9 7.5V5.25A1.25 1.25 0 0 1 10.25 4h3.5A1.25 1.25 0 0 1 15 5.25V7.5m-8.75 0 .75 12.25A1.25 1.25 0 0 0 8.25 21h7.5A1.25 1.25 0 0 0 17 19.75L17.75 7.5M10 11v6m4-6v6"
            fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>;
}

/** 只显示当前检索的结果；标题筛选不改变本人全量计数。 */
export default function HistoryPanel({ accountId, open, expired, canCreate = true }: Props) {
    const router = useRouter();
    const [search, setSearch] = useState('');
    const [deletingId, setDeletingId] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [confirmItem, setConfirmItem] = useState<ChatItem>();
    const cancelConfirm = useRef<HTMLButtonElement>(null);
    const keyword = useDeferredValue(search.trim());
    const read = useCallback(async (options: { baseUrl: string; cache: 'no-store'; signal: AbortSignal }) => {
        const { data, response } = await readMyChats({ ...options, query: { q: keyword || undefined } });
        return { data: data && { ...data, keyword }, response };
    }, [keyword]);
    const { data, retry } = usePersonalRead<ChatPage & { keyword: string }>(accountId, read);

    useEffect(() => {
        if (!confirmItem) return;
        if (!deletingId) cancelConfirm.current?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !deletingId) setConfirmItem(undefined);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [confirmItem, deletingId]);

    function askRemove(item: ChatItem) {
        if (deletingId) return;
        setDeleteError('');
        setConfirmItem(item);
    }

    async function confirmRemove() {
        if (!confirmItem || deletingId) return;
        const item = confirmItem;
        setDeletingId(item.id);
        setDeleteError('');
        const result = await deleteSavedChatContext(item.id);
        setDeletingId('');
        setConfirmItem(undefined);
        if (!result.ok) {
            if (result.kind === 'unauthorized') router.replace('/login');
            else setDeleteError(result.message);
            return;
        }
        retry();
    }

    return <>
        <section className={styles.history} aria-hidden={Boolean(confirmItem)}>
            <header>
                <h1>历史聊天记录</h1>
                {data && <span>共 {data.total} 个会话 · {data.continuable} 个可继续（长期保留，可手动删除）</span>}
                <button className={styles.primary} disabled={!canCreate} onClick={() => open('', true)}>＋ 新建对话</button>
            </header>
            <label className={styles.search}>⌕
                <input type="search" placeholder="搜索会话…" aria-label="搜索会话" value={search}
                    onChange={event => setSearch(event.target.value)} />
                <small>{search.trim() ? '筛选中' : '输入关键词'}</small>
            </label>
            {deleteError && <p role="alert">{deleteError}<button onClick={() => { setDeleteError(''); retry(); }}>重新读取</button></p>}
            {data === null ? <p role="alert">暂时无法读取历史会话。<button onClick={retry}>重新读取</button></p>
                : !data || data.keyword !== search.trim() ? <p role="status">正在读取会话…</p>
                : !data.total ? <p role="status">暂无历史会话</p>
                : !data.matched ? <p role="status">没有匹配的会话</p>
                : grouped(data.items).map(([label, items]) => <section key={label} aria-label={label}>
                    <h2>{label}</h2>
                    <div className={styles.rows}>{items.map(item => <div key={item.id} className={styles.row}>
                        <button type="button" className={styles.rowOpen} data-expired={item.expired}
                            onClick={() => item.expired ? expired() : open(item.id)}>
                            <span title={item.title}>{item.title}</span>
                            {item.expired && <strong>已过期</strong>}
                            <small>{item.messageCount} 条</small>
                            <time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleString('zh-CN', {
                                ...(label === '更早' ? { month: 'numeric', day: 'numeric' } : {}),
                                hour: '2-digit', minute: '2-digit', hour12: false,
                            })}</time>
                        </button>
                        <button type="button" className={styles.remove} aria-label={`删除会话：${item.title}`} title="删除会话"
                            disabled={Boolean(deletingId)} aria-busy={deletingId === item.id}
                            onClick={() => askRemove(item)}>
                            <TrashIcon />
                        </button>
                    </div>)}</div>
                </section>)}
        </section>
        {confirmItem && <div className={styles.confirmOverlay} onClick={event => {
            if (event.target === event.currentTarget && !deletingId) setConfirmItem(undefined);
        }}>
            <section className={styles.confirmDialog} role="alertdialog" aria-modal="true"
                aria-labelledby="delete-chat-title" aria-describedby="delete-chat-description">
                <span className={styles.confirmMark} aria-hidden="true"><TrashIcon /></span>
                <div className={styles.confirmContent}>
                    <h2 id="delete-chat-title">删除这条会话？</h2>
                    <p id="delete-chat-description">确定删除“{confirmItem.title}”吗？删除后无法恢复。</p>
                </div>
                <footer className={styles.confirmActions}>
                    <button type="button" className={styles.confirmCancel} disabled={Boolean(deletingId)}
                        ref={cancelConfirm} onClick={() => setConfirmItem(undefined)}>取消</button>
                    <button type="button" className={styles.confirmDelete} disabled={Boolean(deletingId)}
                        onClick={() => void confirmRemove()}>{deletingId ? '删除中…' : '确认删除'}</button>
                </footer>
            </section>
        </div>}
    </>;
}