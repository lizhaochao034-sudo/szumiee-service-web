/** 提供按登录账号加载的全局外观状态，并支持运行时修改主题和内容宽度。 */
'use client';

import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { watchSessionChange } from '../session-change';
import { readAppearanceSettings, saveAppearanceSettings } from './settings-api';

const legacyKeys = ['proto-theme', 'ds.layout', 'proto-notify-prefs-v1'];
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const initial = { dark: false, wide: false, warning: '' };
type Preferences = typeof initial;
type PreferencesContextValue = Preferences & {
    setDark: (dark: boolean) => void;
    setWide: (wide: boolean) => void;
    clearPreferences: () => string;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function isAppearance(value: unknown, accountId: string) {
    if (!value || typeof value !== 'object') return false;
    const appearance = value as { accountId?: unknown; theme?: unknown; layout?: unknown };
    return appearance.accountId === accountId
        && (appearance.theme === 'light' || appearance.theme === 'dark')
        && (appearance.layout === 'standard' || appearance.layout === 'wide');
}

function applyDocumentPreferences(preferences: Preferences) {
    const root = document.documentElement;
    root.dataset.theme = preferences.dark ? 'dark' : 'light';
    root.dataset.layout = preferences.wide ? 'wide' : 'standard';
    root.style.colorScheme = preferences.dark ? 'dark' : 'light';
}

/** 仅清理旧版本机缓存；账号中的主题和宽度不受影响。 */
function clearPreferences() {
    let failed = false;
    for (const key of legacyKeys) {
        try { localStorage.removeItem(key); } catch { failed = true; }
    }
    return failed ? '部分旧版偏好缓存未能清理。' : '已清理旧版本机偏好缓存，当前主题和宽度仍以账号设置为准。';
}

/**
 * 在根布局中保持登录账号的唯一外观状态，避免页面切换时重复读取或重置为浅色。
 *
 * @param children 需要继承账号外观状态的应用内容。
 * @returns 包含全局外观上下文的应用内容。
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
    const [preferences, setPreferences] = useState<Preferences>(initial);
    const [accountId, setAccountId] = useState<string>();
    const [ready, setReady] = useState(false);
    const generation = useRef(0);
    const saveVersion = useRef(0);

    const load = useCallback(async () => {
        const currentGeneration = ++generation.current;
        setReady(false);
        setAccountId(undefined);
        try {
            const identityResponse = await fetch(base + '/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
            if (!identityResponse.ok) {
                if (currentGeneration !== generation.current) return;
                setPreferences(initial);
                return;
            }
            const identity = await identityResponse.json() as { id?: unknown };
            const nextAccountId = typeof identity.id === 'string' ? identity.id : '';
            const result = await readAppearanceSettings();
            if (currentGeneration !== generation.current) return;
            setAccountId(nextAccountId || undefined);
            if (nextAccountId && isAppearance(result.data, nextAccountId)) {
                const appearance = result.data as { theme: 'light' | 'dark'; layout: 'standard' | 'wide' };
                setPreferences({ dark: appearance.theme === 'dark', wide: appearance.layout === 'wide', warning: '' });
            } else {
                setPreferences({ ...initial, warning: result.response?.status === 401 ? '' : '账号外观设置暂不可用，已使用默认值。' });
            }
        } catch {
            if (currentGeneration !== generation.current) return;
            setPreferences({ ...initial, warning: '账号外观设置暂不可用，已使用默认值。' });
        } finally {
            if (currentGeneration === generation.current) setReady(true);
        }
    }, []);

    useEffect(() => {
        void load();
        return watchSessionChange(() => { void load(); });
    }, [load]);

    useEffect(() => {
        applyDocumentPreferences(preferences);
    }, [preferences]);

    const setPreference = useCallback((next: Preferences) => {
        setPreferences({ ...next, warning: '' });
        if (!accountId) return;
        const session = generation.current;
        const version = ++saveVersion.current;
        void saveAppearanceSettings({ theme: next.dark ? 'dark' : 'light', layout: next.wide ? 'wide' : 'standard' })
            .then(({ data, response }) => {
                // 切换账号或再次选择外观后，不再应用上一次保存的响应。
                if (session !== generation.current || version !== saveVersion.current) return;
                if (!isAppearance(data, accountId)) {
                    setPreferences(value => ({ ...value, warning: response?.status === 401 ? '' : '外观设置保存失败，请稍后重试。' }));
                    return;
                }
                const appearance = data as { theme: 'light' | 'dark'; layout: 'standard' | 'wide' };
                setPreferences({ dark: appearance.theme === 'dark', wide: appearance.layout === 'wide', warning: '' });
            });
    }, [accountId]);

    const value: PreferencesContextValue = {
        ...preferences,
        setDark: dark => setPreference({ ...preferences, dark }),
        setWide: wide => setPreference({ ...preferences, wide }),
        clearPreferences,
    };

    return createElement(PreferencesContext.Provider, { value }, createElement('div', { 'data-appearance-ready': ready }, children));
}

/**
 * 读取根布局提供的账号外观状态。
 *
 * @param _accountId 保留旧调用签名，账号身份现在由根布局统一读取。
 * @returns 当前账号的主题、宽度及运行时修改函数。
 * @throws 未在根布局中挂载 PreferencesProvider 时抛出配置错误。
 */
export function usePreferences(_accountId?: string) {
    const value = useContext(PreferencesContext);
    if (!value) throw new Error('usePreferences 必须在 PreferencesProvider 内使用');
    return value;
}
