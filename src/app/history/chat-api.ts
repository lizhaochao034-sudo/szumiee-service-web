/** AI 对话前端适配：只发送消息，服务端按当前账号保存的模型配置调用供应商。 */
import { readAiContext, type SavedAiContext } from '../settings/settings-api';

export const CHAT_MAX_INPUT_CHARS = 4000;
export const CHAT_MAX_MESSAGES = 40;
export const CHAT_MAX_MESSAGE_CHARS = 16000;
export const CHAT_MAX_CONTEXT_CHARS = 32000;

export type ChatCompletionMessage = { role: 'user' | 'assistant'; content: string };
export type ChatCompletion = {
    accountId: string;
    conversationId: string;
    message: { role: 'assistant'; content: string };
};
export type ChatFailureKind = 'unauthorized' | 'not-configured' | 'invalid' | 'rate-limited'
    | 'timeout' | 'unavailable' | 'not-connected' | 'aborted' | 'failed';
export type SavedChatContext = SavedAiContext;

export type ChatContextResult = { data?: SavedChatContext; response?: Response };

export type DeleteChatContextResult =
    | { ok: true }
    | { ok: false; kind: 'unauthorized' | 'not-found' | 'failed'; message: string };

export type ChatCompletionResult =
    | { ok: true; data: ChatCompletion }
    | { ok: false; kind: ChatFailureKind; message: string };

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const fallbackByStatus: Record<number, [ChatFailureKind, string]> = {
    400: ['invalid', '消息格式不符合要求，请调整后重试。'],
    403: ['failed', '当前账号无法使用 AI 对话。'],
    404: ['not-connected', 'AI 对话服务尚未接入后端。'],
    409: ['not-configured', '尚未配置可用的大模型，请先前往设置页保存模型配置。'],
    413: ['invalid', '消息内容过长，请精简后重试。'],
    422: ['invalid', '消息格式不符合要求，请调整后重试。'],
    429: ['rate-limited', '请求过于频繁，请稍后重试。'],
    502: ['unavailable', '模型服务暂时不可用，请稍后重试。'],
    503: ['unavailable', 'AI 对话服务暂不可用，请稍后重试。'],
    504: ['timeout', '模型响应超时，请稍后重试。'],
};

/**
 * 从当前可见历史中截取最近且连续的上下文，再附加本次用户消息。
 * 聊天页显示完整本地记录，但每次请求有界，避免超过后端限制。
 */
export function buildChatContext(history: ChatCompletionMessage[], input: string): {
    messages: ChatCompletionMessage[];
    truncated: boolean;
} {
    const candidates = [...history, { role: 'user' as const, content: input.trim() }];
    const selected: ChatCompletionMessage[] = [];
    let chars = 0;
    let truncated = false;

    for (let index = candidates.length - 1; index >= 0; index -= 1) {
        const message = candidates[index];
        if (selected.length >= CHAT_MAX_MESSAGES || message.content.length > CHAT_MAX_MESSAGE_CHARS
            || chars + message.content.length > CHAT_MAX_CONTEXT_CHARS) {
            truncated = true;
            break;
        }
        selected.push(message);
        chars += message.content.length;
    }
    selected.reverse();
    while (selected[0]?.role === 'assistant') {
        selected.shift();
        truncated = true;
    }
    return { messages: selected, truncated };
}

/** 恢复最近一次对话；新建会话时跳过此请求。 */
export function readSavedChatContext(signal?: AbortSignal): Promise<ChatContextResult> {
    return readAiContext(signal);
}

/** 只删除指定的本人会话，区分登录失效、记录不存在和服务错误。 */
export async function deleteSavedChatContext(conversationId: string): Promise<DeleteChatContextResult> {
    try {
        const response = await fetch(`${base}/api/v1/me/chat/context/${encodeURIComponent(conversationId)}`, {
            method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
        });
        let body: unknown;
        try { body = await response.json(); } catch { body = undefined; }
        const payload = body && typeof body === 'object' ? body as { detail?: unknown; deleted?: unknown } : undefined;
        const detail = typeof payload?.detail === 'string' && payload.detail.trim()
            ? payload.detail.trim().slice(0, 240) : '';
        if (response.status === 401) {
            return { ok: false, kind: 'unauthorized', message: '登录状态已失效，请重新登录。' };
        }
        if (response.status === 404) {
            return { ok: false, kind: 'not-found', message: '这条会话已经不存在，请重新读取列表。' };
        }
        if (!response.ok) {
            return { ok: false, kind: 'failed', message: detail || '删除会话失败，请稍后重试。' };
        }
        if (payload?.deleted !== true) {
            return { ok: false, kind: 'failed', message: '删除结果无效，请重新读取列表。' };
        }
        return { ok: true };
    } catch {
        return { ok: false, kind: 'failed', message: '无法连接会话服务，请稍后重试。' };
    }
}

/** provider、model、baseUrl、密钥都由后端从当前账号配置读取。 */
export async function sendChatCompletion({ accountId, conversationId, messages, newConversation = false, signal }: {
    accountId: string;
    conversationId?: string | null;
    messages: ChatCompletionMessage[];
    newConversation?: boolean;
    signal: AbortSignal;
}): Promise<ChatCompletionResult> {
    try {
        const response = await fetch(`${base}/api/v1/me/chat/completions`, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ conversationId, messages, ...(newConversation ? { newConversation: true } : {}) }),
            signal,
        });
        let body: unknown;
        try { body = await response.json(); } catch { body = undefined; }
        const payload = body && typeof body === 'object' ? body as { detail?: unknown } : undefined;
        const detail = typeof payload?.detail === 'string' && payload.detail.trim()
            ? payload.detail.trim().slice(0, 240) : '';

        if (!response.ok) {
            if (response.status === 401) return { ok: false, kind: 'unauthorized', message: '登录状态已失效，请重新登录。' };
            const [fallbackKind, fallbackMessage] = fallbackByStatus[response.status] ?? ['failed', 'AI 回复失败，请稍后重试。'];
            const fixedMessage = [404, 409, 504].includes(response.status);
            return { ok: false, kind: fallbackKind, message: fixedMessage || !detail ? fallbackMessage : detail };
        }

        const data = body && typeof body === 'object' ? body as Partial<ChatCompletion> : undefined;
        const content = typeof data?.message?.content === 'string' ? data.message.content.trim() : '';
        if (!data || data.accountId !== accountId || data.message?.role !== 'assistant' || !content) {
            return { ok: false, kind: 'failed', message: '模型返回内容不完整，请稍后重试。' };
        }
        const returnedConversationId = typeof (data as { conversationId?: unknown }).conversationId === 'string'
            ? (data as { conversationId: string }).conversationId : '';
        if (!returnedConversationId) return { ok: false, kind: 'failed', message: '模型返回内容不完整，请稍后重试。' };
        return { ok: true, data: { accountId: data.accountId, conversationId: returnedConversationId, message: { role: 'assistant', content } } };
    } catch (error) {
        if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
            return { ok: false, kind: 'aborted', message: '已停止生成。' };
        }
        return { ok: false, kind: 'unavailable', message: '无法连接 AI 对话服务，请稍后重试。' };
    }
}
