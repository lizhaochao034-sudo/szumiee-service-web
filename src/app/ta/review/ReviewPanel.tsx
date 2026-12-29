'use client';

/** 按申请切换当轮材料，办理完成后从服务端重取待审人数和列表。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
    accessReviewMaterial,
    evaluatePresentation,
    readReviewDetail,
    readReviewQueue,
    reviewHomework,
    scoreHomework,
    type ReviewDetail,
    type ReviewItem,
    type ReviewQueue,
    type ScoreConfirmation,
} from '../../../api/generated';
import ReportSteps from '../../learning/ReportSteps';
import { downloadMaterial } from '../../learning/download-material';
import ScorePreview from './ScorePreview';
import FilterMenu from '../FilterMenu';
import styles from './review.module.css';
import { reportTime } from '../../report-period';

const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;
const date = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
});
const pageSize = 20;
type PanelProps = { reviewerId?: string; onsite: boolean; onCount?: (count?: number) => void };

/** 核对刷新后的队列身份、状态和分页数据，再允许打开申请详情。 */
function validQueuePage(data: ReviewQueue, reviewerId: string, status: ReviewItem['status']) {
    return (
        data.reviewerId === reviewerId &&
        Number.isSafeInteger(data.allStudentCount) &&
        Number.isSafeInteger(data.studentCount) &&
        Number.isSafeInteger(data.total) &&
        data.allStudentCount >= 0 &&
        data.studentCount >= 0 &&
        data.studentCount <= data.allStudentCount &&
        data.total >= data.items.length &&
        data.items.length <= pageSize &&
        Array.isArray(data.courses) &&
        data.courses.every((course) => course?.id?.trim() && course.name?.trim()) &&
        new Set(data.items.map((item) => item?.submissionId)).size === data.items.length &&
        data.items.every(
            (item) =>
                item?.submissionId?.trim() &&
                item.studentId?.trim() &&
                item.studentName?.trim() &&
                item.courseId?.trim() &&
                item.courseName?.trim() &&
                item.assignmentName?.trim() &&
                item.status === status &&
                Number.isFinite(Date.parse(item.submittedAt)) &&
                (item.date == null || Number.isFinite(Date.parse(item.date)))
        )
    );
}

