/** 对话层只读历史，预览消息只留在当前浮层，不调用模型、不保存。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { readMyChat, type ChatMessage } from '../../api/generated';
import styles from './history.module.css';

type Props = { accountId: string; id: string; close: () => void; expire: () => void };
type Transcript = { title: string; messages: ChatMessage[]; until: number };

/** 每次打开独立挂载，迟到响应不能写入另一个会话。 */
export default function ChatSheet({ accountId, id, close, expire }: Props) {
    const router = useRouter();
    const [full, setFull] = useState(false);
    const [transcript, setTranscript] = useState<Transcript>();
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [draft, setDraft] = useState('');
    const [preview, setPreview] = useState<ChatMessage[]>([]);
    const flow = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const ready = !id || !!transcript;
    const conversation = !!id || preview.length > 0;

    useEffect(() => {
        const previous = document.activeElement;
        function escape(event: KeyboardEvent) {
            if (event.key === 'Escape' && !event.isComposing) close();
        }
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('keydown', escape);
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, [close]);

    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        const started = Date.now();
        const failed = '暂时无法读取此会话。';
        void readMyChat({ baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', path: { id },
            signal: controller.signal, cache: 'no-store' }).then(({ data, response }) => {
            if (controller.signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 410) return expire();
            if (!data || data.accountId !== accountId || data.id !== id || !Number.isFinite(data.remainingMs)) {
                return setError(response?.status === 404 ? '会话不存在' : failed);
            }
            // 从发起请求时保守计时，不能借传输耗时延长可见时间。
            const until = started + data.remainingMs;
            if (Date.now() > until) return expire();
            setTranscript({ title: data.title, messages: data.messages, until });
        }).catch(() => { if (!controller.signal.aborted) setError(failed); });
        return () => controller.abort();
    }, [accountId, expire, id, revision, router]);

    useEffect(() => {
        if (!transcript) return;
        const check = () => { if (Date.now() > transcript.until) expire(); };
        const timer = window.setTimeout(expire, Math.max(0, transcript.until - Date.now() + 1));
        document.addEventListener('visibilitychange', check);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', check);
        };
    }, [expire, transcript]);

    useEffect(() => {
        if (flow.current) flow.current.scrollTop = flow.current.scrollHeight;
        if (ready) input.current?.focus();
    }, [ready, preview]);

    function send() {
        if (transcript && Date.now() > transcript.until) return expire();
        setPreview(messages => [...messages, { role: 'user', text: draft.trim() || '这一章的重点是什么？' },
            { role: 'assistant', text: '（示例）这里会显示 Agent 的回答。' }]);
        setDraft('');
    }

    return <div className={styles.overlay} onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <section className={styles.sheet} data-full={full} role="dialog" aria-labelledby="chat-title">
            <header>
                <button aria-label={full ? '还原高度' : '铺满全屏'} onClick={() => setFull(!full)}>
                    {full ? '⌄' : '⌃'}</button>
                <h2 id="chat-title">{transcript?.title ?? (conversation ? '与 Agent 对话' : '选择 Agent')}</h2>
                <button onClick={close}>⌄ 收起</button>
            </header>
            {!ready ? error ? <p role="alert">{error}<button onClick={() => {
                setError('');
                setRevision(value => value + 1);
            }}>重新读取</button></p> : <p role="status">正在核对会话…</p> : <>
                {conversation ? <div ref={flow} className={styles.flow} role="log" aria-label="当前会话">
                    {!transcript?.messages.length && !preview.length && <p>暂无消息</p>}
                    {[...transcript?.messages ?? [], ...preview].map((message, index) =>
                        <p key={index} data-role={message.role}>{message.text}</p>)}
                </div> : <div className={styles.slots}>
                    <span>预留位置</span><span>预留位置</span><span>预留位置</span><span>＋</span>
                </div>}
                <p>本机预览 · 仅输入示例，收起即清除，不发送给模型，不保存。</p>
                <textarea ref={input} rows={conversation ? 1 : 3} aria-label="对话输入" value={draft}
                    placeholder={conversation ? '继续说…' : '跟 Agent 说点什么…'}
                    onChange={event => setDraft(event.target.value)} onKeyDown={event => {
                        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        send();
                    }} />
                <footer><span><kbd>/</kbd> 唤出技能（预留）</span>
                    <button className={styles.primary} onClick={send}>发送 →</button></footer>
            </>}
        </section>
    </div>;
}
