import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { publishReportBatch, readPublishedBatches, type PublishedBatch, type PublishRequest,
    type ReportAssignment, type ReportCandidate } from '../../../api/generated';
import styles from './publish.module.css';

const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

type Props = {
    managerId: string;
    assignment: ReportAssignment;
    selected: ReportCandidate[];
    onBusy: (busy: boolean) => void;
    onPublished: (message: string) => void;
    onCancel: () => void;
};

/** 核对名单与通知后发布。响应不确定时以原请求键核对首次回执。 */
export default function PublishForm({ managerId, assignment, selected, onBusy, onPublished, onCancel }: Props) {
    const router = useRouter();
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<PublishRequest | null>(null);
    const [existing, setExisting] = useState<PublishedBatch[]>();
    const [batchName, setBatchName] = useState('');
    const [date, setDate] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [newName, setNewName] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const known = existing?.find(item => item.name === batchName);
    const hasAnyChoice = Boolean(batchName || date || selected.length);
    const previewCourse = hasAnyChoice ? assignment.courseName : '课程';

    useEffect(() => {
        const controller = new AbortController();
        async function read() {
            const items: PublishedBatch[] = [];
            for (let page = 1; ; page++) {
                const result = await readPublishedBatches({ ...options, signal: controller.signal,
                    query: { assignmentId: assignment.id, page, pageSize: 100 } });
                if (controller.signal.aborted) return;
                if (result.response?.status === 401) return router.replace('/login');
                if (result.response?.status === 403 || (result.data && result.data.managerId !== managerId)) {
                    return router.replace('/today');
                }
                if (!result.data) throw new Error();
                items.push(...result.data.items);
                if (items.length >= result.data.total) break;
                if (!result.data.items.length) throw new Error();
            }
            setExisting(items.filter(item => item.id));
        }
        void read().catch(() => { if (!controller.signal.aborted) setError('批次读取失败，请刷新页面。'); });
        return () => controller.abort();
    }, [assignment.id, managerId, router]);

    function choose(name: string) {
        const match = existing?.find(item => item.name === name);
        setBatchName(name);
        if (match) setDate(match.date);
        setError('');
        pending.current = null;
    }

    async function publish() {
        if (saving || !date || !batchName || !selected.length) return;
        const body = pending.current ?? { assignmentId: assignment.id, managerId, date, batchName,
            submissionIds: selected.map(item => item.submissionId), idempotencyKey: crypto.randomUUID() };
        pending.current = body;
        setSaving(true);
        setError('');
        onBusy(true);
        try {
            let result = await publishReportBatch({ ...options, body });
            if (!result.response) {
                await readPublishedBatches({ ...options, query: { assignmentId: assignment.id } });
                result = await publishReportBatch({ ...options, body });
            }
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (result.data) {
                const { batch, notifiedCount } = result.data;
                pending.current = null;
                onPublished(`${batch.name} 已发布，已为 ${notifiedCount} 人写入站内通知。`);
                return;
            }
            if (!result.response || result.response.status >= 500) throw new Error();
            pending.current = null;
            setUncertain(false);
            setError(result.error?.detail || '请核对日期与批次。');
        } catch {
            setUncertain(true);
            setError('尚未确认发布结果。可使用原请求重试，不会重复通知。');
        } finally {
            setSaving(false);
            onBusy(pending.current !== null);
        }
    }

    return <>
        <section className={styles.dateCard}>
            <h2>③ 选择汇报日期</h2>
            <div className={styles.scheduleFields}>
                <label className={styles.scheduleField}>
                    <span>日期</span>
                    <input type="date" value={date} disabled={saving || !!known || uncertain}
                        onChange={event => setDate(event.target.value)} />
                </label>
                <div className={styles.batchColumn}>
                    <label className={styles.scheduleField}>
                        <span>批次</span>
                        <select value={batchName} disabled={saving || uncertain || !existing}
                            onChange={event => choose(event.target.value)}>
                            <option value="">选择批次</option>
                            {batchName && !known && <option value={batchName}>{batchName}</option>}
                            {existing?.map(item => <option key={item.id} value={item.name}>{item.name} · {item.date}</option>)}
                        </select>
                    </label>
                    <button disabled={saving || uncertain || !existing} onClick={() => {
                        setNewName('');
                        dialog.current?.showModal();
                    }}>＋ 新建批次</button>
                </div>
            </div>
            <dialog ref={dialog} className={styles.modal} aria-label="新建汇报批次">
                <form method="dialog" onSubmit={() => choose(newName.trim())}>
                    <h2>新建汇报批次</h2>
                    <label>批次名称 <input maxLength={40} value={newName}
                        onChange={event => setNewName(event.target.value)} /></label>
                    <p>已有同名批次将沿用原日期。新批次在确认发布时保存。</p>
                    <div className={styles.row}>
                        <button type="button" onClick={() => dialog.current?.close()}>取消</button>
                        <button disabled={!newName.trim()}>使用此批次</button>
                    </div>
                </form>
            </dialog>
        </section>
        <section className={styles.previewCard}>
            <h2>④ 发布预览</h2>
            <strong>{previewCourse} · {batchName || '批次'}</strong>
            <p>{date || '日期'} · 具体上下午以群内通知为准，名单由培训部确认。</p>
            <p>{selected.map(item => item.studentName).join('、') || '学员'}</p>
            {error && <p role="alert">{error}</p>}
        </section>
        <footer className={styles.publishFooter}>
            <button disabled={saving} onClick={onCancel}>取消</button>
            <button className={styles.confirm} onClick={publish}
                disabled={saving || !selected.length || !batchName || !date}>
                {saving ? '正在核对发布结果…' : uncertain ? '使用原请求重试' : '⑤ 确认发布'}
            </button>
        </footer>
    </>;
}