/** 同一学员的不同课程分别展示，人数以服务端按账号去重的结果为准。 */
export default function ReviewPanel({ reviewerId, onsite, onCount }: PanelProps) {
    const router = useRouter();
    const title = onsite ? '待汇报队列' : '待审核队列';
    const [filter, setFilter] = useState({ courseId: '', page: 1 });
    const [queue, setQueue] = useState<ReviewQueue>();
    const [selected, setSelected] = useState('');
    const [notice, setNotice] = useState('');
    const [failed, setFailed] = useState(false);
    const [writing, setWriting] = useState(false);
    const requestedSubmission = useRef<string | null>(null);
    const active = queue?.items.find((item) => item.submissionId === selected);

    function refresh(message = '', courseId = filter.courseId, page = 1) {
        setQueue(undefined);
        setFailed(false);
        setNotice(message);
        setWriting(false);
        setFilter({ courseId, page });
        onCount?.(undefined);
    }

    useEffect(() => {
        requestedSubmission.current = new URLSearchParams(window.location.search).get('submissionId');
    }, []);

    useEffect(() => {
        const reviewer = reviewerId ?? '';
        if (!reviewer) return;
        const controller = new AbortController();
        const { courseId, page } = filter;
        async function load() {
            const result = await readReviewQueue({
                ...options,
                signal: controller.signal,
                query: { status: onsite ? 'scheduled' : 'review', courseId: courseId || undefined, page, pageSize },
            });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403 || (result.data && result.data.reviewerId !== reviewer)) {
                return router.replace('/today');
            }
            if (!result.data) return setFailed(true);
            const data = result.data;
            if (!validQueuePage(data, reviewer, onsite ? 'scheduled' : 'review')) return setFailed(true);
            if (courseId && !data.courses.some((course) => course.id === courseId)) {
                return setFilter({ courseId: '', page: 1 });
            }
            if (page > 1 && !data.items.length) return setFilter({ courseId, page: 1 });
            setQueue(data);
            const requested = requestedSubmission.current;
            setSelected(
                requested && data.items.some((item) => item.submissionId === requested)
                    ? requested
                    : (data.items[0]?.submissionId ?? '')
            );
            requestedSubmission.current = null;
            onCount?.(data.allStudentCount);
        }
        void load();
        return () => controller.abort();
    }, [filter, reviewerId, onCount, router, onsite]);

    return (
        <>
            {notice && (
                <p role="status" className={styles.notice}>
                    {notice}
                </p>
            )}
            <div className={styles.layout}>
                <section className={styles.queue} aria-label={title}>
                    <div className={styles.line}>
                        <div className={styles.queueTitle}>
                            <h2>{title}</h2>
                        </div>
                        <FilterMenu
                            label="按课程筛选"
                            value={filter.courseId}
                            disabled={!queue || writing}
                            onChange={(value) => refresh('', value)}
                            options={[
                                { value: '', label: '全部课程' },
                                ...(queue?.courses.map((course) => ({ value: course.id, label: course.name })) ?? []),
                            ]}
                        />
                    </div>
                    {failed ? (
                        <p role="alert">
                            暂时无法读取队列。<button onClick={() => refresh()}>重新读取</button>
                        </p>
                    ) : !queue ? (
                        <p role="status">正在读取队列…</p>
                    ) : (
                        <>
                            {queue.items.map((item) => (
                                <button
                                    key={item.submissionId}
                                    className={styles.person}
                                    aria-pressed={selected === item.submissionId}
                                    disabled={writing}
                                    onClick={() => {
                                        setSelected(item.submissionId);
                                        setNotice('');
                                    }}
                                >
                                    <b>{item.studentName}</b>
                                    <time>
                                        {onsite
                                            ? reportTime(item.date, item.period)
                                            : date.format(new Date(item.submittedAt))}
                                    </time>
                                    <span>{item.courseName}</span>
                                    <em className={styles.personStatus}>{onsite ? '待评价' : '待审核'}</em>
                                </button>
                            ))}
                            {!queue.total ? (
                                <p
                                    className={styles.queueDash}
                                    aria-label={onsite ? '暂无待汇报的学员' : '暂无待审核材料'}
                                >
                                    —
                                </p>
                            ) : (
                                !onsite && <p>{`共 ${queue.studentCount} 人待审核材料`}</p>
                            )}
                            {queue.total > pageSize && (
                                <div className={styles.line}>
                                    <button
                                        disabled={writing || filter.page === 1}
                                        onClick={() => refresh('', filter.courseId, filter.page - 1)}
                                    >
                                        上一页
                                    </button>
                                    <span>第 {filter.page} 页</span>
                                    <button
                                        disabled={writing || filter.page * pageSize >= queue.total}
                                        onClick={() => refresh('', filter.courseId, filter.page + 1)}
                                    >
                                        下一页
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </section>
                {active && reviewerId && (
                    <Application
                        key={active.submissionId}
                        item={active}
                        reviewerId={reviewerId}
                        onRefresh={refresh}
                        setWriting={setWriting}
                    />
                )}
                {!active && <ReviewPlaceholder onsite={onsite} />}
            </div>
        </>
    );
}

/** 无待办时保留原型的两栏详情骨架，不展示或暗示任何真实申请与办理权限。 */
function ReviewPlaceholder({ onsite }: { onsite: boolean }) {
    return (
        <section className={styles.detail} aria-label="当次申请">
            <div className={styles.line}>
                <h2>— · —</h2>
                <span className={styles.tag}>{onsite ? '待评价' : '待审核'}</span>
            </div>
            <p>{onsite ? '汇报时间 —' : '提交材料 · —'}</p>
            <article className={styles.steps}>
                <h3>汇报流程</h3>
                <ReportSteps />
            </article>
            {onsite ? (
                <>
                    <article>
                        <h3>评分细则</h3>
                        <p>暂无</p>
                    </article>
                    <article>
                        <h3>答辩记录</h3>
                        <p>暂无</p>
                    </article>
                </>
            ) : (
                <article>
                    <h3>汇报材料</h3>
                    {[
                        ['大作业报告', '下载'],
                        ['代码仓库', '打开'],
                        ['演示视频', '下载'],
                    ].map(([title, action]) => (
                        <div className={styles.material} key={title}>
                            <b>{title}</b>
                            <span>—</span>
                            <button type="button" disabled>
                                {action}
                            </button>
                        </div>
                    ))}
                </article>
            )}
            {!onsite && (
                <article>
                    <h3>审核意见</h3>
                    <p>暂无</p>
                </article>
            )}
            <div className={styles.actions}>
                <button type="button" disabled>
                    不通过
                </button>
                <button type="button" disabled>
                    通过
                </button>
            </div>
        </section>
    );
}

type ApplicationProps = {
    item: ReviewItem;
    reviewerId: string;
    onRefresh: (message: string) => void;
    setWriting: (writing: boolean) => void;
};

/** 办理当次申请的材料审核或现场评分，切换申请时不保留未提交的意见。 */
function Application({ item, reviewerId, onRefresh, setWriting }: ApplicationProps) {
    const router = useRouter();
    const [detail, setDetail] = useState<ReviewDetail>();
    const [comment, setComment] = useState('');
    const [commentMissing, setCommentMissing] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const commentInput = useRef<HTMLTextAreaElement>(null);
    const request = useRef<AbortController | null>(null);
    const id = item.submissionId;
    const onsite = item.status === 'scheduled';

    useEffect(() => {
        const controller = new AbortController();
        request.current = controller;
        async function load() {
            const result = await readReviewDetail({
                ...options,
                signal: controller.signal,
                path: { id },
                query: { reviewerId, status: item.status },
            });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (item.status === 'scheduled' && result.response?.status === 409) {
                return setError(result.error?.detail ?? '评分细则异常，请核对作业模板。');
            }
            if (result.data?.submissionId === id && result.data.reviewerId === reviewerId) setDetail(result.data);
            else setError('申请已变化或暂时无法读取，请重试。');
        }
        void load();
        return () => controller.abort();
    }, [id, reviewerId, router, item.status]);

    function handleStatus(status?: number) {
        if (status === 401 || status === 403) {
            setDetail(undefined);
            router.replace(status === 401 ? '/login' : '/today');
            return true;
        }
        return false;
    }

    async function open(kind: 'ppt' | 'video' | 'repo') {
        const signal = request.current?.signal;
        if (busy || !signal || signal.aborted) return;
        setBusy(true);
        setError('');
        const tab = kind === 'repo' ? window.open('about:blank', '_blank') : null;
        if (tab) tab.opener = null;
        let opened = false;
        try {
            const result = await accessReviewMaterial({
                ...options,
                signal,
                path: { id, kind },
                query: { reviewerId, status: item.status },
            });
            if (signal.aborted || handleStatus(result.response?.status)) return;
            if (!result.data) throw new Error();
            if (kind === 'repo') {
                if (!tab) return setError('浏览器拦截了新窗口，请允许弹出后重试。');
                if (!/^https?:\/\//i.test(result.data.url)) throw new Error();
                tab.location.replace(result.data.url);
                opened = true;
                return;
            }
            await downloadMaterial(
                result.data.url,
                (kind === 'ppt' ? detail?.pptName : detail?.videoName) || '材料',
                signal
            );
        } catch {
            if (!signal.aborted) setError('材料暂不可用，请重试。');
        } finally {
            if (!opened) tab?.close();
            if (!signal.aborted) setBusy(false);
        }
    }

    /** 确认回包不确定时只回读当场申请，避免自动重发或把移出队列误判为成功。 */
    async function confirmScore(scores: Pick<ScoreConfirmation, 'dimensions' | 'result' | 'comment'>) {
        const signal = request.current?.signal;
        if (busy || !signal || signal.aborted || !detail?.canConfirmScore || !detail.rubricVersion) return;
        setWriting(true);
        setBusy(true);
        setError('');
        const response = await scoreHomework({
            ...options,
            signal,
            path: { id },
            body: { reviewerId, rubricVersion: detail.rubricVersion, ...scores },
        });
        const status = response.response?.status;
        if (signal.aborted || handleStatus(status)) return;
        const expected = scores.result === 'pass' ? 'passed' : 'rejected';
        if (response.data?.submissionId === id && response.data.notified && response.data.status === expected) {
            return onRefresh(`${item.studentName} · ${item.courseName}，评分已锁定，已发送站内通知。`);
        }
        if (status === 422) {
            setError(response.error?.detail ?? '请检查各项分数和答辩记录。');
        } else {
            const current = await readReviewDetail({
                ...options,
                signal,
                path: { id },
                query: { reviewerId, status: 'scheduled' },
            });
            if (signal.aborted || (current.response?.status === 401 && handleStatus(401))) return;
            if (current.data?.submissionId !== id || current.data.reviewerId !== reviewerId) {
                return onRefresh('暂时无法确认评分结果，请核对待汇报队列。');
            }
            setDetail(current.data);
            setError(
                !current.data.canConfirmScore
                    ? '当前只能试填，请稍后重试。'
                    : current.data.rubricVersion !== detail.rubricVersion
                      ? '评分细则已更新，请按新细则重新评分。'
                      : '此申请仍待评分，已保留分数和记录，请核对后重试。'
            );
        }
        setBusy(false);
        setWriting(false);
    }

    /** 无评分细则时保存汇报评价和通过结论；不通过必须先留下原因。 */
    async function decidePresentation(result: 'pass' | 'reject') {
        const signal = request.current?.signal;
        if (busy || !signal || signal.aborted || onsite === false || !detail) return;
        const trimmedComment = comment.trim();
        setError('');
        if (result === 'reject' && !trimmedComment) {
            setCommentMissing(true);
            commentInput.current?.focus();
            return;
        }
        setCommentMissing(false);
        setWriting(true);
        setBusy(true);
        const response = await evaluatePresentation({
            ...options,
            signal,
            path: { id },
            body: { reviewerId, result, comment: trimmedComment || null },
        });
        if (signal.aborted || handleStatus(response.response?.status)) return;
        const expected = result === 'pass' ? 'passed' : 'rejected';
        if (response.data?.submissionId === id && response.data.notified && response.data.status === expected) {
            return onRefresh(
                `${item.studentName} · ${item.courseName}，汇报评价已保存：${result === 'pass' ? '通过' : '不通过'}。`
            );
        }
        const status = response.response?.status;
        if (status === 422) {
            setError(response.error?.detail ?? '请检查汇报评价。');
        } else if (!status || status >= 500 || status === 409) {
            const current = await readReviewDetail({
                ...options,
                signal,
                path: { id },
                query: { reviewerId, status: 'scheduled' },
            });
            if (signal.aborted || handleStatus(current.response?.status)) return;
            if (current.response?.status === 409) {
                return onRefresh(`${item.studentName} · ${item.courseName} 已评价，队列已更新。`);
            }
            if (current.data?.submissionId !== id || current.data.reviewerId !== reviewerId) {
                return onRefresh('暂时无法确认评价结果，请核对待汇报队列。');
            }
            setDetail(current.data);
            setError('此申请仍待评价，已保留本次评价，请核对后重试。');
        } else {
            setError(response.error?.detail ?? '未保存，请检查汇报评价。');
        }
        setBusy(false);
        setWriting(false);
    }

    /** 通过可留空；退回必须先写明原因，校验失败不发送办理请求。 */
    async function decide(result: 'pass' | 'reject') {
        const signal = request.current?.signal;
        if (busy || !signal || signal.aborted || !detail) return;
        const trimmedComment = comment.trim();
        setError('');
        if (result === 'reject' && !trimmedComment) {
            setCommentMissing(true);
            commentInput.current?.focus();
            return;
        }
        setCommentMissing(false);
        setWriting(true);
        setBusy(true);
        const response = await reviewHomework({
            ...options,
            signal,
            path: { id },
            body: { reviewerId, result, comment: trimmedComment || null },
        });
        if (signal.aborted || handleStatus(response.response?.status)) return;
        if (response.data) {
            const action = response.data.status === 'approved' ? '材料已通过，待排期' : '已退回修改';
            return onRefresh(`${item.studentName} · ${item.courseName}，${action}。`);
        }
        const status = response.response?.status;
        if (!status || status >= 500 || status === 409) {
            const current = await readReviewDetail({ ...options, signal, path: { id }, query: { reviewerId } });
            if (signal.aborted || handleStatus(current.response?.status)) return;
            if (current.response?.status === 409) {
                return onRefresh(`${item.studentName} · ${item.courseName} 已办理，队列已更新。`);
            }
            if (current.data?.submissionId !== id || current.data.reviewerId !== reviewerId) {
                return onRefresh('暂时无法确认审核结果，请核对待审队列。');
            }
            setDetail(current.data);
            setError(current.data.passBlocked ?? '此申请仍待审核，已保留本次意见，请核对后重试。');
        } else {
            setError(response.error?.detail ?? '未保存，请检查审核意见。');
        }
        setBusy(false);
        setWriting(false);
    }

    return (
        <section className={styles.detail} aria-label="当次申请">
            <header className={styles.head}>
                <div className={styles.line}>
                    <h2>
                        {item.studentName} · {item.courseName}
                    </h2>
                    <span className={styles.tag}>{onsite ? '待评价' : '待审核'}</span>
                </div>
                <p>
                    {onsite
                        ? `汇报时间 ${reportTime(item.date, item.period)}`
                        : `${item.assignmentName} · 提交材料于 ${date.format(new Date(item.submittedAt))}`}
                </p>
            </header>
            {error && <p role="alert">{error}</p>}
            {!detail && !error && <p role="status">正在读取材料…</p>}
            <article className={styles.steps}>
                <h3>汇报流程</h3>
                <ReportSteps step={detail ? (onsite ? 4 : 2) : undefined} />
            </article>
            <article>
                <h3>汇报材料</h3>
                {(['ppt', 'repo', 'video'] as const).map((kind) => {
                    const [title, value] =
                        kind === 'ppt'
                            ? ['大作业报告', detail?.pptName ?? '']
                            : kind === 'repo'
                              ? ['代码仓库', detail?.repoUrl ?? '']
                              : ['演示视频', detail?.videoName ?? ''];
                    const action = kind === 'repo' ? '打开' : '下载';

                    return (
                        <div key={kind} className={styles.material}>
                            <b>{title}</b>
                            <span>{!detail ? '—' : value || '暂无可用材料'}</span>
                            <button
                                disabled={busy || !detail || !value}
                                aria-label={action + title}
                                onClick={() => void open(kind)}
                            >
                                {action}
                            </button>
                        </div>
                    );
                })}
            </article>
            {onsite ? (
                <>
                    {detail ? (
                        <ScorePreview
                            key={detail.rubricVersion}
                            criteria={detail.criteria ?? []}
                            busy={busy}
                            canConfirm={detail.canConfirmScore && !!detail.rubricVersion}
                            onConfirm={confirmScore}
                        />
                    ) : (
                        <article>
                            <h3>评分细则</h3>
                            <p>暂无</p>
                        </article>
                    )}
                    {(!detail || (detail.criteria?.length ?? 0) === 0) && (
                        <>
                            <article>
                                <div className={styles.opinionTitle}>
                                    <h3>
                                        <label htmlFor="presentation-comment">汇报评价</label>
                                    </h3>
                                    <span id="presentation-comment-hint">通过时选填，不通过时必填</span>
                                </div>
                                <textarea
                                    ref={commentInput}
                                    id="presentation-comment"
                                    rows={3}
                                    maxLength={1000}
                                    placeholder="记录现场答辩情况，或填写不通过的原因"
                                    value={comment}
                                    disabled={busy || !detail}
                                    aria-invalid={commentMissing || undefined}
                                    aria-describedby={
                                        commentMissing
                                            ? 'presentation-comment-hint presentation-comment-error'
                                            : 'presentation-comment-hint'
                                    }
                                    onChange={(event) => {
                                        const value = event.target.value;
                                        setComment(value);
                                        if (value.trim()) setCommentMissing(false);
                                        setError('');
                                    }}
                                />
                                {commentMissing && (
                                    <p id="presentation-comment-error" role="alert">
                                        请填写不通过的原因
                                    </p>
                                )}
                            </article>
                            <div className={styles.actions}>
                                <button disabled={busy || !detail} onClick={() => void decidePresentation('reject')}>
                                    不通过
                                </button>
                                <button disabled={busy || !detail} onClick={() => void decidePresentation('pass')}>
                                    通过
                                </button>
                            </div>
                        </>
                    )}
                </>
            ) : (
                <>
                    <article>
                        <div className={styles.opinionTitle}>
                            <h3>
                                <label htmlFor="review-comment">审核意见</label>
                            </h3>
                            <span id="review-comment-hint">通过时选填，不通过时必填</span>
                        </div>
                        <textarea
                            ref={commentInput}
                            id="review-comment"
                            rows={3}
                            maxLength={500}
                            placeholder="（可选）"
                            value={comment}
                            disabled={busy || !detail}
                            aria-invalid={commentMissing || undefined}
                            aria-describedby={
                                commentMissing ? 'review-comment-hint review-comment-error' : 'review-comment-hint'
                            }
                            onChange={(event) => {
                                const value = event.target.value;
                                setComment(value);
                                if (value.trim()) setCommentMissing(false);
                                setError('');
                            }}
                        />
                        {commentMissing && (
                            <p id="review-comment-error" role="alert">
                                请填写不通过的原因
                            </p>
                        )}
                        {detail?.passBlocked && <p>暂不能通过。{detail.passBlocked}</p>}
                    </article>
                    <div className={styles.actions}>
                        <button disabled={busy || !detail} onClick={() => void decide('reject')}>
                            不通过
                        </button>
                        <button disabled={busy || !detail || !!detail?.passBlocked} onClick={() => void decide('pass')}>
                            通过
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
