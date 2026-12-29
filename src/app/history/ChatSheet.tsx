/** 底部 AI 对话：模型由后端用当前账号保存的配置决定；本次打开的聊天内容只留在组件内存。 */
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { readMyChat, type ChatMessage } from '../../api/generated';
import { readModelApiConfig, type ModelApiConfig } from '../settings/settings-api';
import { buildChatContext, CHAT_MAX_INPUT_CHARS, sendChatCompletion, type ChatCompletionMessage } from './chat-api';
import styles from './history.module.css';

type Props = { accountId: string; id: string; close: () => void; expire: () => void };
type Transcript = { title: string; messages: ChatMessage[]; until: number };
type ReadyConfig = ModelApiConfig & { provider: NonNullable<ModelApiConfig['provider']>; model: string };
type ModelState =
    | { kind: 'loading' }
    | { kind: 'ready'; config: ReadyConfig }
    | { kind: 'not-configured' | 'not-connected' | 'unavailable' | 'incomplete' };

const providerNames: Record<NonNullable<ModelApiConfig['provider']>, string> = {
    openai: 'OpenAI',
    deepseek: 'DeepSeek',
    openai_compatible: '自定义兼容接口',
};
const CHAT_TIMEOUT_MS = 120000;

/** 每次打开独立挂载，迟到响应不能写入另一个会话；关闭或跳页会中止未完成请求。 */
export default function ChatSheet({ accountId, id, close, expire }: Props) {
    const router = useRouter();
    const [transcript, setTranscript] = useState<Transcript>();
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [draft, setDraft] = useState('');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [pending, setPending] = useState<{ text: string }>();
    const [sendError, setSendError] = useState('');
    const [notice, setNotice] = useState('');
    const [modelRevision, setModelRevision] = useState(0);
    const flow = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const activeRequest = useRef<AbortController | null>(null);
    const hasConversationContext = !id || !!transcript;
    const conversation = Boolean(id) || messages.length > 0 || Boolean(pending);
    const modelKey = `${accountId}:${modelRevision}`;
    const [modelResult, setModelResult] = useState<{ key: string; state: ModelState }>();
    const modelState: ModelState = modelResult?.key === modelKey ? modelResult.state : { kind: 'loading' };
    const config = modelState.kind === 'ready' ? modelState.config : undefined;
    const canChat = hasConversationContext && Boolean(config) && !pending;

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

    useEffect(() => () => activeRequest.current?.abort(), []);

    useEffect(() => {
        if (!id) return;
        const controller = new AbortController();
        const started = Date.now();
        const failed = '暂时无法读取此会话。';
        void readMyChat({
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            path: { id },
            signal: controller.signal,
            cache: 'no-store',
        })
            .then(({ data, response }) => {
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
            })
            .catch(() => {
                if (!controller.signal.aborted) setError(failed);
            });
        return () => controller.abort();
    }, [accountId, expire, id, revision, router]);

    useEffect(() => {
        const controller = new AbortController();
        void readModelApiConfig(controller.signal).then(({ data, response }) => {
            if (controller.signal.aborted) return;
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            let state: ModelState;
            if (!response || !response.ok || !data || data.accountId !== accountId) {
                state = response?.status === 404 ? { kind: 'not-connected' } : { kind: 'unavailable' };
            } else if (!data.available) {
                state = { kind: 'unavailable' };
            } else if (!data.configured) {
                state = { kind: 'not-configured' };
            } else if (
                !data.provider ||
                !data.model?.trim() ||
                data.apiKeyConfigured !== true ||
                (data.provider === 'openai_compatible' && !data.baseUrl?.trim())
            ) {
                state = { kind: 'incomplete' };
            } else {
                state = { kind: 'ready', config: { ...data, provider: data.provider, model: data.model.trim() } };
            }
            setModelResult({ key: modelKey, state });
        });
        return () => controller.abort();
    }, [accountId, modelKey, router]);

    useEffect(() => {
        if (!transcript) return;
        const check = () => {
            if (Date.now() > transcript.until) expire();
        };
        const timer = window.setTimeout(expire, Math.max(0, transcript.until - Date.now() + 1));
        document.addEventListener('visibilitychange', check);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', check);
        };
    }, [expire, transcript]);

    useEffect(() => {
        if (flow.current) flow.current.scrollTop = flow.current.scrollHeight;
    }, [pending, messages, sendError, hasConversationContext]);

    useEffect(() => {
        if (canChat) input.current?.focus();
    }, [canChat]);

    function retryModel() {
        setModelRevision((value) => value + 1);
    }

    async function send() {
        if (!canChat || !config) return;
        if (transcript && Date.now() > transcript.until) return expire();
        const prompt = draft.trim();
        if (!prompt || prompt.length > CHAT_MAX_INPUT_CHARS) return;

        const history: ChatCompletionMessage[] = [...(transcript?.messages ?? []), ...messages].map((message) => ({
            role: message.role,
            content: message.text,
        }));
        const context = buildChatContext(history, prompt);
        const controller = new AbortController();
        let timedOut = false;
        const timer = window.setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, CHAT_TIMEOUT_MS);
        activeRequest.current = controller;
        setPending({ text: prompt });
        setDraft('');
        setSendError('');
        setNotice('');

        try {
            const reply = await sendChatCompletion({
                accountId,
                messages: context.messages,
                signal: controller.signal,
            });
            if (controller.signal.aborted) {
                if (timedOut) {
                    setPending(undefined);
                    setDraft(prompt);
                    setSendError('模型响应超时，请稍后重试。');
                }
                return;
            }
            if (!reply.ok) {
                setPending(undefined);
                if (reply.kind === 'unauthorized') {
                    router.replace('/login');
                    return;
                }
                setDraft(prompt);
                if (reply.kind === 'not-configured') {
                    setModelRevision((value) => value + 1);
                } else {
                    setSendError(reply.message);
                }
                return;
            }
            setMessages((current) => [
                ...current,
                { role: 'user', text: prompt },
                { role: 'assistant', text: reply.data.message.content },
            ]);
            setPending(undefined);
            setNotice(context.truncated ? '较早的消息超出上下文限制，本次只向模型发送了最近的消息。' : '');
        } finally {
            window.clearTimeout(timer);
            if (activeRequest.current === controller) activeRequest.current = null;
        }
    }

    function stop() {
        const controller = activeRequest.current;
        if (!controller || !pending) return;
        activeRequest.current = null;
        controller.abort();
        setPending(undefined);
        setDraft((value) => value || pending.text);
        setNotice('已停止生成。');
    }

    const shownMessages: ChatMessage[] = [...(transcript?.messages ?? []), ...messages];
    const placeholder = pending
        ? '模型正在回答…'
        : config
          ? conversation
              ? '继续说…'
              : '跟 Agent 说点什么…'
          : modelState.kind === 'loading'
            ? '正在读取模型配置…'
            : modelState.kind === 'not-configured' || modelState.kind === 'incomplete'
              ? '请先完成模型配置'
              : 'AI 对话暂不可用';

    return (
        <div
            className={styles.overlay}
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <section className={styles.sheet} role="dialog" aria-labelledby="chat-title">
                <header>
                    <h2 id="chat-title">{transcript?.title ?? 'AI 对话'}</h2>
                    <button type="button" className={styles.close} onClick={close}>
                        收起
                    </button>
                </header>
                <p
                    className={styles.modelStatus}
                    data-state={modelState.kind}
                    role={modelState.kind === 'not-connected' || modelState.kind === 'unavailable' ? 'alert' : 'status'}
                >
                    {modelState.kind === 'loading' && '正在读取模型配置…'}
                    {modelState.kind === 'ready' && (
                        <>
                            当前模型：{providerNames[modelState.config.provider]} · {modelState.config.model}
                        </>
                    )}
                    {modelState.kind === 'not-configured' && (
                        <>
                            尚未配置大模型。
                            <Link href="/settings" onClick={close}>
                                前往设置
                            </Link>
                        </>
                    )}
                    {modelState.kind === 'incomplete' && (
                        <>
                            模型配置不完整。
                            <Link href="/settings" onClick={close}>
                                检查设置
                            </Link>
                        </>
                    )}
                    {modelState.kind === 'not-connected' && (
                        <>
                            AI 对话服务尚未接入后端。
                            <button type="button" onClick={retryModel}>
                                重新读取
                            </button>
                        </>
                    )}
                    {modelState.kind === 'unavailable' && (
                        <>
                            模型配置暂不可用。
                            <button type="button" onClick={retryModel}>
                                重新读取
                            </button>
                        </>
                    )}
                </p>
                {!hasConversationContext ? (
                    error ? (
                        <p role="alert">
                            {error}
                            <button
                                onClick={() => {
                                    setError('');
                                    setRevision((value) => value + 1);
                                }}
                            >
                                重新读取
                            </button>
                        </p>
                    ) : (
                        <p role="status">正在核对会话…</p>
                    )
                ) : (
                    <>
                        {conversation ? (
                            <div ref={flow} className={styles.flow} role="log" aria-label="当前会话">
                                {!shownMessages.length && !pending && <p>暂无消息</p>}
                                {shownMessages.map((message, index) => (
                                    <p key={`${message.role}-${index}`} data-role={message.role}>
                                        {message.text}
                                    </p>
                                ))}
                                {pending && <p data-role="user">{pending.text}</p>}
                                {pending && (
                                    <p className={styles.typing} role="status">
                                        正在等待模型回答…
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div className={styles.welcome}>
                                <span className={styles.welcomeMark} aria-hidden="true">
                                    ✦
                                </span>
                                <p>有什么想聊的？</p>
                            </div>
                        )}
                        {sendError && (
                            <div className={styles.chatError} role="alert" data-error={sendError}>
                                <span>{sendError}</span>
                                {draft.trim() && !pending && (
                                    <button type="button" onClick={() => void send()}>
                                        重试
                                    </button>
                                )}
                            </div>
                        )}
                        {notice && (
                            <p className={styles.chatNotice} role="status">
                                {notice}
                            </p>
                        )}
                        <textarea
                            ref={input}
                            rows={conversation ? 1 : 3}
                            aria-label="对话输入"
                            value={draft}
                            maxLength={CHAT_MAX_INPUT_CHARS}
                            disabled={!canChat}
                            placeholder={placeholder}
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                                event.preventDefault();
                                void send();
                            }}
                        />
                        <footer>
                            {pending ? (
                                <button type="button" className={styles.stop} onClick={stop}>
                                    停止生成
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className={styles.primary}
                                    disabled={!canChat || !draft.trim()}
                                    onClick={() => void send()}
                                >
                                    发送
                                </button>
                            )}
                        </footer>
                    </>
                )}
            </section>
        </div>
    );
}
