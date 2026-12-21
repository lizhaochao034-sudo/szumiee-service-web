import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createReportBatchCatalogEntry, deleteReportBatchCatalogEntry, publishReportBatch, readPublishedBatches,
    readReportAssistants, readReportBatchCatalog, type BatchAssistant, type PublishedBatch, type PublishRequest,
    type ReportAssignment, type ReportCandidate, type SavedReportBatch } from '../../../api/generated';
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

type ReportPeriod = '上午' | '下午';
type BatchHistoryChoice = {
    name: string;
    date: string | null;
    period: ReportPeriod | null;
    reusable: boolean;
    reason: string;
    assistant: BatchAssistant | null;
    published: boolean;
    savedId: string | null;
};

/** 合并已发布历史与新建即保存的目录；已发布记录优先，同名歧义项只展示不复用。 */
function describeBatchHistory(items: PublishedBatch[], saved: SavedReportBatch[],
    assignmentId: string): BatchHistoryChoice[] {
    const groups = new Map<string, PublishedBatch[]>();
    for (const item of items) {
        const group = groups.get(item.name);
        if (group) group.push(item);
        else groups.set(item.name, [item]);
    }
    const published = [...groups.entries()].map(([name, group]) => {
        const item = group[0];
        const base = { name, date: item.date, period: item.period ?? null, assistant: item.assistant,
            published: true, savedId: null };
        if (!item.id) return { ...base, reusable: false, reason: '历史批次编号缺失' };
        if (group.length > 1) return { ...base, reusable: false, reason: '同名历史批次不唯一' };
        if (item.assignmentId !== assignmentId) {
            return { ...base, reusable: false, reason: '属于其他作业' };
        }
        return { ...base, reusable: true, reason: '' };
    });
    const publishedNames = new Set(groups.keys());
    const savedOnly = saved.filter(item => !publishedNames.has(item.name)).map(item => ({
        name: item.name, date: null, period: null, reusable: true, reason: '', assistant: null, published: false,
        savedId: item.id,
    }));
    return [...savedOnly, ...published];
}

