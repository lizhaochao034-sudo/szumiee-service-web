/** 部长逐人发送站内提醒；响应不明时使用原请求键和正文重试。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { sendManagementReminder, type ManagementAttentionItem } from '../../../api/generated';
import styles from './overview.module.css';

type Props = {
    managerId: string;
    recipient: ManagementAttentionItem;
    close: () => void;
    removed: () => void;
    sent: (studentId: string) => void;
};

/**
 * 在发送前再次展示单名收件人，并固定一次确认使用的正文和请求键。
 * @param props 当前部长、关注学员和发送结果回调；目标失效时由外层重读名单。
 */
export default function ManagementReminderDialog({ managerId, recipient, close, removed, sent }: Props) {
    const router = useRouter();
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<AbortController | null>(null);
    const [content, setContent] = useState('请查看本周学习进度，如有困难请联系培养服务平台管理人员。');
    const [requestKey, setRequestKey] = useState('');
    const [status, setStatus] = useState<'editing' | 'pending' | 'retry' | 'sent' | 'rejected'>('editing');
    const [notice, setNotice] = useState('');
    const finished = status === 'sent' || status === 'rejected';

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => {
            pending.current?.abort();
            element?.close();
        };
    }, []);

    async function send() {
        if (pending.current || finished || !content.trim()) return;
        const controller = new AbortController();
        const key = requestKey || crypto.randomUUID();
        const body = { managerId, requestKey: key, content: content.trim() };
        pending.current = controller;
        setRequestKey(key);
        setNotice('');
        setStatus('pending');

        try {
            const { data, response, error } = await sendManagementReminder({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                signal: controller.signal,
                path: { id: recipient.studentId },
                body,
            });
            if (controller.signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 403) return router.replace('/today');
            if (response?.status === 404) {
                removed();
                return;
            }
            if (response?.status === 409 || response?.status === 422) {
                if (error?.detail === '登录账号已变化，请重新读取') return router.replace('/today');
                setNotice(error?.detail || '未发送，请重新核对。');
                setStatus('rejected');
                return;
            }
            if (
                !data ||
                data.managerId !== managerId ||
                data.studentId !== recipient.studentId ||
                data.requestKey !== key ||
                !data.messageId?.trim() ||
                !Number.isSafeInteger(data.sentAtMs) ||
                data.sentAtMs < 0
            )
                throw new Error();
            setNotice(`已向${recipient.studentName}发送站内提醒。`);
            setStatus('sent');
            sent(recipient.studentId);
        } catch {
            if (controller.signal.aborted) return;
            setNotice('尚未确认发送结果，请用原内容重试。');
            setStatus('retry');
        } finally {
            pending.current = null;
        }
    }

    return (
        <dialog
            ref={dialog}
            className={styles.reminderDialog}
            aria-label="发送站内提醒"
            onCancel={(event) => {
                event.preventDefault();
                if (!pending.current) close();
            }}
        >
            <h2>发送站内提醒</h2>
            <p>
                收件人：<b>{recipient.studentName}</b>
            </p>
            <label>
                提醒内容
                <textarea
                    rows={4}
                    value={content}
                    readOnly={status !== 'editing'}
                    onChange={(event) => setContent(event.target.value)}
                />
            </label>
            <small>同一学员当天只接收一次学习提醒。</small>
            {notice && <p role={status === 'sent' ? 'status' : 'alert'}>{notice}</p>}
            <div className={styles.reminderActions}>
                <button type="button" disabled={status === 'pending'} onClick={close}>
                    {finished ? '关闭' : '取消'}
                </button>
                {!finished && (
                    <button
                        type="button"
                        className={styles.reminderPrimary}
                        disabled={!content.trim() || status === 'pending'}
                        onClick={send}
                    >
                        {status === 'pending' ? '发送中…' : status === 'retry' ? '重试发送' : '确认发送'}
                    </button>
                )}
            </div>
        </dialog>
    );
}
