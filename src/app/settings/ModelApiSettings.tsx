'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import ModelProviderPicker, { type ModelProvider } from './ModelProviderPicker';
import {
    deleteModelApiConfig,
    readModelApiConfig,
    responseFailure,
    saveModelApiConfig,
    testModelApiConfig,
    type ModelApiConfig,
    type ModelApiInput,
} from './settings-api';
import { useSettingsRead } from './useSettingsRead';
import styles from './settings.module.css';

type Draft = {
    provider: ModelProvider | '';
    model: string;
    baseUrl: string;
    apiKey: string;
    keyVisible: boolean;
};
type Busy = '' | 'test' | 'save' | 'delete';
type Feedback = { text: string; failed: boolean };
const emptyDraft: Draft = { provider: '', model: '', baseUrl: '', apiKey: '', keyVisible: false };

function draftOf(config: ModelApiConfig): Draft {
    return {
        provider: config.configured && config.provider ? config.provider : '',
        model: config.configured ? (config.model ?? '') : '',
        baseUrl: config.configured && config.provider === 'openai_compatible' ? (config.baseUrl ?? '') : '',
        apiKey: '',
        keyVisible: false,
    };
}

function emptyConfig(accountId: string): ModelApiConfig {
    return {
        accountId,
        available: true,
        configured: false,
        provider: null,
        model: null,
        baseUrl: null,
        apiKeyConfigured: false,
        apiKeyMasked: null,
        status: 'not_configured',
        updatedAt: null,
    };
}

