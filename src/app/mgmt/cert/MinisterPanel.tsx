'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { confirmCertification, readMinisterQueue, type MinisterItem } from '../../../api/generated';
import styles from './minister.module.css';

const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;
const time = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Shanghai' });

function changedCourses(item: MinisterItem) {
    return item.courses.filter(course => course.submittedCompleted && course.completed === false);
}

/**
 * 比对提交时与当前的课程完成情况，逐份初审后重新读取队列。
 * @param props 登录会话中的部长标识，换号后旧队列不能继续使用。
 */
export default function MinisterPanel({ managerId }: { managerId: string }) {
    const router = useRouter();
    const [items, setItems] = useState<MinisterItem[]>();
    const [selected, setSelected] = useState<string[]>([]);
    const [notice, setNotice] = useState('');
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    const active = useRef<AbortController | null>(null);
    const students = new Set(items?.map(item => item.studentId)).size;

    function refresh(message = '') {
        setItems(undefined);
        setSelected([]);
        setNotice(message);
        setFailed(false);
        setRevision(value => value + 1);
    }

    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        async function load() {
            const { response, data } = await readMinisterQueue({ ...options, signal });
            if (signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 403 || (data && data.managerId !== managerId)) return router.replace('/today');
            if (!data) throw new Error();
            setItems(data.items);
        }
        load().catch(() => { if (!signal.aborted) setFailed(true); });
        return () => {
            controller.abort();
            active.current?.abort();
        };
    }, [managerId, revision, router]);

    async function confirm(ids: string[]) {
        if (!ids.length || active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        let completed = 0;
        try {
            for (const id of ids) {
                const item = items?.find(entry => entry.id === id);
                if (!item || item.holdReason) throw new Error();
                const changedCourseIds = changedCourses(item).map(course => course.id);
                const result = await confirmCertification({ ...options, path: { id },
                    body: { managerId, changedCourseIds }, signal: controller.signal });
                if (controller.signal.aborted) return;
                if (result.response?.status === 401 || result.response?.status === 403) {
                    setItems(undefined);
                    router.replace(result.response.status === 401 ? '/login' : '/today');
                    return;
                }
                if (result.data?.id !== id || result.data.status !== 'pendingAdmin') throw new Error();
                completed++;
            }
            refresh(`${completed} 份申请已转待后台终审。`);
        } catch {
            if (!controller.signal.aborted) refresh(`已确认 ${completed} 份。其余操作已停止，请核对最新队列。`);
        } finally {
            active.current = null;
            setBusy(false);
        }
    }

    return <section className={styles.panel} aria-busy={busy}>
        <div className={styles.bar}>
            <h2>待我认定 {items && <small>{students} 人 · {items.length} 份申请</small>}</h2>
            <button disabled={busy} onClick={() => refresh()}>刷新队列</button>
            <button className={styles.primary} disabled={busy || !selected.length}
                onClick={() => confirm(selected)}>批量确认（{selected.length}）</button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {failed ? <p role="alert">暂时无法读取初审队列，请刷新重试。</p>
            : !items ? <p role="status">正在读取待初审申请…</p>
            : !items.length ? <p>暂无待初审申请。</p>
            : <><p>确认后转交后台终审。时间均为上海时间。</p>
                {items.map(item => <article key={item.id} aria-label={`${item.studentName} ${item.levelName}`}>
                    <div className={styles.bar}>
                        <label><input type="checkbox" checked={selected.includes(item.id)}
                            disabled={busy || !!item.holdReason} onChange={event => setSelected(event.target.checked
                                ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
                            {item.studentName} · {item.levelName}</label>
                        <small>提交于 {time.format(new Date(item.submittedAt))}</small>
                        <button disabled={busy || !!item.holdReason} onClick={() => confirm([item.id])}>确认</button>
                    </div>
                    {item.courses.map(course => <div className={styles.course} key={course.id}>
                        <strong>{course.name || '课程名称待核对'}</strong>
                        <span>提交时{course.submittedCompleted ? '已完成' : '待核对'}</span>
                        <span>当前{course.completed === null ? '待核对' : course.completed ? '已完成' : '未完成'}</span>
                        <span>{course.reportedAt ? `汇报于 ${time.format(new Date(course.reportedAt))}` : '暂无汇报记录'}</span>
                    </div>)}
                    {!!changedCourses(item).length && <p className={styles.change}>
                        {changedCourses(item).map(course => course.name || course.id).join('、')}已从完成变为未完成。
                        {!item.holdReason && '可按提交时的记录初审。'}
                    </p>}
                    {item.holdReason && <p className={styles.reason}>{item.holdReason}</p>}
                </article>)}
            </>}
    </section>;
}
