/** 本人历史只搜索标题，过期会话保留摘要，不请求消息。 */
'use client';

import { useCallback, useDeferredValue, useState } from 'react';
import { readMyChats, type ChatItem, type ChatPage } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import styles from './history.module.css';

type Props = { accountId?: string; open: (id?: string) => void; expired: () => void; canCreate?: boolean };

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

/** 只显示当前检索的结果；标题筛选不改变本人全量计数。 */
export default function HistoryPanel({ accountId, open, expired, canCreate = true }: Props) {
    const [search, setSearch] = useState('');
    const keyword = useDeferredValue(search.trim());
    const read = useCallback(
        async (options: { baseUrl: string; cache: 'no-store'; signal: AbortSignal }) => {
            const { data, response } = await readMyChats({ ...options, query: { q: keyword || undefined } });
            return { data: data && { ...data, keyword }, response };
        },
        [keyword]
    );
    const { data, retry } = usePersonalRead<ChatPage & { keyword: string }>(accountId, read);

    return (
        <section className={styles.history}>
            <header>
                <h1>历史聊天记录</h1>
                {data && (
                    <span>
                        共 {data.total} 个会话 · {data.continuable} 个可继续（保留 7 天）
                    </span>
                )}
                <button className={styles.primary} disabled={!canCreate} onClick={() => open()}>
                    ＋ 新建对话
                </button>
            </header>
            <label className={styles.search}>
                ⌕
                <input
                    type="search"
                    placeholder="搜索会话…"
                    aria-label="搜索会话"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
                <small>{search.trim() ? '筛选中' : '输入关键词'}</small>
            </label>
            {data === null ? (
                <p role="alert">
                    暂时无法读取历史会话。<button onClick={retry}>重新读取</button>
                </p>
            ) : !data || data.keyword !== search.trim() ? (
                <p role="status">正在读取会话…</p>
            ) : !data.total ? (
                <p role="status">暂无历史会话</p>
            ) : !data.matched ? (
                <p role="status">没有匹配的会话</p>
            ) : (
                grouped(data.items).map(([label, items]) => (
                    <section key={label} aria-label={label}>
                        <h2>{label}</h2>
                        <div className={styles.rows}>
                            {items.map((item) => (
                                <button
                                    key={item.id}
                                    data-expired={item.expired}
                                    onClick={() => (item.expired ? expired() : open(item.id))}
                                >
                                    <span title={item.title}>{item.title}</span>
                                    {item.expired && <strong>已过期</strong>}
                                    <small>{item.messageCount} 条</small>
                                    <time dateTime={item.updatedAt}>
                                        {new Date(item.updatedAt).toLocaleString('zh-CN', {
                                            ...(label === '更早' ? { month: 'numeric', day: 'numeric' } : {}),
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            hour12: false,
                                        })}
                                    </time>
                                </button>
                            ))}
                        </div>
                    </section>
                ))
            )}
        </section>
    );
}
