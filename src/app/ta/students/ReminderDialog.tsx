/** 助教站内提醒；只在确认后提交，不把发送请求等同于送达。 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { sendTutorReminder, type RosterMember } from '../../../api/generated';
import styles from './students.module.css';

type Props = {
    recipient: RosterMember;
    tutorId: string;
    courseId: string;
    close: () => void;
    removed: () => void;
    denied: (status?: number) => boolean;
};

/**
 * 在关注行与学员抽屉中共用收件人核对和发送结果。
 * @param props 当前学员、页面账号及课程范围；授权失效时由外层重新加载名单。
 */
export default function ReminderDialog({ recipient, tutorId, courseId, close, removed, denied }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<AbortController | null>(null);
    const [content, setContent] = useState('请查看本周学习进度，有困难请联系助教。');
    const [key, setKey] = useState('');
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
        const { signal } = controller;
        const requestKey = key || crypto.randomUUID();
        const body = { tutorId, courseId: courseId || null, requestKey, content: content.trim() };

        pending.current = controller;
        setKey(requestKey);
        setNotice('');
        setStatus('pending');
        try {
            const { data, response, error } = await sendTutorReminder({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                signal,
                path: { id: recipient.id },
                body,
            });
            if (signal.aborted || denied(response?.status)) return;
            if (response?.status === 404) return removed();
            if (response?.status === 409 || response?.status === 422) {
                if (error?.detail === '登录账号已变化，请重新读取') {
                    denied(403);
                    return;
                }
                setNotice(error?.detail || '未发送，请重新核对。');
                setStatus('rejected');
                return;
            }
            if (
                !data ||
                data.tutorId !== tutorId ||
                data.studentId !== recipient.id ||
                data.courseId !== body.courseId ||
                data.requestKey !== requestKey ||
                !data.messageId?.trim() ||
                !Number.isSafeInteger(data.sentAtMs) ||
                data.sentAtMs < 0
            )
                throw new Error();
            setNotice(`已向${recipient.name}发送站内提醒。`);
            setStatus('sent');
        } catch {
            if (signal.aborted) return;
            setNotice('尚未确认发送结果，请用原内容重试。');
            setStatus('retry');
        } finally {
            pending.current = null;
        }
    }

    return (
        <dialog
            ref={dialog}
            className={styles.reminder}
            aria-label="发送站内提醒"
            onCancel={(event) => {
                event.preventDefault();
                if (!pending.current) close();
            }}
        >
            <h2>发送站内提醒</h2>
            <p>
                收件人：<b>{recipient.name}</b>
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
            <div className={styles.actions}>
                <button disabled={status === 'pending'} onClick={close}>
                    {finished ? '关闭' : '取消'}
                </button>
                {!finished && (
                    <button className={styles.send} disabled={!content.trim() || status === 'pending'} onClick={send}>
                        {status === 'pending' ? '发送中…' : status === 'retry' ? '重试发送' : '确认发送'}
                    </button>
                )}
            </div>
        </dialog>
    );
}
