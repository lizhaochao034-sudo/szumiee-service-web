'use client';

import { useState } from 'react';
import styles from './settings.module.css';

type Provider = 'openai' | 'deepseek' | 'custom';
type Feedback = { tone: 'info' | 'success' | 'error'; text: string };

const providers: { id: Provider; name: string }[] = [
    { id: 'openai', name: 'OpenAI' },
    { id: 'deepseek', name: 'DeepSeek' },
    { id: 'custom', name: '自定义兼容接口（OpenAI-compatible）' },
];

/** 渲染本人模型 API 设置的前端原型；不落盘、不把密钥发送到任何服务。 */
export default function ModelApiSettings() {
    const [provider, setProvider] = useState<Provider | ''>('');
    const [model, setModel] = useState('');
    const [baseUrl, setBaseUrl] = useState('');
    const [apiKey, setApiKey] = useState('');
    const [keyVisible, setKeyVisible] = useState(false);
    const [feedback, setFeedback] = useState<Feedback | null>(null);

    const ready = Boolean(provider && model.trim() && apiKey.trim() && (provider !== 'custom' || baseUrl.trim()));

    function updateProvider(value: string) {
        setProvider(value as Provider | '');
        setModel('');
        setBaseUrl('');
        setApiKey('');
        setKeyVisible(false);
        setFeedback(null);
    }

    function explainNotConnected(action: 'test' | 'save') {
        if (!ready) {
            setFeedback({ tone: 'error', text: '请先填写服务商、模型名称、API Key；自定义接口还需填写接口地址。' });
            return;
        }

        setFeedback({
            tone: 'info',
            text: action === 'test'
                ? '测试接口尚未接入。本次没有发送 API Key，也没有连接模型服务。'
                : '安全保存接口尚未接入。本次没有发送或保存 API Key；离开此页后输入内容会清除。',
        });
    }

    return <section aria-label="我的大模型 API">
        <h2>我的大模型 API</h2>
        <p className={styles.modelApiIntro}>配置后可用于本人账号的大模型功能。当前为前端原型，安全接口尚未接入，填写内容仅保留在本页内存中。</p>
        <div className={styles.modelStatus}>
            <span>当前状态</span>
            <strong data-state="empty">未配置</strong>
        </div>

        <label className={styles.modelField}>
            <span>服务商</span>
            <select value={provider} onChange={event => updateProvider(event.target.value)}>
                <option value="">请选择服务商</option>
                {providers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
        </label>

        <label className={styles.modelField}>
            <span>模型名称</span>
            <input value={model} onChange={event => setModel(event.target.value)} autoComplete="off"
                placeholder={provider === 'deepseek' ? '例如 deepseek-chat' : provider === 'openai' ? '例如 gpt-4.1-mini' : '请输入模型名称'} />
        </label>

        {provider === 'custom' && <label className={styles.modelField}>
            <span>接口地址</span>
            <input value={baseUrl} onChange={event => setBaseUrl(event.target.value)} type="url" inputMode="url"
                autoComplete="url" placeholder="https://api.example.com/v1" />
            <small>仅支持 OpenAI-compatible 接口；地址将由后端校验，避免请求内网或本机服务。</small>
        </label>}
        {provider && provider !== 'custom' && <p className={styles.modelApiPreset}>接口地址使用所选服务商的官方默认地址。</p>}

        <label className={styles.modelField}>
            <span>API Key</span>
            <span className={styles.modelSecret}>
                <input value={apiKey} onChange={event => setApiKey(event.target.value)} type={keyVisible ? 'text' : 'password'}
                    aria-label="API Key" autoComplete="new-password" spellCheck={false} placeholder="请输入 API Key" />
                <button type="button" className={styles.modelToggle} aria-label={keyVisible ? '隐藏 API Key' : '显示 API Key'}
                    aria-pressed={keyVisible} onClick={() => setKeyVisible(value => !value)}>
                    {keyVisible ? '隐藏' : '显示'}
                </button>
            </span>
            <small>已保存的密钥不会回传；更新密钥时需重新输入。请勿在公共设备上显示。</small>
        </label>

        <div className={styles.modelActions}>
            <button type="button" disabled={!ready} onClick={() => explainNotConnected('test')}>测试连接</button>
            <button type="button" className={styles.modelSave} disabled={!ready}
                onClick={() => explainNotConnected('save')}>保存配置</button>
            <button type="button" disabled>删除配置</button>
        </div>
        {feedback && <p className={styles.modelFeedback} data-tone={feedback.tone} role="status">{feedback.text}</p>}
        <p className={styles.modelSecurity}>安全约定：API Key 不写入浏览器存储、不回显、不进入日志；后端接入后应由服务端加密保存并按当前账号隔离。</p>
    </section>;
}
