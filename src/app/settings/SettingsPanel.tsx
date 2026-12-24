/** 设置中的个人资料只读服务端回包，外观和通知选择仅在本机保存。 */
'use client';

import { useState } from 'react';
import { version } from '../../../package.json';
import { readMyProfile, type MyProfile } from '../../api/generated';
import { usePersonalRead } from '../usePersonalRead';
import { usePreferences } from './usePreferences';
import ModelApiSettings from './ModelApiSettings';
import ProfileDialog from './ProfileDialog';
import styles from './settings.module.css';

const channels = [
    ['master', '总推送开关'], ['forum', '论坛消息'], ['learning', '学习消息'], ['agent', 'Agent消息'],
] as const;

/** 个人设置不承担资料修改、密码管理或实际推送；确认退出后交回公共注销流程。 */
export default function SettingsPanel({ accountId, logout }: { accountId: string; logout: () => Promise<void> }) {
    const { data: profile, retry } = usePersonalRead<MyProfile>(accountId, readMyProfile);
    const { dark, wide, setDark, setWide, notifications, toggle, clearPreferences } = usePreferences();
    const [feedback, setFeedback] = useState('');
    const [profileOpen, setProfileOpen] = useState(false);

    function confirmClear() {
        if (window.confirm('仅删除本机的主题、内容宽度、通知偏好缓存？不会删除学习、规划、待办、工程师等级认定或聊天记录。')) {
            setFeedback(clearPreferences());
        }
    }

    return <>
        <div className={styles.settings}>
        <section aria-label="外观">
            <h2>外观</h2>
            <div className={styles.row} role="group" aria-label="主题">
                <span>主题</span>
                <button aria-pressed={!dark} onClick={() => setDark(false)}>浅色</button>
                <button aria-pressed={dark} onClick={() => setDark(true)}>深色</button>
            </div>
            <div className={styles.row} role="group" aria-label="内容宽度">
                <span>内容宽度</span>
                <button aria-pressed={!wide} onClick={() => setWide(false)}>标准</button>
                <button aria-pressed={wide} onClick={() => setWide(true)}>宽屏</button>
            </div>
        </section>
        <section aria-label="通知">
            <h2>通知</h2>
            {channels.map(([key, label]) => {
                const disabled = key !== 'master' && !notifications.master;
                const enabled = !disabled && notifications[key];

                return <div key={key} className={styles.row} data-muted={disabled}>
                    <span>{label}</span>
                    <button role="switch" aria-label={label} aria-checked={enabled} disabled={disabled}
                        onClick={() => toggle(key)}>{disabled ? '总推送已关闭' : enabled ? '已开启' : '已关闭'}</button>
                </div>;
            })}
            <p>关闭总推送会保留各分类的选择。当前仅保存本机偏好，尚未接入推送服务。</p>
        </section>
        <section aria-label="个人资料">
            <h2>个人资料</h2>
            {profile === undefined ? <p role="status">正在读取个人资料…</p> : profile
                ? <p>{profile.name?.trim() || '待补充'} · {profile.identity?.trim() || '待补充'}</p>
                : <p role="alert">个人资料暂不可用。 <button onClick={retry}>重新读取</button></p>}
            <button type="button" className={styles.profileOpen} onClick={() => setProfileOpen(true)}>查看个人资料</button>
        </section>
        <section aria-label="关于协会">
            <h2>关于协会</h2>
            <button disabled>查看协会资料</button>
            <p>协会资料入口尚未发布，待管理员配置。</p>
        </section>
        <ModelApiSettings />
        <details>
            <summary>隐私与数据</summary>
            <p>个人规划、待办仅本人可见。清理本机偏好不会删除学习、规划、待办、工程师等级认定或聊天记录。</p>
        </details>
        <details>
            <summary>帮助与反馈</summary>
            <p>如需反馈问题、修改或找回密码，请通过微信等既有渠道联系管理员。</p>
        </details>
        <details>
            <summary>关于应用</summary>
            <p>培养服务平台 · Web 应用 v{version}</p>
            <button onClick={confirmClear}>清理本机偏好缓存</button>
            <p>仅清理本机的主题、内容宽度和通知偏好。</p>
            {feedback && <p role="status">{feedback}</p>}
        </details>
        <button className={styles.exit} onClick={() => {
            if (window.confirm('确认退出当前账号？')) void logout();
        }}>退出登录</button>
        </div>
        {profileOpen && <ProfileDialog accountId={accountId} onClose={() => setProfileOpen(false)} />}
    </>;
}
