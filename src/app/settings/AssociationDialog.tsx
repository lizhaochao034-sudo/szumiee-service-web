'use client';

import { useEffect, useRef } from 'react';
import type { AssociationProfile } from './settings-api';
import styles from './settings.module.css';

/**
 * 在设置页内展示后端返回的协会资料纯文本，不执行其中的 HTML。
 * @param profile 当前账号读取到的协会资料。
 * @param onClose 原生对话框关闭后的回调，用于卸载组件。
 */
/**
 * 在设置页中以纯文本展示协会资料。
 * @param props 后端返回的协会资料与关闭对话框的回调。
 */
export default function AssociationDialog({ profile, onClose }: { profile: AssociationProfile; onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const name = profile.name?.trim();
    const summary = profile.summary?.trim();
    const description = profile.description?.trim();
    const contact = profile.contact?.trim();

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => {
            if (element?.open) element.close();
        };
    }, []);

    return (
        <dialog
            ref={dialog}
            className={styles.profileDialog}
            aria-labelledby="association-profile-title"
            onClose={onClose}
            onClick={(event) => {
                if (event.target === event.currentTarget) dialog.current?.close();
            }}
        >
            <header className={styles.profileDialogHeader}>
                <h2 id="association-profile-title">{name || '协会资料'}</h2>
                <button
                    type="button"
                    className={styles.profileDialogClose}
                    aria-label="关闭协会资料"
                    onClick={() => dialog.current?.close()}
                >
                    <span aria-hidden="true">×</span>
                </button>
            </header>
            <div className={styles.profileDialogBody}>
                <div className={styles.associationDetails}>
                    {summary && <p>{summary}</p>}
                    {description && <p>{description}</p>}
                    {!summary && !description && <p>暂无详细介绍</p>}
                    {contact && (
                        <dl className={styles.associationContact}>
                            <div>
                                <dt>联系方式</dt>
                                <dd>{contact}</dd>
                            </div>
                        </dl>
                    )}
                </div>
            </div>
        </dialog>
    );
}