/** 核对名单与通知后发布。响应不确定时以原请求键核对首次回执。 */
export default function PublishForm({ managerId, assignment, selected, onBusy, onPublished, onCancel }: Props) {
    const router = useRouter();
    const dialog = useRef<HTMLDialogElement>(null);
    const pending = useRef<PublishRequest | null>(null);
    const [history, setHistory] = useState<PublishedBatch[]>();
    const [catalog, setCatalog] = useState<SavedReportBatch[]>();
    const [batchName, setBatchName] = useState('');
    const [date, setDate] = useState('');
    const [period, setPeriod] = useState<ReportPeriod | ''>('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [newName, setNewName] = useState('');
    const [newError, setNewError] = useState('');
    const [creating, setCreating] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [uncertain, setUncertain] = useState(false);
    const [assistants, setAssistants] = useState<BatchAssistant[]>();
    const [assistantId, setAssistantId] = useState('');
    const [assistantFailed, setAssistantFailed] = useState(false);
    const historyChoices = history && catalog ? describeBatchHistory(history, catalog, assignment.id) : undefined;
    const matchedHistory = historyChoices?.find(choice => choice.name === batchName);
    const known = matchedHistory?.published && matchedHistory.reusable ? matchedHistory : undefined;
    const historyConflict = matchedHistory && !matchedHistory.reusable ? matchedHistory : undefined;
    const matchedSaved = matchedHistory && !matchedHistory.published ? matchedHistory : undefined;
    const hasAnyChoice = Boolean(batchName || date || period || selected.length || assistantId);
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
            const catalogResult = await readReportBatchCatalog({ ...options, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (catalogResult.response?.status === 401) return router.replace('/login');
            if (catalogResult.response?.status === 403
                || (catalogResult.data && catalogResult.data.managerId !== managerId)) {
                return router.replace('/today');
            }
            if (!catalogResult.data) throw new Error();
            setCatalog(catalogResult.data.items);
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
        if (match?.published) {
            setDate(match.date ?? '');
            setPeriod(match.period ?? '');
            setAssistantId(match.assistant?.id ?? '');
        }
        setError('');
        pending.current = null;
    }

    async function saveNewBatch() {
        const name = newName.trim();
        if (!name || creating) return;
        const existing = historyChoices?.find(choice => choice.name === name);
        if (existing) {
            if (!existing.reusable) {
                setNewError(`已有同名历史批次（${existing.reason}），请换一个名称。`);
                return;
            }
            choose(name);
            dialog.current?.close();
            return;
        }
        setCreating(true);
        setNewError('');
        try {
            const result = await createReportBatchCatalogEntry({ ...options, body: { managerId, name } });
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (!result.data) {
                setNewError(result.error?.detail || '批次保存失败，请稍后重试。');
                return;
            }
            const saved = result.data;
            setCatalog(current => [saved, ...(current ?? []).filter(item => item.id !== saved.id)]);
            setBatchName(saved.name);
            setError('');
            pending.current = null;
            dialog.current?.close();
        } catch {
            setNewError('批次保存失败，请检查网络后重试。');
        } finally {
            setCreating(false);
        }
    }

    async function deleteSavedBatch() {
        if (!matchedSaved?.savedId || deleting || creating || saving || uncertain) return;
        setDeleting(true);
        setError('');
        try {
            const result = await deleteReportBatchCatalogEntry({
                ...options, path: { id: matchedSaved.savedId },
            });
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (!result.data) {
                setError(result.error?.detail || '批次删除失败，请稍后重试。');
                return;
            }
            const removed = result.data;
            setCatalog(current => current?.filter(item => item.id !== removed.id));
            if (batchName === removed.name) setBatchName('');
            pending.current = null;
        } catch {
            setError('批次删除失败，请检查网络后重试。');
        } finally {
            setDeleting(false);
        }
    }

    async function publish() {
        if (saving || !date || !batchName || !selected.length) return;
        const body = pending.current ?? { assignmentId: assignment.id, managerId, date, batchName,
            period: period || null,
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
                <div className={styles.dateRow}>
                    <label className={styles.scheduleField}>
                        <span>日期</span>
                        <input type="date" value={date} disabled={saving || !!known || uncertain}
                            onChange={event => setDate(event.target.value)} />
                    </label>
                    <div className={styles.periodField} role="group" aria-label="汇报时段">
                        <span>时段</span>
                        <div className={styles.periodButtons}>
                            {(['上午', '下午'] as const).map(value => <button type="button" key={value}
                                aria-pressed={period === value}
                                disabled={saving || uncertain || creating || deleting || !!known?.period}
                                onClick={() => {
                                    setPeriod(value);
                                    setError('');
                                    pending.current = null;
                                }}>{value}</button>)}
                        </div>
                    </div>
                </div>
                <div className={styles.batchRow}>
                    <label className={`${styles.scheduleField} ${styles.batchSelect}`}>
                        <span>批次</span>
                        <select value={batchName} disabled={saving || uncertain || creating || deleting || !historyChoices}
                            onChange={event => choose(event.target.value)}>
                            <option value="">选择批次</option>
                            {batchName && !matchedHistory && <option value={batchName}>{batchName}</option>}
                            {historyChoices?.map(choice => <option key={choice.name} value={choice.name}
                                disabled={!choice.reusable}>
                                {choice.name}{!choice.reusable && `（${choice.reason}，暂不可复用）`}
                            </option>)}
                        </select>
                    </label>
                    <div className={styles.batchButtons}>
                        <button disabled={saving || uncertain || creating || deleting || !historyChoices} onClick={() => {
                            setNewName('');
                            setNewError('');
                            dialog.current?.showModal();
                        }}>＋ 新建批次</button>
                        <button className={styles.deleteBatch}
                            disabled={saving || uncertain || creating || deleting || !matchedSaved}
                            title={!matchedSaved ? '仅可删除已保存且尚未发布的批次' : undefined}
                            onClick={() => void deleteSavedBatch()}>
                            {deleting ? '正在删除…' : '删除批次'}
                        </button>
                    </div>
                </div>
            </div>
            <dialog ref={dialog} className={styles.modal} aria-label="新建汇报批次">
                <form method="dialog" onSubmit={event => {
                    event.preventDefault();
                    void saveNewBatch();
                }}>
                    <h2>新建汇报批次</h2>
                    <label>批次名称 <input maxLength={40} value={newName} disabled={creating}
                        onChange={event => { setNewName(event.target.value); setNewError(''); }} /></label>
                    <p>新建成功即保存到数据库；同名且可复用的批次将直接沿用。</p>
                    {newError && <p role="alert">{newError}</p>}
                    <div className={styles.row}>
                        <button type="button" disabled={creating} onClick={() => dialog.current?.close()}>取消</button>
                        <button disabled={creating || !newName.trim()}>{creating ? '正在保存…' : '使用此批次'}</button>
                    </div>
                </form>
            </dialog>
        </section>
        <section className={styles.assistantCard}>
            <h2>④ 选择评价助教</h2>
            <select aria-label="评价助教" value={assistantId}
                disabled={saving || uncertain || !!known || !assistants || assistantFailed}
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
        </section>
        <section className={styles.previewCard}>
            <h2>⑤ 发布预览</h2>
            <strong>{previewCourse} · {batchName || '批次'} · {previewAssistant}</strong>
            <p>{date || '日期'}{period ? ` ${period}` : ''} · 具体上下午以群内通知为准，名单由培训部确认。</p>
            <p>{selected.map(item => item.studentName).join('、') || '学员'}</p>
            {error && <p role="alert">{error}</p>}
        </section>
        <footer className={styles.publishFooter}>
            <button disabled={saving} onClick={onCancel}>取消</button>
            <button className={styles.confirm} onClick={publish}
                disabled={saving || deleting || !selected.length || !batchName || !date || !period || !!historyConflict}>
                {saving ? '正在核对发布结果…' : uncertain ? '使用原请求重试' : '确认发布'}
            </button>
        </footer>
    </>;
}
