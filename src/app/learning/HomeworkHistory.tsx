'use client';

/** 从本人选课引用打开材料，仅在有明确关联时展示各轮之间的切换入口。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
    readMyHomeworkHistory,
    readMyHomeworkSubmission,
    type Homework,
    type HomeworkHistoryPage,
    type HomeworkSubmissionDetail,
} from '../../api/generated';
import { downloadMaterial } from './download-material';
import styles from './learning.module.css';
import { reportTime } from '../report-period';

type Target = { page: number; submission?: { id: string; assignmentId: string } };
type View =
    | { state: 'loading' | 'failed' }
    | { state: 'list'; data: HomeworkHistoryPage }
    | { state: 'detail'; data: HomeworkSubmissionDetail };
const pageSize = 10;
const statusLabels: Record<string, string> = {
    review: '待助教审核',
    approved: '材料已通过',
    scheduled: '已排期',
    passed: '现场通过',
    rejected: '未通过',
};
const dateTime = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'short',
});

/** 切换轮次时替换全部明细，避免把上一轮的材料、意见或现场结论带到当前轮。 */
export default function HomeworkHistory({ courseId, homework }: { courseId: string; homework: Homework }) {
    const router = useRouter();
    const modal = useRef<HTMLDialogElement>(null);
    const request = useRef<AbortController | null>(null);
    const [target, setTarget] = useState<Target>({ page: 1 });
    const [view, setView] = useState<View>({ state: 'loading' });
    const [downloading, setDownloading] = useState(false);
    const [downloadFailed, setDownloadFailed] = useState(false);
    const detail = view.state === 'detail' ? view.data : null;
    const list = view.state === 'list' ? view.data : null;
    const { page } = target;

    useEffect(() => () => request.current?.abort(), []);

    function clear() {
        request.current?.abort();
        setView({ state: 'loading' });
        setDownloading(false);
        setDownloadFailed(false);
    }

    async function load(next: Target) {
        clear();
        setTarget(next);
        const controller = new AbortController();
        request.current = controller;
        const options = {
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            cache: 'no-store',
            signal: controller.signal,
        } as const;

        try {
            const result = next.submission
                ? await readMyHomeworkSubmission({ ...options, path: { submission_id: next.submission.id } })
                : await readMyHomeworkHistory({ ...options, query: { courseId, page: next.page, pageSize } });

            // 即便请求发出后账号发生变化或弹窗重新打开，也不应用旧回包。
            if (controller.signal.aborted || !modal.current?.open) {
                return;
            }
            if (result.response?.status === 401) {
                modal.current.close();
                router.replace('/login');
                return;
            }
            const data = result.data;
            if (!data || data.accountId !== homework.accountId) throw new Error();
            if ('items' in data) {
                if (next.submission || !data.items.every((item) => item.courseId === courseId)) throw new Error();
                setView({ state: 'list', data });
            } else {
                if (
                    data.id !== next.submission?.id ||
                    data.courseId !== courseId ||
                    data.assignmentId !== next.submission.assignmentId ||
                    !data.history.every((item) => item.courseId === courseId && item.assignmentId === data.assignmentId)
                )
                    throw new Error();
                setView({ state: 'detail', data });
            }
        } catch {
            if (!controller.signal.aborted) setView({ state: 'failed' });
        }
    }

    function open() {
        const { submissionId, assignmentId } = homework;
        modal.current?.showModal();
        void load({ page: 1, submission: submissionId ? { id: submissionId, assignmentId } : undefined });
    }

    async function download(kind: 'ppt' | 'video') {
        const file = detail?.[kind];
        const signal = request.current?.signal;
        if (!file?.downloadUrl || !signal || signal.aborted) return;
        setDownloading(true);
        setDownloadFailed(false);
        try {
            await downloadMaterial(file.downloadUrl, file.fileName, signal);
        } catch {
            if (!signal.aborted) setDownloadFailed(true);
        } finally {
            if (!signal.aborted) setDownloading(false);
        }
    }

    return (
        <>
            <button className={styles.historyButton} type="button" onClick={open}>
                查看材料
            </button>
            <dialog
                ref={modal}
                className={styles.draft}
                aria-labelledby={`history-${courseId}`}
                onClose={() => {
                    if (!modal.current?.open) clear();
                }}
            >
                <div className={styles.draftTitle}>
                    <strong id={`history-${courseId}`}>大作业申请历史</strong>
                    <button type="button" aria-label="关闭" onClick={() => modal.current?.close()}>
                        ×
                    </button>
                </div>
                <div className={styles.draftBody} aria-busy={view.state === 'loading'}>
                    {view.state === 'loading' && <p role="status">正在读取…</p>}
                    {target.submission && view.state !== 'loading' && (
                        <button type="button" onClick={() => load({ page })}>
                            返回申请列表
                        </button>
                    )}
                    {view.state === 'failed' && (
                        <>
                            <p role="alert">{target.submission ? '本轮材料' : '申请历史'}暂时无法读取，请重试。</p>
                            <button type="button" onClick={() => load(target)}>
                                重试
                            </button>
                        </>
                    )}
                    {detail && (
                        <>
                            <h3>
                                {detail.assignmentName} · {statusLabels[detail.status] ?? '状态待核对'}
                            </h3>
                            <p>{detail.id === homework.submissionId ? '当前申请' : '历史申请'}</p>
                            {detail.history.length > 1 && (
                                <nav className={styles.historyPages} aria-label="切换申请历史">
                                    {detail.history.map((item) => (
                                        <button
                                            type="button"
                                            key={item.id}
                                            aria-current={item.id === detail.id ? 'true' : undefined}
                                            disabled={item.id === detail.id}
                                            onClick={() => load({ page, submission: item })}
                                        >
                                            {dateTime.format(new Date(item.submittedAt))}
                                        </button>
                                    ))}
                                </nav>
                            )}
                            <p>提交时间：{dateTime.format(new Date(detail.submittedAt))}（上海时间）</p>
                            {(detail.ppt || detail.repoUrl || detail.video) && (
                                <div className={styles.historyMaterials}>
                                    {detail.ppt && (
                                        <div className={styles.historyRow}>
                                            <span>汇报文件：{detail.ppt.fileName}</span>
                                            <button
                                                type="button"
                                                disabled={downloading || !detail.ppt.downloadUrl}
                                                onClick={() => void download('ppt')}
                                            >
                                                {detail.ppt.downloadUrl ? '下载汇报文件' : '暂不可下载'}
                                            </button>
                                        </div>
                                    )}
                                    {detail.repoUrl && (
                                        <div className={styles.historyRow}>
                                            <span>代码仓库：{detail.repoUrl}</span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    window.open(detail.repoUrl!, '_blank', 'noopener,noreferrer')
                                                }
                                            >
                                                打开仓库
                                            </button>
                                        </div>
                                    )}
                                    {detail.video && (
                                        <div className={styles.historyRow}>
                                            <span>演示视频：{detail.video.fileName}</span>
                                            <button
                                                type="button"
                                                disabled={downloading || !detail.video.downloadUrl}
                                                onClick={() => void download('video')}
                                            >
                                                {detail.video.downloadUrl ? '下载演示视频' : '暂不可下载'}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                            {downloadFailed && (
                                <>
                                    <p role="alert">文件暂不可下载，请刷新本轮材料后重试。</p>
                                    <button type="button" onClick={() => load(target)}>
                                        刷新本轮材料
                                    </button>
                                </>
                            )}
                            {detail.reviewComment && <p>材料审核意见：{detail.reviewComment}</p>}
                            {detail.batch && (
                                <p>
                                    汇报安排：{detail.batch.batchName} ·{' '}
                                    {reportTime(detail.batch.date, detail.batch.period)} ·
                                    {detail.batch.assistantName ?? '评审待安排'}
                                </p>
                            )}
                            {detail.report && (
                                <>
                                    <p>
                                        实际评审：{detail.report.reviewerName ?? '待核对'} ·
                                        {dateTime.format(new Date(detail.report.completedAt))}（上海时间）
                                    </p>
                                    <p>
                                        现场结论：
                                        {detail.report.result === 'pass'
                                            ? '通过'
                                            : `未通过：${detail.report.reason || '原记录未填写，待核对'}`}
                                    </p>
                                </>
                            )}
                            {detail.score && (
                                <>
                                    <p>
                                        现场成绩：{detail.score.total} / {detail.score.maxTotal}
                                    </p>
                                    <ul>
                                        {detail.score.dimensions.map((dimension) => (
                                            <li key={dimension.position}>
                                                第 {dimension.position} 项：{dimension.score} / {dimension.maxScore}
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </>
                    )}
                    {list && (
                        <>
                            {!list.items.length && <p>暂无已提交的申请。</p>}
                            {list.items.map((item) => (
                                <div className={styles.historyRow} key={item.id}>
                                    <span>
                                        {item.assignmentName} · {statusLabels[item.status] ?? '状态待核对'}
                                        <br />
                                        {dateTime.format(new Date(item.submittedAt))}（上海时间）
                                    </span>
                                    <button type="button" onClick={() => load({ page, submission: item })}>
                                        查看详情
                                    </button>
                                </div>
                            ))}
                            <nav className={styles.historyPages} aria-label="申请历史分页">
                                <button type="button" disabled={page <= 1} onClick={() => load({ page: page - 1 })}>
                                    上一页
                                </button>
                                <span>
                                    {list.total
                                        ? `${(page - 1) * pageSize + 1}–${Math.min(
                                              page * pageSize,
                                              list.total
                                          )} / ${list.total}`
                                        : '0 条'}
                                </span>
                                <button
                                    type="button"
                                    disabled={page * pageSize >= list.total}
                                    onClick={() => load({ page: page + 1 })}
                                >
                                    下一页
                                </button>
                            </nav>
                        </>
                    )}
                </div>
            </dialog>
        </>
    );
}
