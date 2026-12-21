'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { readReportAssignments, readReportCandidates, type ReportAssignment, type ReportCandidate }
    from '../../../api/generated';
import PublishedList from './PublishedList';
import PublishForm from './PublishForm';
import styles from './publish.module.css';

const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 选择已发布的大作业。切换作业或刷新会废弃旧名单、旧选择以及尚未返回的请求。 */
export default function CandidatePanel({ managerId, onCancel }: { managerId: string; onCancel: () => void }) {
    const router = useRouter();
    const [works, setWorks] = useState<ReportAssignment[]>();
    const [filter, setFilter] = useState({ assignmentId: '' });
    const [people, setPeople] = useState<ReportCandidate[]>();
    const [selected, setSelected] = useState<string[]>([]);
    const [failed, setFailed] = useState(false);
    const [notice, setNotice] = useState('');
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const active = works?.find(work => work.id === filter.assignmentId) ?? works?.[0];

    function refresh(assignmentId: string) {
        setPeople(undefined);
        setSelected([]);
        setFailed(false);
        setFilter({ assignmentId });
    }

    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        function allowed(status?: number, account?: string) {
            if (signal.aborted) return false;
            if (status === 401 || status === 403 || (account && account !== managerId)) {
                setWorks(undefined);
                router.replace(status === 401 ? '/login' : '/today');
                return false;
            }
            if (!account) throw new Error();
            return true;
        }
        async function load() {
            const list = await readReportAssignments({ ...options, signal });
            if (!allowed(list.response?.status, list.data?.managerId) || !list.data) return;
            const available = list.data.items;
            setWorks(available);
            if (!available.length) return;
            const work = available.find(item => item.id === filter.assignmentId) ?? available[0];
            const candidates = new Map<string, ReportCandidate>();
            let total: number | undefined;
            for (let page = 1; ; page++) {
                const result = await readReportCandidates({ ...options, signal,
                    query: { assignmentId: work.id, page, pageSize: 100 } });
                if (!allowed(result.response?.status, result.data?.managerId) || !result.data) return;
                total ??= result.data.total;
                if (total !== result.data.total) throw new Error();
                for (const item of result.data.items) {
                    if (candidates.has(item.submissionId)) throw new Error();
                    candidates.set(item.submissionId, item);
                }
                if (candidates.size === total) break;
                if (candidates.size > total || !result.data.items.length) throw new Error();
            }
            setPeople([...candidates.values()]);
        }
        void load().catch(() => { if (!signal.aborted) setFailed(true); });
        return () => controller.abort();
    }, [filter, managerId, router]);

    const selectAll = () => setSelected(people?.map(item => item.submissionId) ?? []);
    const selectQualified = () => setSelected(people?.filter(item => item.requiredTasksDone)
        .map(item => item.submissionId) ?? []);
    return <div className={styles.publisher}>
        {notice && <p className={styles.success} role="status">{notice}</p>}
        <div className={styles.columns} aria-busy={busy}>
            <div className={styles.workflow}>
                <section>
                    <div className={styles.row}>
                        <h2>① 选择大作业</h2>
                        <button disabled={busy} onClick={() => refresh(active?.id ?? '')}>刷新候选名单</button>
                    </div>
                    <div className={styles.row}>{works?.map(work =>
                        <button key={work.id} disabled={busy} aria-pressed={work.id === active?.id}
                            onClick={() => { setNotice(''); refresh(work.id); }}>
                            {work.name}
                        </button>)}</div>
                    {active && <p>{active.courseName}{active.description && ` · ${active.description}`}</p>}
                    {!failed && works?.length === 0 && <p>暂无已发布的大作业</p>}
                </section>
                {failed ? <p role="alert">未能取得完整名单，请刷新候选名单。</p>
                    : !works || (active && !people) ? <p role="status">正在读取候选名单…</p>
                    : people && <section>
                        <div className={styles.row}>
                            <h2>② 选择汇报学员</h2>
                            <span role="status">已选 {selected.length} / {people.length} 人</span>
                            <button disabled={busy || !people.length} onClick={selectQualified}>只选检验已过</button>
                            <button disabled={busy || !people.length} onClick={selectAll}>全选</button>
                            <button disabled={busy || !selected.length} onClick={() => setSelected([])}>清空选择</button>
                        </div>
                        {!people.length ? <p>该作业暂无待排期学员</p> : <>
                            <div className={styles.grid}>{people.map(({ submissionId, studentName, requiredTasksDone }) =>
                                <label key={submissionId}>
                                    <input type="checkbox" disabled={busy} checked={selected.includes(submissionId)}
                                        onChange={event => setSelected(event.target.checked ? [...selected, submissionId]
                                            : selected.filter(id => id !== submissionId))} />
                                    <strong>{studentName}</strong>
                                    <span data-done={requiredTasksDone}>
                                        {requiredTasksDone ? '✓ 必做已完成' : '○ 必做未完成'}
                                    </span>
                                </label>)}</div>
                            <p>材料已通过且未排期。必做完成情况仅供参考。</p>
                        </>}
                    </section>}
            </div>
            {active && people && <PublishForm key={active.id} managerId={managerId} assignment={active}
                selected={people.filter(person => selected.includes(person.submissionId))}
                onBusy={setBusy} onCancel={onCancel} onPublished={message => {
                    setBusy(false);
                    setNotice(message);
                    setRevision(value => value + 1);
                    refresh(active.id);
                }} />}
            <PublishedList key={revision} managerId={managerId} notifyCount={selected.length} />
        </div>
    </div>;
}
