/** 本人只读页面共用的账号核对、请求取消与手动重读。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type PersonalReader<Result> = (options: {
    baseUrl: string;
    cache: 'no-store';
    signal: AbortSignal;
}) => Promise<{ data?: Result; response?: Response }>;

/**
 * 仅展示与当前会话相符的响应，过期后回到登录页。
 * @param accountId 外层已核对的本人账号，页面按账号设置组件键。
 * @param read 稳定的只读 SDK 函数，不传入账号作为查询条件。
 * @returns data 为 undefined 时加载中，为 null 时应显示错误和手动重读入口。
 */
export function usePersonalRead<Result extends { accountId: string }>(
    accountId: string | undefined,
    read: PersonalReader<Result>
) {
    const router = useRouter();
    const [result, setResult] = useState<Result | null>();
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        if (!accountId) {
            return;
        }
        const controller = new AbortController();
        const { signal } = controller;

        void read({ baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store', signal })
            .then(({ data, response }) => {
                if (signal.aborted) return;
                if (response?.status === 401) return router.replace('/login');
                setResult(data?.accountId === accountId ? data : null);
            })
            .catch(() => {
                if (!signal.aborted) setResult(null);
            });
        return () => controller.abort();
    }, [accountId, read, revision, router]);

    function retry() {
        setResult(undefined);
        setRevision((value) => value + 1);
    }

    return { data: accountId && result && result.accountId !== accountId ? null : result, retry };
}
