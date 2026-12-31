'use client';

import { useState } from 'react';
import AssociationDialog from './AssociationDialog';
import { readAssociationProfile, type AssociationProfile } from './settings-api';
import { useSettingsRead } from './useSettingsRead';
import styles from './settings.module.css';

/** 协会简介、详细介绍与联系方式均由后端返回；未发布与读取失败分别展示。 */
export default function AssociationSettings({ accountId }: { accountId?: string }) {
    const { data, retry } = useSettingsRead<AssociationProfile>(accountId, readAssociationProfile);
    const [open, setOpen] = useState(false);
    const hasProfile =
        data?.configured === true && Boolean(data.name?.trim() || data.summary?.trim() || data.description?.trim());

    return (
        <section aria-label="关于协会">
            <h2>关于协会</h2>
            {hasProfile && (
                <>
                    <p className={styles.associationName}>{data.name?.trim() || '协会资料'}</p>
                    {data.summary?.trim() && <p>{data.summary}</p>}
                </>
            )}
            <button type="button" disabled={!hasProfile} onClick={() => setOpen(true)}>
                查看协会资料
            </button>
            {data === undefined ? (
                <p role="status">正在读取协会资料…</p>
            ) : data === null ? (
                <p role="alert">
                    协会资料暂不可用。{' '}
                    <button type="button" onClick={retry}>
                        重新读取
                    </button>
                </p>
            ) : (
                !hasProfile && <p>协会资料暂未发布。</p>
            )}
            {open && hasProfile && <AssociationDialog profile={data} onClose={() => setOpen(false)} />}
        </section>
    );
}
