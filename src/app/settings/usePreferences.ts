/** 本机偏好只包含外观与通知选择，不保存账号或业务记录。 */
'use client';

import { useSyncExternalStore } from 'react';

const keys = { theme: 'proto-theme', layout: 'ds.layout', notifications: 'proto-notify-prefs-v1' };
const initial = {
    dark: false, wide: false, warning: '',
    notifications: { master: true, forum: true, learning: true, agent: true },
};
type Preferences = typeof initial;
type Channel = keyof Preferences['notifications'];
const listeners = new Set<() => void>();
let current: Preferences | undefined;

function readLocal(): Preferences {
    const prefs = { ...initial, notifications: { ...initial.notifications } };

    try {
        prefs.dark = localStorage.getItem(keys.theme) === 'dark';
        prefs.wide = localStorage.getItem(keys.layout) === 'wide';
        const stored = JSON.parse(localStorage.getItem(keys.notifications) ?? 'null');

        for (const channel of Object.keys(prefs.notifications) as Channel[]) {
            if (typeof stored?.[channel] === 'boolean') prefs.notifications[channel] = stored[channel];
        }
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
    return () => { listeners.delete(listener); };
}

function publish(prefs: Preferences) {
    current = prefs;
    listeners.forEach(listener => listener());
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

/** N17：总关只改变有效状态，不覆盖三个分项的原选择。 */
function toggle(channel: Channel) {
    const { notifications } = snapshot();

    if (channel !== 'master' && !notifications.master) return;
    const next = { ...notifications, [channel]: !notifications[channel] };

    save('notifications', JSON.stringify(next), { notifications: next });
}

/** 仅删除约定三键，保留当前标签页内存，直到完整重载。 */
function clearPreferences() {
    let failed = false;

    for (const key of Object.values(keys)) {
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

    return { ...prefs, setDark, setWide, toggle, clearPreferences };
}
