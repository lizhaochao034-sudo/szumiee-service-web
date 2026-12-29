/** 设置页按当前账号读取服务端配置，并在身份失效或切换时丢弃旧响应。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type SettingsReader<Result> = (signal?: AbortSignal) => Promise<{ data?: Result; response?: Response }>;

/**
 * 读取当前账号的设置资源；返回值可由保存操作替换为后端回包。
 * @param accountId 外层已核对的本人账号，未取得身份时不发请求。
 * @param read 稳定的设置页读取函数，不传入账号作为查询条件。
 */
/**
 * 读取已核实账号的设置数据并忽略过期响应。
 * 账号缺失时不发请求，返回值不会复用其他账号的数据。
 * @param accountId 当前本人账号；尚未确认时不请求。
 * @param read 不接收账号查询参数的设置读取函数。
 * @returns 当前数据、更新数据的回调和重新读取函数。
 */
export function useSettingsRead<Result extends { accountId: string }>(
    accountId: string | undefined,
    read: SettingsReader<Result>
) {
    const router = useRouter();
    const [result, setResult] = useState<Result | null>();
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        if (!accountId) return;
        const controller = new AbortController();

        void read(controller.signal)
            .then(({ data, response }) => {
                if (controller.signal.aborted) return;
                if (response?.status === 401) return router.replace('/login');
                setResult(data?.accountId === accountId ? data : null);
            })
            .catch(() => {
                if (!controller.signal.aborted) setResult(null);
            });
        return () => controller.abort();
    }, [accountId, read, revision, router]);

    function retry() {
        setResult(undefined);
        setRevision((value) => value + 1);
    }

    const data = !accountId
        ? undefined
        : result === undefined
          ? undefined
          : result?.accountId === accountId
            ? result
            : null;

    return { data, setData: setResult, retry };
}
