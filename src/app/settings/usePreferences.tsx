/** 优先使用新个人服务的账号外观；旧教学后端不支持时回退到本机偏好。 */
'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { watchSessionChange } from '../session-change';
import { readAppearanceSettings, saveAppearanceSettings } from './settings-api';

const localKeys = { theme: 'proto-theme', layout: 'ds.layout' } as const;
const legacyNotificationKey = 'proto-notify-prefs-v1';
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const initial = { dark: false, wide: false, warning: '' };
type Preferences = typeof initial;
type Mode = 'local' | 'account';
type State = Preferences & { mode: Mode };
type PreferencesContextValue = Preferences & {
    setDark: (dark: boolean) => void;
    setWide: (wide: boolean) => void;
    clearPreferences: () => string;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function isAppearance(value: unknown, accountId: string) {
    if (!value || typeof value !== 'object') return false;
    const appearance = value as { accountId?: unknown; theme?: unknown; layout?: unknown };
    return (
        appearance.accountId === accountId &&
        (appearance.theme === 'light' || appearance.theme === 'dark') &&
        (appearance.layout === 'standard' || appearance.layout === 'wide')
    );
}

function readLocal(): Preferences {
    const next = { ...initial };
    try {
        next.dark = localStorage.getItem(localKeys.theme) === 'dark';
        next.wide = localStorage.getItem(localKeys.layout) === 'wide';
    } catch {
        next.warning = '部分本机偏好无法读取，已使用默认值。';
    }
    return next;
}

/** 旧教学后端继续使用本机外观；写入失败时只提示，本次选择仍立即生效。 */
function writeLocal(next: Preferences): Preferences {
    let warning = '';
    try {
        localStorage.setItem(localKeys.theme, next.dark ? 'dark' : 'light');
        localStorage.setItem(localKeys.layout, next.wide ? 'wide' : 'standard');
    } catch {
        warning = '偏好已在本次使用中生效，但未能保存到本机。';
    }
    return { ...next, warning };
}

function applyDocumentPreferences(preferences: Preferences) {
    const root = document.documentElement;
    root.dataset.theme = preferences.dark ? 'dark' : 'light';
    root.dataset.layout = preferences.wide ? 'wide' : 'standard';
    root.style.colorScheme = preferences.dark ? 'dark' : 'light';
}

/**
 * 在根布局中保持当前账号唯一的外观状态。
 *
 * 新个人服务（存在 `/me/appearance`）按账号读写主题和宽度；原教学 API 没有该端点时，
 * 保持原来的本机存储行为，因此 3301 的旧后端预览不受影响。
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
    const [preferences, setPreferences] = useState<State>({ ...initial, mode: 'local' });
    const [accountId, setAccountId] = useState<string>();
    const [ready, setReady] = useState(false);
    const generation = useRef(0);
    const saveVersion = useRef(0);

    const load = useCallback(async () => {
        const currentGeneration = ++generation.current;
        const local = readLocal();
        setReady(false);
        setAccountId(undefined);
        setPreferences({ ...local, mode: 'local' });
        try {
            const identityResponse = await fetch(base + '/api/auth/me', {
                credentials: 'same-origin',
                cache: 'no-store',
            });
            if (currentGeneration !== generation.current) return;
            if (!identityResponse.ok) return;
            const identity = (await identityResponse.json()) as { id?: unknown };
            const nextAccountId = typeof identity.id === 'string' ? identity.id : '';
            const result = await readAppearanceSettings();
            if (currentGeneration !== generation.current) return;
            setAccountId(nextAccountId || undefined);
            if (nextAccountId && isAppearance(result.data, nextAccountId)) {
                const appearance = result.data as { theme: 'light' | 'dark'; layout: 'standard' | 'wide' };
                setPreferences({
                    dark: appearance.theme === 'dark',
                    wide: appearance.layout === 'wide',
                    warning: '',
                    mode: 'account',
                });
            } else if (result.response?.status === 404) {
                // 原教学 API 没有账号外观端点，继续用本机偏好，不把它显示成读取失败。
                setPreferences({ ...local, mode: 'local' });
            } else {
                setPreferences({
                    ...local,
                    warning: result.response?.status === 401 ? '' : '账号外观设置暂不可用，已使用本机偏好。',
                    mode: 'local',
                });
            }
        } catch {
            if (currentGeneration !== generation.current) return;
            setPreferences({ ...local, warning: '账号外观设置暂不可用，已使用本机偏好。', mode: 'local' });
        } finally {
            if (currentGeneration === generation.current) setReady(true);
        }
    }, []);

    useEffect(() => {
        // 延后到首个宏任务，避免在 effect 内同步 setState 触发级联渲染。
        const timer = window.setTimeout(() => {
            void load();
        }, 0);
        const unsubscribe = watchSessionChange(() => {
            void load();
        });
        return () => {
            window.clearTimeout(timer);
            unsubscribe();
        };
    }, [load]);

    useEffect(() => {
        applyDocumentPreferences(preferences);
    }, [preferences]);

    const setPreference = useCallback(
        (next: Preferences) => {
            if (preferences.mode !== 'account' || !accountId) {
                const saved = writeLocal(next);
                setPreferences({ ...saved, mode: 'local' });
                return;
            }
            setPreferences({ ...next, warning: '', mode: 'account' });
            const session = generation.current;
            const version = ++saveVersion.current;
            void saveAppearanceSettings({
                theme: next.dark ? 'dark' : 'light',
                layout: next.wide ? 'wide' : 'standard',
            }).then(({ data, response }) => {
                // 切换账号或再次选择外观后，不再应用上一次保存的响应。
                if (session !== generation.current || version !== saveVersion.current) return;
                if (!isAppearance(data, accountId)) {
                    setPreferences((value) => ({
                        ...value,
                        warning: response?.status === 401 ? '' : '外观设置保存失败，请稍后重试。',
                    }));
                    return;
                }
                const appearance = data as { theme: 'light' | 'dark'; layout: 'standard' | 'wide' };
                setPreferences({
                    dark: appearance.theme === 'dark',
                    wide: appearance.layout === 'wide',
                    warning: '',
                    mode: 'account',
                });
            });
        },
        [accountId, preferences.mode]
    );

    const clearPreferences = useCallback(() => {
        let failed = false;
        for (const key of [...Object.values(localKeys), legacyNotificationKey]) {
            try {
                localStorage.removeItem(key);
            } catch {
                failed = true;
            }
        }
        if (failed) {
            return preferences.mode === 'account'
                ? '部分旧版本机偏好缓存未能清理。'
                : '部分偏好缓存未能清理，请检查浏览器设置。';
        }
        return preferences.mode === 'account'
            ? '已清理旧版本机偏好缓存，当前主题和宽度仍以账号设置为准。'
            : '已清理本机偏好缓存，当前界面偏好保留至重新加载。';
    }, [preferences.mode]);

    const value: PreferencesContextValue = {
        ...preferences,
        setDark: (dark) => setPreference({ ...preferences, dark }),
        setWide: (wide) => setPreference({ ...preferences, wide }),
        clearPreferences,
    };

    return (
        <PreferencesContext.Provider value={value}>
            <div data-appearance-ready={ready}>{children}</div>
        </PreferencesContext.Provider>
    );
}

/**
 * 读取根布局提供的外观状态。
 *
 * @param _accountId 保留旧调用签名，账号身份由根布局统一读取。
 * @returns 当前主题、内容宽度、警告以及运行时修改函数。
 * @throws 未在根布局中挂载 PreferencesProvider 时抛出配置错误。
 */
export function usePreferences(accountId?: string) {
    void accountId;
    const value = useContext(PreferencesContext);
    if (!value) throw new Error('usePreferences 必须在 PreferencesProvider 内使用');
    return value;
}
