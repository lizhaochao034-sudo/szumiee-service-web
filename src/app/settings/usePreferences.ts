/** 本机偏好只包含主题与内容宽度；通知偏好由账号的服务端接口保存。 */
'use client';

import { useSyncExternalStore } from 'react';

const keys = { theme: 'proto-theme', layout: 'ds.layout' };
const legacyNotificationKey = 'proto-notify-prefs-v1';
const initial = { dark: false, wide: false, warning: '' };
type Preferences = typeof initial;
const listeners = new Set<() => void>();
let current: Preferences | undefined;

function readLocal(): Preferences {
    const prefs = { ...initial };

    try {
        prefs.dark = localStorage.getItem(keys.theme) === 'dark';
        prefs.wide = localStorage.getItem(keys.layout) === 'wide';
    } catch {
        prefs.warning = '部分本机偏好无法读取，已使用默认值。';
    }

    return prefs;
}

function snapshot() {
    current ??= readLocal();
    return current;
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function publish(prefs: Preferences) {
    current = prefs;
    listeners.forEach((listener) => listener());
}

function save(key: keyof typeof keys, value: string, change: Partial<Preferences>) {
    let warning = '';

    try {
        localStorage.setItem(keys[key], value);
    } catch {
        warning = '偏好已在本次使用中生效，但未能保存到本机。';
    }

    publish({ ...snapshot(), ...change, warning });
}

function setDark(dark: boolean) {
    save('theme', dark ? 'dark' : 'light', { dark });
}

function setWide(wide: boolean) {
    save('layout', wide ? 'wide' : 'standard', { wide });
}

/** 仅删除本机外观缓存和旧版通知缓存，保留当前标签页内存，直到完整重载。 */
function clearPreferences() {
    let failed = false;

    for (const key of [...Object.values(keys), legacyNotificationKey]) {
        try {
            localStorage.removeItem(key);
        } catch {
            failed = true;
        }
    }

    publish({ ...snapshot(), warning: '' });
    return failed ? '部分偏好缓存未能清理，请检查浏览器设置。' : '已清理偏好缓存，当前界面偏好保留至重新加载。';
}

/** 为顶栏和设置页提供同一份本机偏好，浏览器禁用存储时仍保留本次选项。 */
export function usePreferences() {
    const prefs = useSyncExternalStore(subscribe, snapshot, () => initial);

    return { ...prefs, setDark, setWide, clearPreferences };
}
