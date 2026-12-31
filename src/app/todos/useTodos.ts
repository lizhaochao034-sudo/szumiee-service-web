'use client';

/** 首页和待办页共用的本人请求、并发控制和写后回读。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
    completeMyTodo,
    createMyTodo,
    deleteMyTodo,
    readMyTodos,
    restoreMyTodo,
    updateMyTodo,
    type DeletedTodo,
    type MyTodos,
    type TaskReference,
    type TodoItem,
} from '../../api/generated';

export type Scope = 'week' | 'today' | 'all' | 'date' | 'custom';
type Creation = { action: 'create'; date: string; content?: string; task?: TaskReference; requestKey: string };
type Change =
    | Creation
    | { action: 'edit'; item: TodoItem; date: string; content?: string }
    | { action: 'complete' | 'delete'; item: TodoItem }
    | { action: 'restore'; item: DeletedTodo };
type Snapshot = { key: string; result?: MyTodos; failed?: boolean; unsupported?: boolean };
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 关联项的章节版本只来自当前快照，不接收用户输入的任务目标。 */
function submit(accountId: string, change: Change, signal: AbortSignal) {
    const request = { ...options, signal };
    if (change.action === 'create') {
        const { date, content, task, requestKey } = change;
        return createMyTodo({ ...request, body: { accountId, date, content, task, requestKey } });
    }
    const path = { id: change.item.id };
    const expectedVersion = change.item.version;
    const body = { accountId, expectedVersion };
    switch (change.action) {
        case 'delete':
            return deleteMyTodo({ ...request, path, query: { expectedVersion } });
        case 'restore':
            return restoreMyTodo({ ...request, path, body });
        case 'edit':
            return updateMyTodo({
                ...request,
                path,
                body: {
                    ...body,
                    date: change.date,
                    content: change.content,
                },
            });
        case 'complete':
            return completeMyTodo({
                ...request,
                path,
                body: {
                    ...body,
                    completed: !change.item.done,
                    chapterVersion: change.item.task?.chapterVersion,
                },
            });
    }
}

/**
 * 加载本人安排，发生冲突或断线后只重新查询，绝不自动重发变更。
 * @param accountId 外层核对过的身份，账号变化时由外层卸载旧组件。
 * @param scope 当前筛选范围。
 * @param date 指定日或自定义日期范围的筛选值。
 * @param refreshProgress 首页关联勾选后重新读取本人学习进度；仅首页传入并取前四项。
 */
export function useTodos(
    accountId: string | undefined,
    scope: Scope,
    date: string,
    rangeEnd: string,
    refreshProgress?: () => void
) {
    const router = useRouter();
    const [loaded, setLoaded] = useState<Snapshot>();
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const writing = useRef<AbortController | null>(null);
    const home = !!refreshProgress;
    const key = JSON.stringify([accountId, scope, date, rangeEnd, revision, home]);
    const current = loaded?.key === key ? loaded : undefined;

    useEffect(() => () => writing.current?.abort(), []);
    useEffect(() => {
        if (!accountId || (scope === 'date' && !date) || (scope === 'custom' && (!date || !rangeEnd))) return;
        const controller = new AbortController();
        void readMyTodos({
            ...options,
            signal: controller.signal,
            query: {
                // 旧后端只支持单日 date；自定义区间从本人全部待办本地截取，不发送伪造参数。
                scope: scope === 'custom' ? 'all' : scope,
                ...(scope === 'date' ? { date } : {}),
                ...(home ? { pageSize: 4 } : {}),
            },
        })
            .then((response) => {
                if (controller.signal.aborted) return;
                if (response.response?.status === 401) return router.replace('/login');
                if (response.response?.status === 404) {
                    setLoaded({ key, unsupported: true });
                    return;
                }
                if (!response.data || response.data.accountId !== accountId) throw new Error();
                if (scope === 'custom') {
                    const items = response.data.items.filter((item) => item.date >= date && item.date <= rangeEnd);
                    const completed = items.filter((item) => item.done).length;
                    const total = items.length;
                    setLoaded({
                        key,
                        result: {
                            ...response.data,
                            items,
                            total,
                            completed,
                            percent: total ? Math.round((completed * 100) / total) : null,
                        },
                    });
                    return;
                }
                setLoaded({ key, result: response.data });
            })
            .catch(() => {
                if (!controller.signal.aborted) setLoaded({ key, failed: true });
            });
        return () => controller.abort();
    }, [accountId, date, home, key, rangeEnd, router, scope]);

    function reload() {
        setRevision((value) => value + 1);
    }

    /** 按确认顺序写入；仅计入有成功回执的行，遇到首个失败即停。 */
    async function save(change: Change | Creation[]) {
        if (!accountId || !current?.result || writing.current) return 0;
        const controller = new AbortController();
        writing.current = controller;
        setBusy(true);
        setNotice('');
        let accepted = 0;
        try {
            for (const item of Array.isArray(change) ? change : [change]) {
                const response = await submit(accountId, item, controller.signal);
                if (controller.signal.aborted) return accepted;
                const status = response.response?.status;
                if (status === 401) {
                    router.replace('/login');
                    return accepted;
                }
                if (status === 404 || status === 409 || status === 422 || status === 403) {
                    setNotice(response.error?.detail ?? '当前操作未生效，请核对最新安排。');
                    return accepted;
                }
                if (!response.data || status !== 200) throw new Error();
                accepted++;
            }
            if (Array.isArray(change)) {
                setNotice('已加入个人安排，同日相同任务不重复添加，学习状态未改变。');
            } else if (change.action === 'restore') {
                setNotice('已恢复待办，学习状态未改变。');
            } else if (change.action === 'create' || change.action === 'edit') {
                setNotice(`已保存 ${change.date} 的安排，学习状态未改变。`);
            }
            return accepted;
        } catch {
            if (!controller.signal.aborted) setNotice('操作结果尚未确认，请核对最新安排，避免重复操作。');
            return accepted;
        } finally {
            if (!controller.signal.aborted) {
                writing.current = null;
                setBusy(false);
                reload();
                if (!Array.isArray(change) && change.action === 'complete' && change.item.task) refreshProgress?.();
            }
        }
    }

    return {
        result: current?.result,
        failed: current?.failed,
        unsupported: current?.unsupported,
        busy,
        notice,
        save,
        reload,
    };
}
