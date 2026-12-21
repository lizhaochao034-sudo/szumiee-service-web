import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { publishReportBatch, readPublishedBatches, readReportAssistants, type BatchAssistant, type PublishedBatch,
    type PublishRequest, type ReportAssignment, type ReportCandidate } from '../../../api/generated';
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

type BatchHistoryChoice = {
    name: string;
    date: string;
    reusable: boolean;
    reason: string;
    assistant: BatchAssistant | null;
};

/** 汇总全部历史批次名称；同名记录不唯一或归属不符时只展示，不交给发布请求复用。 */
function describeBatchHistory(items: PublishedBatch[], assignmentId: string): BatchHistoryChoice[] {
    const groups = new Map<string, PublishedBatch[]>();
    for (const item of items) {
        const group = groups.get(item.name);
        if (group) group.push(item);
        else groups.set(item.name, [item]);
    }
    return [...groups.entries()].map(([name, group]) => {
        const item = group[0];
        const base = { name, date: item.date, assistant: item.assistant };
        if (!item.id) return { ...base, reusable: false, reason: '历史批次编号缺失' };
        if (group.length > 1) return { ...base, reusable: false, reason: '同名历史批次不唯一' };
        if (item.assignmentId !== assignmentId) {
            return { ...base, reusable: false, reason: '属于其他作业' };
        }
        return { ...base, reusable: true, reason: '' };
    });
}

/** 核对名单与通知后发布。响应不确定时以原请求键核对首次回执。 */
export default function PublishForm({ managerId, assignment, selected, onBusy, onPublished, onCancel }: Props) {
    const router = useRouter();
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<PublishRequest | null>(null);
    const [history, setHistory] = useState<PublishedBatch[]>();
    const [batchName, setBatchName] = useState('');
    const [date, setDate] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [newName, setNewName] = useState('');
    const [newError, setNewError] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const [assistants, setAssistants] = useState<BatchAssistant[]>();
    const [assistantId, setAssistantId] = useState('');
    const [assistantFailed, setAssistantFailed] = useState(false);
    const historyChoices = history ? describeBatchHistory(history, assignment.id) : undefined;
    const matchedHistory = historyChoices?.find(choice => choice.name === batchName);
    const known = matchedHistory?.reusable ? matchedHistory : undefined;
    const historyConflict = matchedHistory && !matchedHistory.reusable ? matchedHistory : undefined;
    const hasAnyChoice = Boolean(batchName || date || selected.length || assistantId);
    const previewCourse = hasAnyChoice ? assignment.courseName : '课程';
    const selectedAssistant = known?.assistant ?? assistants?.find(item => item.id === assistantId) ?? null;
    const previewAssistant = selectedAssistant?.name ?? (hasAnyChoice ? '未安排助教' : '助教');

    useEffect(() => {
        const controller = new AbortController();
        async function read() {
            const items: PublishedBatch[] = [];
            for (let page = 1; ; page++) {
                const result = await readPublishedBatches({ ...options, signal: controller.signal,
                    query: { page, pageSize: 100 } });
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
            setHistory(items);
        }
        void read().catch(() => { if (!controller.signal.aborted) setError('批次读取失败，请刷新页面。'); });
        return () => controller.abort();
    }, [assignment.id, managerId, router]);

    useEffect(() => {
        const controller = new AbortController();
        async function readAssistants() {
            const result = await readReportAssistants({ ...options, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403 || (result.data && result.data.managerId !== managerId)) {
                return router.replace('/today');
            }
            if (!result.data) throw new Error();
            setAssistants(result.data.items);
        }
        void readAssistants().catch(() => { if (!controller.signal.aborted) setAssistantFailed(true); });
        return () => controller.abort();
    }, [managerId, router]);

    function choose(name: string) {
        const match = historyChoices?.find(choice => choice.name === name);
        if (match && !match.reusable) return;
        setBatchName(name);
        if (match) {
            setDate(match.date);
            setAssistantId(match.assistant?.id ?? '');
        }
        setError('');
        pending.current = null;
    }

    async function publish() {
        if (saving || !date || !batchName || !selected.length) return;
        const body = pending.current ?? { assignmentId: assignment.id, managerId, date, batchName,
            assistantId: assistantId || null,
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
                        <select value={batchName} disabled={saving || uncertain || !history}
                            onChange={event => choose(event.target.value)}>
                            <option value="">选择批次</option>
                            {batchName && !known && !historyConflict && <option value={batchName}>{batchName}</option>}
                            {historyChoices?.map(choice => <option key={choice.name} value={choice.name}
                                disabled={!choice.reusable}>
                                {choice.name}{!choice.reusable && `（${choice.reason}，暂不可复用）`}
                            </option>)}
                        </select>
                    </label>
                    <button disabled={saving || uncertain || !history} onClick={() => {
                        setNewName('');
                        setNewError('');
                        dialog.current?.showModal();
                    }}>＋ 新建批次</button>
                </div>
            </div>
            <div className={styles.assistantField}>
                <label className={styles.scheduleField}>
                    <span>助教</span>
                    <select value={assistantId} disabled={saving || uncertain || !!known || !assistants || assistantFailed}
                        onChange={event => {
                            setAssistantId(event.target.value);
                            setError('');
                            pending.current = null;
                        }}>
                        <option value="">
                            {assistantFailed ? '助教名单读取失败' : assistants ? '暂不安排' : '正在读取助教…'}
                        </option>
                        {assistants?.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
                        {assistantId && !assistants?.some(person => person.id === assistantId)
                            && <option value={assistantId}>{known?.assistant?.name ?? '助教'}</option>}
                    </select>
                </label>
            </div>
            <dialog ref={dialog} className={styles.modal} aria-label="新建汇报批次">
                <form method="dialog" onSubmit={event => {
                    event.preventDefault();
                    const name = newName.trim();
                    if (!name) return;
                    const conflict = historyChoices?.find(choice => choice.name === name);
                    if (conflict && !conflict.reusable) {
                        setNewError(`已有同名历史批次（${conflict.reason}），请换一个名称。`);
                        return;
                    }
                    choose(name);
                    dialog.current?.close();
                }}>
                    <h2>新建汇报批次</h2>
                    <label>批次名称 <input maxLength={40} value={newName}
                        onChange={event => { setNewName(event.target.value); setNewError(''); }} /></label>
                    <p>已有同名且可复用的批次将沿用原日期。新批次在确认发布时保存。</p>
                    {newError && <p role="alert">{newError}</p>}
                    <div className={styles.row}>
                        <button type="button" onClick={() => dialog.current?.close()}>取消</button>
                        <button disabled={!newName.trim()}>使用此批次</button>
                    </div>
                </form>
            </dialog>
        </section>
        <section className={styles.previewCard}>
            <h2>④ 发布预览</h2>
            <strong>{previewCourse} · {batchName || '批次'} · {previewAssistant}</strong>
            <p>{date || '日期'} · 具体上下午以群内通知为准，名单由培训部确认。</p>
            <p>{selected.map(item => item.studentName).join('、') || '学员'}</p>
            {error && <p role="alert">{error}</p>}
        </section>
        <footer className={styles.publishFooter}>
            <button disabled={saving} onClick={onCancel}>取消</button>
            <button className={styles.confirm} onClick={publish}
                disabled={saving || !selected.length || !batchName || !date || !!historyConflict}>
                {saving ? '正在核对发布结果…' : uncertain ? '使用原请求重试' : '确认发布'}
            </button>
        </footer>
    </>;
}