/** 渲染本人模型 API 配置；摘要来自后端，密钥只在显式测试或保存时从输入框发送。 */
export default function ModelApiSettings({ accountId }: { accountId?: string }) {
    const router = useRouter();
    const { data, setData, retry } = useSettingsRead<ModelApiConfig>(accountId, readModelApiConfig);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState<Busy>('');
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const config = data && data.available && data.status !== 'unavailable' ? data : null;
    const form = config ? (draft ?? draftOf(config)) : emptyDraft;
    const editable = Boolean(config) && !busy;
    const provider = form.provider;
    const sameDestination = Boolean(
        config &&
        provider === config.provider &&
        (provider !== 'openai_compatible' || form.baseUrl.trim() === (config.baseUrl ?? '').trim())
    );
    const canReuseKey = Boolean(config?.configured && config.apiKeyConfigured && sameDestination);
    const isConfigReady = Boolean(
        config &&
        provider &&
        form.model.trim() &&
        (provider !== 'openai_compatible' || form.baseUrl.trim()) &&
        (form.apiKey.trim() || canReuseKey)
    );
    const keyPlaceholder = canReuseKey
        ? config?.apiKeyMasked?.trim()
            ? `已保存 ${config.apiKeyMasked.trim()}`
            : '已保存，输入新 Key 可替换'
        : '请输入 API Key';

    function edit(patch: Partial<Draft>) {
        if (!config || busy) return;
        setDraft({ ...(draft ?? draftOf(config)), ...patch });
        setFeedback(null);
    }

    function updateProvider(value: ModelProvider) {
        if (!config || busy) return;
        setDraft({
            ...(draft ?? draftOf(config)),
            provider: value,
            model: '',
            baseUrl: '',
            apiKey: '',
            keyVisible: false,
        });
        setFeedback(null);
    }

    function inputFor(value: Draft, selected: ModelProvider): ModelApiInput {
        const apiKey = value.apiKey.trim();
        return {
            provider: selected,
            model: value.model.trim(),
            baseUrl: selected === 'openai_compatible' ? value.baseUrl.trim() : null,
            ...(apiKey ? { apiKey } : {}),
        };
    }

    async function testConnection() {
        if (!config || busy || !form || !form.provider || !isConfigReady) return;
        setBusy('test');
        setFeedback(null);
        try {
            const { data: result, response } = await testModelApiConfig(inputFor(form, form.provider));
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            if (result && typeof result.ok === 'boolean') {
                const message = typeof result.message === 'string' ? result.message.trim().slice(0, 200) : '';
                setFeedback({
                    text: message || (result.ok ? '连接测试成功。' : '连接测试未通过，请检查配置后重试。'),
                    failed: !result.ok,
                });
            } else {
                setFeedback({ text: responseFailure(response, '连接测试暂不可用，请稍后重试。'), failed: true });
            }
        } finally {
            setBusy('');
        }
    }

    async function saveConfig() {
        if (!config || busy || !form || !form.provider || !isConfigReady) return;
        setBusy('save');
        setFeedback(null);
        try {
            const { data: saved, response } = await saveModelApiConfig(inputFor(form, form.provider));
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            if (saved && saved.accountId === accountId && saved.available && saved.configured) {
                setData(saved);
                setDraft(null);
                setFeedback({ text: '配置已保存。', failed: false });
            } else {
                setFeedback({ text: responseFailure(response, '配置保存失败，请重试。'), failed: true });
            }
        } finally {
            setBusy('');
        }
    }

    async function removeConfig() {
        if (!config?.configured || busy) return;
        if (!window.confirm('删除已保存的大模型 API 配置及 API Key？')) return;
        setBusy('delete');
        setFeedback(null);
        try {
            const { data: result, response } = await deleteModelApiConfig();
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            if (result?.deleted === true) {
                setData(emptyConfig(config.accountId));
                setDraft(null);
                setFeedback({ text: '配置已删除。', failed: false });
            } else {
                setFeedback({ text: responseFailure(response, '配置删除失败，请重试。'), failed: true });
            }
        } finally {
            setBusy('');
        }
    }

    return (
        <section aria-label="我的大模型 API" aria-busy={data === undefined || Boolean(busy)}>
            <h2>我的大模型 API</h2>
            <div className={styles.modelStatus}>
                <strong>{config ? (config.configured ? '已配置' : '未配置') : '待连接'}</strong>
            </div>

            <div className={styles.modelField}>
                <span id="model-provider-label">服务商</span>
                <ModelProviderPicker value={form.provider} onChange={updateProvider} disabled={!editable} />
            </div>

            <label className={styles.modelField}>
                <span>模型名称</span>
                <input
                    value={form.model}
                    disabled={!editable}
                    autoComplete="off"
                    onChange={(event) => edit({ model: event.target.value })}
                    placeholder={
                        form.provider === 'deepseek'
                            ? '例如 deepseek-chat'
                            : form.provider === 'openai'
                              ? '例如 gpt-4.1-mini'
                              : '请输入模型名称'
                    }
                />
            </label>

            {form.provider === 'openai_compatible' && (
                <label className={styles.modelField}>
                    <span>接口地址</span>
                    <input
                        value={form.baseUrl}
                        disabled={!editable}
                        onChange={(event) => edit({ baseUrl: event.target.value })}
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        placeholder="https://api.example.com/v1"
                    />
                </label>
            )}

            <label className={styles.modelField}>
                <span>API Key</span>
                <span className={styles.modelSecret}>
                    <input
                        value={form.apiKey}
                        disabled={!editable}
                        onChange={(event) => edit({ apiKey: event.target.value })}
                        type={form.keyVisible ? 'text' : 'password'}
                        aria-label="API Key"
                        autoComplete="new-password"
                        spellCheck={false}
                        placeholder={keyPlaceholder}
                    />
                    <button
                        type="button"
                        className={styles.modelToggle}
                        disabled={!editable}
                        aria-label={form.keyVisible ? '隐藏 API Key' : '显示 API Key'}
                        aria-pressed={form.keyVisible}
                        onClick={() => {
                            if (editable) setDraft({ ...form, keyVisible: !form.keyVisible });
                        }}
                    >
                        {form.keyVisible ? '隐藏' : '显示'}
                    </button>
                </span>
            </label>

            <div className={styles.modelActions}>
                <button type="button" disabled={!isConfigReady || Boolean(busy)} onClick={() => void testConnection()}>
                    {busy === 'test' ? '测试中…' : '测试连接'}
                </button>
                <button
                    type="button"
                    className={styles.modelSave}
                    disabled={!isConfigReady || Boolean(busy)}
                    onClick={() => void saveConfig()}
                >
                    {busy === 'save' ? '保存中…' : '保存配置'}
                </button>
                <button
                    type="button"
                    disabled={!config?.configured || Boolean(busy)}
                    onClick={() => void removeConfig()}
                >
                    {busy === 'delete' ? '删除中…' : '删除配置'}
                </button>
            </div>
            {data === undefined ? (
                <p role="status">正在读取模型 API 配置…</p>
            ) : !config ? (
                <p role="alert">
                    模型 API 配置暂不可用。{' '}
                    <button type="button" onClick={retry}>
                        重新读取
                    </button>
                </p>
            ) : (
                feedback && (
                    <p className={styles.modelFeedback} role={feedback.failed ? 'alert' : 'status'}>
                        {feedback.text}
                    </p>
                )
            )}
        </section>
    );
}
