/** 设置页后端接口的类型化适配；后端 OpenAPI 发布前先按协作文档保持请求与响应一致。 */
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
        const data = (await response.json().catch(() => undefined)) as Result | undefined;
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

/**
 * 读取当前账号的通知偏好，不从浏览器缓存补造后端状态。
 *
 * @param signal 可选的请求取消信号。
 * @returns 通知偏好读取结果或服务端响应状态。
 */
export function readNotificationSettings(signal?: AbortSignal) {
    return request<NotificationSettings>('/api/v1/me/notification-preferences', { signal });
}

/**
 * 一次性保存当前账号完整通知偏好。
 *
 * @param preferences 用户确认的整组通知开关值。
 * @returns 服务端保存结果或响应状态。
 */
export function saveNotificationSettings(preferences: NotificationPreferences) {
    return request<NotificationSettings>('/api/v1/me/notification-preferences', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(preferences),
    });
}

/**
 * 读取当前账号模型 API 配置摘要，不返回密钥明文。
 *
 * @param signal 可选的请求取消信号。
 * @returns 脱敏模型配置或服务端响应状态。
 */
export function readModelApiConfig(signal?: AbortSignal) {
    return request<ModelApiConfig>('/api/v1/me/model-api-config', { signal });
}

/**
 * 保存当前账号模型服务商、模型和密钥。
 *
 * @param input 当前确认的模型配置及可选新密钥。
 * @returns 脱敏配置结果或服务端响应状态。
 */
export function saveModelApiConfig(input: ModelApiInput) {
    return request<ModelApiConfig>('/api/v1/me/model-api-config', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(input),
    });
}

/**
 * 用本次输入的模型配置测试服务商连接。
 *
 * @param input 本次测试使用的配置和密钥。
 * @returns 连通结果及服务端响应状态。
 */
export function testModelApiConfig(input: ModelApiInput) {
    return request<ModelApiTestResult>('/api/v1/me/model-api-config/test', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(input),
    });
}

/**
 * 删除当前登录账号的模型 API 配置。
 *
 * @returns 删除回执或服务端响应状态。
 */
export function deleteModelApiConfig() {
    return request<{ deleted: boolean }>('/api/v1/me/model-api-config', { method: 'DELETE' });
}

/**
 * 读取当前登录账号所属协会的管理资料。
 *
 * @param signal 可选的请求取消信号。
 * @returns 协会资料或服务端响应状态。
 */
export function readAssociationProfile(signal?: AbortSignal) {
    return request<AssociationProfile>('/api/v1/me/association-profile', { signal });
}
