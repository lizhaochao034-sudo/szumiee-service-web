'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
    readNotificationSettings,
    responseFailure,
    saveNotificationSettings,
    type NotificationChannel,
    type NotificationPreferences,
    type NotificationSettings as NotificationPreferenceSummary,
} from './settings-api';
import { useSettingsRead } from './useSettingsRead';
import styles from './settings.module.css';

const channels: ReadonlyArray<readonly [NotificationChannel, string]> = [
    ['master', '总推送开关'],
    ['forum', '论坛消息'],
    ['learning', '学习消息'],
    ['agent', 'Agent消息'],
];

/** 通知开关每次切换都保存到当前账号；总开关关闭时保留分类选择。 */
export default function NotificationSettings({ accountId }: { accountId?: string }) {
    const router = useRouter();
    const { data, setData, retry } = useSettingsRead<NotificationPreferenceSummary>(
        accountId,
        readNotificationSettings
    );
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);

    async function change(channel: NotificationChannel) {
        if (!data || saving) return;
        const next: NotificationPreferences = {
            master: data.master,
            forum: data.forum,
            learning: data.learning,
            agent: data.agent,
        };
        next[channel] = !next[channel];
        setSaving(true);
        setFeedback(null);
        try {
            const { data: saved, response } = await saveNotificationSettings(next);
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            if (saved?.accountId === accountId) {
                setData(saved);
                setFeedback({ text: '通知偏好已保存。', failed: false });
            } else {
                setFeedback({ text: responseFailure(response, '通知偏好保存失败，请重试。'), failed: true });
            }
        } finally {
            setSaving(false);
        }
    }

    return (
        <section aria-label="通知" aria-busy={data === undefined || saving}>
            <h2>通知</h2>
            {channels.map(([key, label]) => {
                const isPendingData = !data;
                const lockedByMaster = Boolean(data && key !== 'master' && !data.master);
                const isDisabled = isPendingData || saving || lockedByMaster;
                const isEnabled = data ? !lockedByMaster && data[key] : false;

                return (
                    <div key={key} className={styles.row} data-muted={lockedByMaster}>
                        <span>{label}</span>
                        <button
                            type="button"
                            role="switch"
                            aria-label={label}
                            aria-checked={isEnabled}
                            disabled={isDisabled}
                            data-pending={isPendingData}
                            onClick={() => void change(key)}
                        >
                            {isPendingData
                                ? '待连接'
                                : lockedByMaster
                                  ? '总推送已关闭'
                                  : data[key]
                                    ? '已开启'
                                    : '已关闭'}
                        </button>
                    </div>
                );
            })}
            {data === undefined ? (
                <p role="status">正在读取通知偏好…</p>
            ) : data === null ? (
                <p role="alert">
                    通知偏好暂不可用。{' '}
                    <button type="button" onClick={retry}>
                        重新读取
                    </button>
                </p>
            ) : (
                feedback && (
                    <p className={styles.settingsFeedback} role={feedback.failed ? 'alert' : 'status'}>
                        {feedback.text}
                    </p>
                )
            )}
        </section>
    );
}
