/** 外观优先按账号保存到新后端（旧后端回退本机）；通知、资料、协会、模型配置和 AI 上下文走后端接口。 */
'use client';

import { useState } from 'react';
import { version } from '../../../package.json';
import { readMyProfile, type MyProfile } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import { deleteAiContext } from './settings-api';
import { usePreferences } from './usePreferences';
import AssociationSettings from './AssociationSettings';
import ModelApiSettings from './ModelApiSettings';
import NotificationSettings from './NotificationSettings';
import ProfileDialog from './ProfileDialog';
import styles from './settings.module.css';

/** 个人设置不承担资料修改、密码管理或实际推送；退出由统一侧栏入口处理。 */
export default function SettingsPanel({ accountId }: { accountId?: string }) {
    const { data: profile, retry } = usePersonalRead<MyProfile>(accountId, readMyProfile);
    const { dark, wide, setDark, setWide, clearPreferences } = usePreferences();
    const [feedback, setFeedback] = useState('');
    const [contextFeedback, setContextFeedback] = useState('');
    const [profileOpen, setProfileOpen] = useState(false);

    function confirmClear() {
        if (window.confirm('仅清理本机偏好缓存？不会删除账号中的主题、宽度、AI 上下文或其他数据。')) {
            setFeedback(clearPreferences());
        }
    }

    async function clearAiContext() {
        if (!window.confirm('确定清除当前账号保存的全部 AI 对话上下文吗？此操作不可撤销。')) return;
        setContextFeedback('正在清除…');
        const result = await deleteAiContext();
        setContextFeedback(
            result.data?.deleted || result.response?.ok ? 'AI 对话上下文已清除。' : '清除失败，请稍后重试。'
        );
    }

    return (
        <>
            <div className={styles.settings}>
                <section aria-label="外观">
                    <h2>外观</h2>
                    <div className={styles.row} role="group" aria-label="主题">
                        <span>主题</span>
                        <button aria-pressed={!dark} onClick={() => setDark(false)}>
                            浅色
                        </button>
                        <button aria-pressed={dark} onClick={() => setDark(true)}>
                            深色
                        </button>
                    </div>
                    <div className={styles.row} role="group" aria-label="内容宽度">
                        <span>内容宽度</span>
                        <button aria-pressed={!wide} onClick={() => setWide(false)}>
                            标准
                        </button>
                        <button aria-pressed={wide} onClick={() => setWide(true)}>
                            宽屏
                        </button>
                    </div>
                </section>
                <NotificationSettings accountId={accountId} />
                <section aria-label="个人资料">
                    <h2>个人资料</h2>
                    {profile === undefined ? (
                        <p role="status">正在读取个人资料…</p>
                    ) : profile ? (
                        <p>
                            {profile.name?.trim() || '待补充'} · {profile.identity?.trim() || '待补充'}
                        </p>
                    ) : (
                        <p role="alert">
                            个人资料暂不可用。 <button onClick={retry}>重新读取</button>
                        </p>
                    )}
                    <button
                        type="button"
                        className={styles.profileOpen}
                        disabled={!profile}
                        onClick={() => setProfileOpen(true)}
                    >
                        查看个人资料
                    </button>
                </section>
                <AssociationSettings accountId={accountId} />
                <ModelApiSettings accountId={accountId} />
                <details>
                    <summary>隐私与数据</summary>
                    <p>AI 对话上下文按账号保存在服务端，退出登录不会自动删除。</p>
                    <button type="button" onClick={() => void clearAiContext()}>
                        清除 AI 对话上下文
                    </button>
                    {contextFeedback && <p role="status">{contextFeedback}</p>}
                </details>
                <details>
                    <summary>帮助与反馈</summary>
                </details>
                <details>
                    <summary>关于应用</summary>
                    <p>培养服务平台 · Web 应用 v{version}</p>
                    <button onClick={confirmClear}>清理本机偏好缓存</button>
                    {feedback && <p role="status">{feedback}</p>}
                </details>
            </div>
            {profileOpen && accountId && <ProfileDialog accountId={accountId} onClose={() => setProfileOpen(false)} />}
        </>
    );
}
