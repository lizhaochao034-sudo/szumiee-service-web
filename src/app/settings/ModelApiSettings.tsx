'use client';

import { useState } from 'react';
import styles from './settings.module.css';

type Provider = 'openai' | 'deepseek' | 'custom';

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
    const [feedback, setFeedback] = useState('');

    const ready = Boolean(provider && model.trim() && apiKey.trim() && (provider !== 'custom' || baseUrl.trim()));

    function updateProvider(value: string) {
        setProvider(value as Provider | '');
        setModel('');
        setBaseUrl('');
        setApiKey('');
        setKeyVisible(false);
        setFeedback('');
    }

    function explainNotConnected(action: 'test' | 'save') {
        setFeedback(action === 'test' ? '测试接口尚未接入，配置未发送。' : '保存接口尚未接入，配置未保存。');
    }

    return <section aria-label="我的大模型 API">
        <h2>我的大模型 API</h2>
        <div className={styles.modelStatus}><strong>未配置</strong></div>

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
        </label>}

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
        </label>

        <div className={styles.modelActions}>
            <button type="button" disabled={!ready} onClick={() => explainNotConnected('test')}>测试连接</button>
            <button type="button" className={styles.modelSave} disabled={!ready}
                onClick={() => explainNotConnected('save')}>保存配置</button>
            <button type="button" disabled>删除配置</button>
        </div>
        {feedback && <p className={styles.modelFeedback} role="status">{feedback}</p>}
    </section>;
}
