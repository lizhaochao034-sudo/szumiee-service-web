/** 设置页同源请求适配，统一处理网络失败和 HTTP 状态。 */
import type { ModelProvider } from './ModelProviderPicker';

export type SettingsReply<Result> = { data?: Result; response?: Response };

export type NotificationChannel = 'master' | 'forum' | 'learning' | 'agent';
export type NotificationPreferences = Record<NotificationChannel, boolean>;
export type NotificationSettings = NotificationPreferences & {
    accountId: string;
    updatedAt: string | null;
};

export type ModelApiConfig = {
    accountId: string;
    available: boolean;
    configured: boolean;
    provider: ModelProvider | null;
    model: string | null;
    baseUrl: string | null;
    apiKeyConfigured: boolean;
    apiKeyMasked: string | null;
    status: 'configured' | 'not_configured' | 'unavailable';
    updatedAt: string | null;
};

export type ModelApiInput = {
    provider: ModelProvider;
    model: string;
    baseUrl: string | null;
    apiKey?: string;
};

export type ModelApiTestResult = {
    ok: boolean;
    status?: string;
    message?: string;
};

export type AppearanceSettings = {
    accountId: string;
    theme: 'light' | 'dark';
    layout: 'standard' | 'wide';
};

export type SavedAiContext = {
    accountId: string;
    conversationId: string | null;
    messages: { role: 'user' | 'assistant'; content: string }[];
    updatedAt: string | null;
};

export type AssociationProfile = {
    accountId: string;
    configured: boolean;
    name: string | null;
    summary: string | null;
    description: string | null;
    contact: string | null;
    updatedAt: string | null;
};

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const jsonHeaders = { 'Content-Type': 'application/json' };

async function request<Result>(path: string, init?: RequestInit): Promise<SettingsReply<Result>> {
    try {
        const response = await fetch(`${base}${path}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            ...init,
        });
        if (!response.ok) return { response };
        const data = await response.json().catch(() => undefined) as Result | undefined;
        return { data, response };
    } catch {
        return {};
    }
}

/** 将网络中断与 HTTP 失败转成可展示文案，401 由调用方优先跳转登录。 */
export function responseFailure(response: Response | undefined, fallback: string) {
    if (!response) return '无法连接服务，请稍后重试。';
    if (response.status === 429) return '操作过于频繁，请稍后重试。';
    if (response.status === 422) return '提交内容不符合要求，请检查后重试。';
    if (response.status === 503) return '服务暂不可用，请稍后重试。';
    return fallback;
}

export function readNotificationSettings(signal?: AbortSignal) {
    return request<NotificationSettings>('/api/v1/me/notification-preferences', { signal });
}

export function saveNotificationSettings(preferences: NotificationPreferences) {
    return request<NotificationSettings>('/api/v1/me/notification-preferences', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(preferences),
    });
}

export function readModelApiConfig(signal?: AbortSignal) {
    return request<ModelApiConfig>('/api/v1/me/model-api-config', { signal });
}

export function saveModelApiConfig(input: ModelApiInput) {
    return request<ModelApiConfig>('/api/v1/me/model-api-config', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(input),
    });
}

export function testModelApiConfig(input: ModelApiInput) {
    return request<ModelApiTestResult>('/api/v1/me/model-api-config/test', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(input),
    });
}

export function deleteModelApiConfig() {
    return request<{ deleted: boolean }>('/api/v1/me/model-api-config', { method: 'DELETE' });
}

export function readAssociationProfile(signal?: AbortSignal) {
    return request<AssociationProfile>('/api/v1/me/association-profile', { signal });
}

/** 读取当前登录账号保存的主题和内容宽度。 */
export function readAppearanceSettings(signal?: AbortSignal) {
    return request<AppearanceSettings>('/api/v1/me/appearance', { signal });
}

/** 同时保存主题和内容宽度，账号由服务端根据会话确定。 */
export function saveAppearanceSettings(input: Pick<AppearanceSettings, 'theme' | 'layout'>) {
    return request<AppearanceSettings>('/api/v1/me/appearance', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(input),
    });
}

/** 获取当前账号最近一次对话的上下文。 */
export function readAiContext(signal?: AbortSignal) {
    return request<SavedAiContext>('/api/v1/me/chat/context', { signal });
}

/** 在用户确认后清空当前账号的所有 AI 会话。 */
export function deleteAiContext() {
    return request<{ deleted: boolean }>('/api/v1/me/chat/context', { method: 'DELETE' });
}
