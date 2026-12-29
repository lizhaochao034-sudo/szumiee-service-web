'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
    readReportAssignments,
    readReportCandidates,
    type ReportAssignment,
    type ReportCandidate,
} from '../../../api/generated';
import PublishedList from './PublishedList';
import PublishForm from './PublishForm';
import styles from './publish.module.css';

const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

/** 选择已发布的大作业。切换作业或刷新会废弃旧名单、旧选择以及尚未返回的请求。 */
export default function CandidatePanel({ managerId, onCancel }: { managerId?: string; onCancel: () => void }) {
    const router = useRouter();
    const [works, setWorks] = useState<ReportAssignment[]>();
    const [filter, setFilter] = useState({ assignmentId: '' });
    const [people, setPeople] = useState<ReportCandidate[]>();
    const [selected, setSelected] = useState<string[]>([]);
    const [failed, setFailed] = useState(false);
    const [notice, setNotice] = useState('');
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const active = works?.find((work) => work.id === filter.assignmentId) ?? works?.[0];

    function refresh(assignmentId: string) {
        setPeople(undefined);
        setSelected([]);
        setFailed(false);
        setFilter({ assignmentId });
    }

    useEffect(() => {
        if (!managerId) return;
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
            const work = available.find((item) => item.id === filter.assignmentId) ?? available[0];
            const candidates = new Map<string, ReportCandidate>();
            let total: number | undefined;
            for (let page = 1; ; page++) {
                const result = await readReportCandidates({
                    ...options,
                    signal,
                    query: { assignmentId: work.id, page, pageSize: 100 },
                });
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
        void load().catch(() => {
            if (!signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, [filter, managerId, router]);

    const selectAll = () => setSelected(people?.map((item) => item.submissionId) ?? []);
    return (
        <div className={styles.publisher}>
            {notice && (
                <p className={styles.success} role="status">
                    {notice}
                </p>
            )}
            <div className={styles.columns} aria-busy={busy}>
                <div className={styles.workflow}>
                    <section>
                        <div className={styles.row}>
                            <h2>① 选择大作业</h2>
                        </div>
                        <div className={styles.row}>
                            {works?.map((work) => (
                                <button
                                    key={work.id}
                                    disabled={busy}
                                    aria-pressed={work.id === active?.id}
                                    title={work.name}
                                    onClick={() => {
                                        setNotice('');
                                        refresh(work.id);
                                    }}
                                >
                                    {work.courseName}
                                </button>
                            ))}
                        </div>
                        {!failed && works?.length === 0 && <p>暂无已发布的大作业</p>}
                    </section>
                    <section>
                        <div className={styles.row}>
                            <h2>② 选择汇报学员</h2>
                            <button disabled={busy || !people?.length} onClick={selectAll}>
                                全选
                            </button>
                        </div>
                        {failed ? (
                            <p role="alert">未能取得完整名单，请刷新页面重试。</p>
                        ) : !works || (active && !people) ? (
                            <p role="status">正在读取候选名单…</p>
                        ) : !people ? (
                            <p>—</p>
                        ) : !people.length ? (
                            <p>该作业暂无待排期学员</p>
                        ) : (
                            <div className={styles.grid}>
                                {people.map(({ submissionId, studentName }) => (
                                    <label key={submissionId}>
                                        <input
                                            type="checkbox"
                                            disabled={busy}
                                            checked={selected.includes(submissionId)}
                                            onChange={(event) =>
                                                setSelected(
                                                    event.target.checked
                                                        ? [...selected, submissionId]
                                                        : selected.filter((id) => id !== submissionId)
                                                )
                                            }
                                        />
                                        <strong>{studentName}</strong>
                                    </label>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
                {active && people && managerId && (
                    <PublishForm
                        key={active.id}
                        managerId={managerId}
                        assignment={active}
                        selected={people.filter((person) => selected.includes(person.submissionId))}
                        onBusy={setBusy}
                        onCancel={onCancel}
                        onPublished={(message) => {
                            setBusy(false);
                            setNotice(message);
                            setRevision((value) => value + 1);
                            refresh(active.id);
                        }}
                    />
                )}
                {!(active && people) && (
                    <>
                        <section className={styles.dateCard}>
                            <h2>③ 选择汇报日期</h2>
                            <div className={styles.scheduleFields}>
                                <div className={styles.dateRow}>
                                    <label className={styles.scheduleField}>
                                        <span>日期</span>
                                        <input type="date" disabled value="" readOnly />
                                    </label>
                                    <div role="group" aria-label="汇报时段">
                                        <button type="button" disabled>
                                            上午
                                        </button>
                                        <button type="button" disabled>
                                            下午
                                        </button>
                                    </div>
                                </div>
                                <div className={styles.batchRow}>
                                    <button type="button" disabled>
                                        未选择
                                    </button>
                                </div>
                            </div>
                        </section>
                        <section className={styles.assistantCard}>
                            <h2>④ 选择评价助教</h2>
                            <button type="button" disabled>
                                暂不安排
                            </button>
                        </section>
                        <section className={styles.previewCard}>
                            <h2>⑤ 发布预览</h2>
                            <strong>— · — · —</strong>
                            <p>—</p>
                        </section>
                        <footer className={styles.publishFooter}>
                            <button type="button" onClick={onCancel}>
                                取消
                            </button>
                            <button type="button" className={styles.confirm} disabled>
                                确认发布
                            </button>
                        </footer>
                    </>
                )}
                <PublishedList
                    key={revision}
                    managerId={managerId}
                    notifyCount={selected.length}
                    onNotice={setNotice}
                />
            </div>
        </div>
    );
}
