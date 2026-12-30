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
const dateTime = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'short',
});

function homeworkTitle(courseName: string, name: string) {
    const parts = name.split(/[｜|]/).map((part) => part.trim()).filter(Boolean);
    return { courseName: courseName.trim(), assignmentName: parts.at(-1) ?? name.trim() };
}

/** 切换轮次时替换全部明细，避免把上一轮的材料、意见或现场结论带到当前轮。 */
export default function HomeworkHistory({
    courseId,
    courseName,
    homework,
}: {
    courseId: string;
    courseName: string;
    homework: Homework;
}) {
    const router = useRouter();
    const modal = useRef<HTMLDialogElement>(null);
    const request = useRef<AbortController | null>(null);
    const [target, setTarget] = useState<Target>({ page: 1 });
    const [view, setView] = useState<View>({ state: 'loading' });
    const [downloading, setDownloading] = useState(false);
    const [downloadFailed, setDownloadFailed] = useState(false);
    const detail = view.state === 'detail' ? view.data : null;
    const list = view.state === 'list' ? view.data : null;
    const title = homeworkTitle(courseName, homework['name']);
    const repositoryClassName = `${styles.historyFieldValue} ${styles.historyRepository}`;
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
                className={`${styles.draft} ${styles.homeworkHistoryDialog}`}
                aria-labelledby={`history-${courseId}`}
                onClose={() => {
                    if (!modal.current?.open) clear();
                }}
            >
                <div className={styles.draftTitle}>
                    <strong id={`history-${courseId}`} className={styles.homeworkHistoryTitle}>
                        <span className={styles.homeworkTitleCourse}>{title.courseName}</span>
                        <span className={styles.homeworkTitleAssignment}>{title.assignmentName}</span>
                    </strong>
                    <button type="button" aria-label="关闭" onClick={() => modal.current?.close()}>
                        ×
                    </button>
                </div>
                <div className={styles.draftBody} aria-busy={view.state === 'loading'}>
                    {view.state === 'loading' && <p role="status">正在读取…</p>}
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
                            <div className={styles.historyRecordMeta}>
                                <span className={styles.historyRecordType}>
                                    {detail.id === homework.submissionId ? '当前申请' : '历史申请'}
                                </span>
                                <div className={styles.historyFact}>
                                    <span className={styles.historyFieldLabel}>提交时间</span>
                                    <time className={styles.historyFieldValue} dateTime={detail.submittedAt}>
                                        {dateTime.format(new Date(detail.submittedAt))}（上海时间）
                                    </time>
                                </div>
                            </div>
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
                            {(detail.ppt || detail.repoUrl || detail.video) && (
                                <section className={styles.historyMaterials} aria-label="提交材料">
                                    <h3 className={styles.historyGroupTitle}>提交材料</h3>
                                    {detail.ppt && (
                                        <div className={styles.historyRow}>
                                            <div className={styles.historyMaterialValue}>
                                                <span className={styles.historyFieldLabel}>汇报文件</span>
                                                <strong className={styles.historyFieldValue}>
                                                    {detail.ppt.fileName}
                                                </strong>
                                            </div>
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
                                            <div className={styles.historyMaterialValue}>
                                                <span className={styles.historyFieldLabel}>代码仓库</span>
                                                <strong
                                                    className={repositoryClassName}
                                                >
                                                    {detail.repoUrl}
                                                </strong>
                                            </div>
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
                                            <div className={styles.historyMaterialValue}>
                                                <span className={styles.historyFieldLabel}>演示视频</span>
                                                <strong className={styles.historyFieldValue}>
                                                    {detail.video.fileName}
                                                </strong>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={downloading || !detail.video.downloadUrl}
                                                onClick={() => void download('video')}
                                            >
                                                {detail.video.downloadUrl ? '下载演示视频' : '暂不可下载'}
                                            </button>
                                        </div>
                                    )}
                                </section>
                            )}
                            {downloadFailed && (
                                <>
                                    <p role="alert">文件暂不可下载，请刷新本轮材料后重试。</p>
                                    <button type="button" onClick={() => load(target)}>
                                        刷新本轮材料
                                    </button>
                                </>
                            )}
                            {detail.reviewComment && (
                                <section className={styles.historyInfoGroup} aria-label="材料审核意见">
                                    <h3 className={styles.historyGroupTitle}>材料审核意见</h3>
                                    <p className={styles.historyComment}>{detail.reviewComment}</p>
                                </section>
                            )}
                            {detail.batch && (
                                <section className={styles.historyInfoGroup} aria-label="汇报安排">
                                    <h3 className={styles.historyGroupTitle}>汇报安排</h3>
                                    <dl className={styles.historyFacts}>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>汇报批次</dt>
                                            <dd className={styles.historyFieldValue}>{detail.batch.batchName}</dd>
                                        </div>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>汇报时间</dt>
                                            <dd className={styles.historyFieldValue}>
                                                {reportTime(detail.batch.date, detail.batch.period)}
                                            </dd>
                                        </div>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>评审助教</dt>
                                            <dd className={styles.historyFieldValue}>
                                                {detail.batch.assistantName ?? '评审待安排'}
                                            </dd>
                                        </div>
                                    </dl>
                                </section>
                            )}
                            {detail.report && (
                                <section className={styles.historyInfoGroup} aria-label="现场评审结果">
                                    <h3 className={styles.historyGroupTitle}>现场评审</h3>
                                    <dl className={styles.historyFacts}>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>评审助教</dt>
                                            <dd className={styles.historyFieldValue}>
                                                {detail.report.reviewerName ?? '待核对'}
                                            </dd>
                                        </div>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>评审时间</dt>
                                            <dd className={styles.historyFieldValue}>
                                                {dateTime.format(new Date(detail.report.completedAt))}（上海时间）
                                            </dd>
                                        </div>
                                        <div className={styles.historyFact}>
                                            <dt className={styles.historyFieldLabel}>评审结论</dt>
                                            <dd
                                                className={styles.historyResult}
                                                data-result={detail.report.result === 'pass' ? 'pass' : 'other'}
                                            >
                                                {detail.report.result === 'pass'
                                                    ? '通过'
                                                    : `未通过：${detail.report.reason || '原记录未填写，待核对'}`}
                                            </dd>
                                        </div>
                                    </dl>
                                </section>
                            )}
                            {detail.score && (
                                <section className={styles.historyInfoGroup} aria-label="现场成绩">
                                    <h3 className={styles.historyGroupTitle}>现场成绩</h3>
                                    <p className={styles.historyScore}>
                                        {detail.score.total} / {detail.score.maxTotal}
                                    </p>
                                    <ul>
                                        {detail.score.dimensions.map((dimension) => (
                                            <li key={dimension.position}>
                                                第 {dimension.position} 项：{dimension.score} / {dimension.maxScore}
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                        </>
                    )}
                    {list && (
                        <>
                            {!list.items.length && <p>暂无已提交的申请。</p>}
                            {list.items.map((item) => (
                                <div className={styles.historyRow} key={item.id}>
                                    <div className={styles.historyMaterialValue}>
                                        <strong className={styles.historyFieldValue}>
                                            {homeworkTitle(courseName, item.assignmentName).assignmentName}
                                        </strong>
                                        <time className={styles.historyFieldLabel} dateTime={item.submittedAt}>
                                            {dateTime.format(new Date(item.submittedAt))}（上海时间）
                                        </time>
                                    </div>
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
