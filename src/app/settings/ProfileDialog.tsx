'use client';

import { useEffect, useRef, useState } from 'react';
import { readProgress, type Progress } from '../../api/generated';
import ProfilePanel from '../profile/ProfilePanel';
import styles from './settings.module.css';

/**
 * 在设置页原地展示只读个人资料，关闭后仍停留在原滚动位置的设置页。
 * @param accountId 当前已核对的本人账号。
 * @param onClose 原生对话框关闭后的回调，用于卸载组件并中止读取。
 */
/**
 * 在设置页原位置展示当前账号资料并支持关闭。
 * 组件卸载时停止待处理的读取请求。
 * @param props 已核实的本人账号与对话框关闭回调。
 */
export default function ProfileDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [progress, setProgress] = useState<Progress>();
    const [progressPending, setProgressPending] = useState(true);

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => {
            if (element?.open) element.close();
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        void readProgress({
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            cache: 'no-store',
            signal: controller.signal,
        })
            .then(({ data }) => {
                if (controller.signal.aborted) return;
                setProgress(data?.draftScope === accountId ? data : undefined);
                setProgressPending(false);
            })
            .catch(() => {
                if (!controller.signal.aborted) setProgressPending(false);
            });
        return () => controller.abort();
    }, [accountId]);

    return (
        <dialog
            ref={dialog}
            className={styles.profileDialog}
            aria-labelledby="settings-profile-title"
            onClose={onClose}
            onClick={(event) => {
                if (event.target === event.currentTarget) dialog.current?.close();
            }}
        >
            <header className={styles.profileDialogHeader}>
                <h2 id="settings-profile-title">个人资料</h2>
                <button
                    type="button"
                    className={styles.profileDialogClose}
                    aria-label="关闭个人资料"
                    onClick={() => dialog.current?.close()}
                >
                    <span aria-hidden="true">×</span>
                </button>
            </header>
            <div className={styles.profileDialogBody}>
                <ProfilePanel accountId={accountId} progress={progress} progressPending={progressPending} />
            </div>
        </dialog>
    );
}
