'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
    applyCertification,
    readMyHomeworkSubmission,
    type Eligibility,
    type EligibilityLevel,
    type Homework,
    type HomeworkDetailReport,
    type MyApplications,
    type MyCertificates,
    type Progress,
} from '../../api/generated';
import { reportStage } from '../learning/report-stage';
import styles from './level.module.css';

type PanelProps = {
    eligibility?: Eligibility;
    applications?: MyApplications;
    certificates?: MyCertificates;
    progress?: Progress;
    retry: () => Promise<void>;
};
const statusLabels = {
    pendingMinister: '待部长初审',
    pendingAdmin: '待后台终审',
    granted: '已认定',
    rejected: '未通过',
    unknown: '申请状态待核对',
};
const pendingLevels = [
    { id: 'basic', name: '初阶' },
    { id: 'mid', name: '中阶' },
    { id: 'high', name: '高阶' },
    { id: 'top', name: '卓越' },
] as const;
const chapterNumerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const reviewDateTime = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'short',
});
const levelSelectionListeners = new Map<string, Set<() => void>>();
const levelSelectionFallback = new Map<string, EligibilityLevel['id']>();

function readLevelSelection(accountId: string): EligibilityLevel['id'] {
    try {
        const stored = sessionStorage.getItem(`training.selected-level:${accountId}`);
        if (stored === 'basic' || stored === 'mid' || stored === 'high' || stored === 'top') return stored;
    } catch {
        return levelSelectionFallback.get(accountId) ?? 'basic';
    }
    return levelSelectionFallback.get(accountId) ?? 'basic';
}

function subscribeLevelSelection(accountId: string, listener: () => void) {
    const listeners = levelSelectionListeners.get(accountId) ?? new Set();
    listeners.add(listener);
    levelSelectionListeners.set(accountId, listeners);
    return () => {
        listeners.delete(listener);
        if (!listeners.size) levelSelectionListeners.delete(accountId);
    };
}

function saveLevelSelection(accountId: string, level: EligibilityLevel['id']) {
    levelSelectionFallback.set(accountId, level);
    try {
        sessionStorage.setItem(`training.selected-level:${accountId}`, level);
    } catch {}
    levelSelectionListeners.get(accountId)?.forEach((listener) => listener());
}

/** 申请状态独立于当前课程完成情况，未知或重复记录保留待核对。 */
function applicationStatus(applications: MyApplications | undefined, level: EligibilityLevel) {
    if (!applications?.available) return undefined;
    const records = applications.items.filter((item) => item.level === level.id);
    return records.length > 1 ? 'unknown' : records[0]?.status;
}

/** 四阶卡片沿用原型口径：已认定或待认定优先，其余显示阶段进度，零进度显示未开始。 */
function levelBadge(level: EligibilityLevel, applications: MyApplications | undefined, progress: Progress | undefined) {
    if (applicationStatus(applications, level) === 'granted') return '已认定';
    if (level.qualified === true) return '待认定';
    const percent = progress?.levels.find((item) => item.id === level.id)?.progressPercent;
    if (percent === undefined) return '待核对';
    return percent > 0 ? `${percent}%` : '未开始';
}

/** 用同一份办理记录标记当前步骤，申请后的课程变化保留在逐课明细中。 */
function CertificationSteps({ level, applications }: { level: EligibilityLevel; applications?: MyApplications }) {
    const status = applicationStatus(applications, level);
    const uncertain = !applications?.available || status === 'unknown' || (!status && level.qualified === null);
    const step = uncertain
        ? 0
        : status === 'granted'
          ? 3
          : status === 'rejected'
            ? 1
            : status || level.qualified
              ? 2
              : 1;
    return (
        <ol className={styles.steps} aria-label="认定流程">
            <li aria-current={step === 1 ? 'step' : undefined} data-done={step > 1}>
                学习进度推进
            </li>
            <li aria-current={step === 2 ? 'step' : undefined} data-done={step > 2}>
                达到资格
            </li>
            <li aria-current={step === 3 ? 'step' : undefined}>完成认定</li>
        </ol>
    );
}

/** 只显示所选等级同版的要求及来源，暂定文字不作为额外申请条件。 */
function Guide({ level }: { level: EligibilityLevel }) {
    const guide = level.guide;
    const showMetrics = !!guide?.metrics.length || level.id === 'mid' || level.id === 'top';
    return (
        <section className={styles.guide} aria-label="工程师等级认定要求及出处">
            {showMetrics && (
                <>
                    <h3>关键验收指标</h3>
                    {guide?.metrics.length ? (
                        <dl>
                            {guide.metrics.map((item, index) => (
                                <div key={index}>
                                    <dt>{item.name}</dt>
                                    <dd>{item.description}</dd>
                                </div>
                            ))}
                        </dl>
                    ) : (
                        <p>暂无</p>
                    )}
                </>
            )}
            <h3>认定要求</h3>
            {guide ? (
                <>
                    {guide.provisional && <p>认定要求待细化，以下内容供参考。</p>}
                    <ol>
                        {guide.requirements.map((text, index) => (
                            <li key={index}>{text}</li>
                        ))}
                    </ol>
                    <p>出处：{guide.source}</p>
                </>
            ) : (
                <p>暂无</p>
            )}
        </section>
    );
}

/** 按当前认定和签发记录同时核实证面，避免跨等级拼接或将初审视作签发。 */
function CertificatePanel({
    level,
    applications,
    certificates,
    retry,
}: Pick<PanelProps, 'applications' | 'certificates' | 'retry'> & { level: EligibilityLevel }) {
    const records = applications?.items.filter((item) => item.level === level.id) ?? [];
    const active = records[0];
    if (!applications?.available || records.length > 1 || active?.status === 'unknown') return <>认定状态待核对</>;
    if (active?.status === 'rejected') {
        return (
            <>
                本次申请未通过
                {active.rejectionReason ? (
                    <small>原因：{active.rejectionReason}</small>
                ) : (
                    <small>可按最新条件重新提交</small>
                )}
            </>
        );
    }
    if (active?.status !== 'granted') {
        if (active)
            return (
                <>
                    等待认定后发证<small>{statusLabels[active.status]}</small>
                </>
            );
        if (level.qualified === null) return <>暂无</>;
        if (!level.qualified)
            return (
                <>
                    待达标
                    <small>
                        完成{level.name}全部 {level.courses.length} 门课后核对资格
                    </small>
                </>
            );
        return (
            <>
                课程已达标<small>{level.applicationScope ? '等待认定后发证' : '该等级本期仅供查看'}</small>
            </>
        );
    }
    if (!certificates || certificates.accountId !== applications.accountId) {
        return (
            <>
                证书读取失败<button onClick={retry}>重新读取证书</button>
            </>
        );
    }
    if (!certificates.available) return <>证书查询尚未接入</>;
    const matches = certificates.items.filter((item) => item.level === level.id || item.applicationId === active.id);
    if (!matches.length) return <>已认定，暂无证书</>;
    const issued = matches[0];
    if (matches.length !== 1 || issued.applicationId !== active.id || issued.level !== level.id)
        return <>证书记录待核对</>;
    return (
        <div className={styles.issued}>
            <span aria-hidden="true">证</span>
            <strong>{issued.title}</strong>
            <p>
                {issued.holderName}  <time dateTime={issued.issuedOn}>{issued.issuedOn}</time>
            </p>
            {issued.number && <small>证书号 {issued.number}</small>}
        </div>
    );
}

/**
 * 对已有正式现场结论的课程展示与申请弹窗同一组评审事实。
 * @param props 本人学习进度中的课程大作业摘要及提交编号。
 * @returns 未出结论时仍展示阶段说明；已出结论时展示评审助教、评审时间和评审结论。
 */
function FinalHomeworkReview({ homework }: { homework: Homework }) {
    const [report, setReport] = useState<HomeworkDetailReport | null | undefined>(
        homework.submissionId ? undefined : null
    );

    useEffect(() => {
        const submissionId = homework.submissionId;
        if (!submissionId) return;
        const controller = new AbortController();
        void readMyHomeworkSubmission({
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            cache: 'no-store',
            signal: controller.signal,
            path: { submission_id: submissionId },
        })
            .then((result) => {
                if (controller.signal.aborted) return;
                const detail = result.data;
                if (!detail || detail.id !== submissionId || detail.accountId !== homework.accountId) {
                    setReport(null);
                    return;
                }
                setReport(detail.report ?? null);
            })
            .catch(() => {
                if (!controller.signal.aborted) setReport(null);
            });
        return () => controller.abort();
    }, [homework.accountId, homework.submissionId]);

    const passed = report ? report.result === 'pass' : homework.reportPassed;
    const conclusion = report
        ? report.result === 'pass'
            ? '通过'
            : `未通过：${report.reason || '原记录未填写，待核对'}`
        : homework.reportPassed
          ? '通过'
          : `未通过：${homework.reportRejection?.reason || '原记录未填写，待核对'}`;
    const loading = report === undefined;

    return (
        <div className={styles.reviewSummary} aria-label="现场评审" aria-busy={loading}>
            <h3>现场评审</h3>
            <dl>
                <div className={styles.reviewFact}>
                    <dt>评审助教</dt>
                    <dd>{loading ? '读取中…' : (report?.reviewerName ?? '待核对')}</dd>
                </div>
                <div className={styles.reviewFact}>
                    <dt>评审时间</dt>
                    <dd>
                        {report ? (
                            <time dateTime={report.completedAt}>
                                {reviewDateTime.format(new Date(report.completedAt))}
                            </time>
                        ) : loading ? (
                            '读取中…'
                        ) : (
                            '待核对'
                        )}
                    </dd>
                </div>
                <div className={styles.reviewFact}>
                    <dt>评审结论</dt>
                    <dd className={styles.reviewResult} data-result={passed ? 'pass' : 'other'}>
                        {conclusion}
                    </dd>
                </div>
            </dl>
        </div>
    );
}

/**
 * 对已有正式现场结论的课程展示与申请弹窗同一组评审事实。
 * @param props 本人学习进度中的课程大作业摘要及提交编号。
 * @returns 未出结论时仍展示阶段说明；已出结论时展示评审助教、评审时间和评审结论。
 */
function HomeworkReviewStatus({ homework }: { homework: Homework }) {
    if (!homework.reportPassed && !homework.reportRejection) {
        return <span className={styles.homework}>大作业  {reportStage(homework).label}</span>;
    }
    return <FinalHomeworkReview key={homework.submissionId ?? 'final-report'} homework={homework} />;
}

/**
 * 从本人在读版本切换四档条件，学习记录仅用于补充进度和汇报详情。
 * @param props 同一账号的等级与学习快照，读取失败时可重试。
 */
export default function LevelPanel({ eligibility, applications, certificates, progress, retry }: PanelProps) {
    const applicantId = eligibility?.accountId ?? '';
    const selected = useSyncExternalStore(
        (listener) => subscribeLevelSelection(applicantId, listener),
        (): EligibilityLevel['id'] => (applicantId ? readLevelSelection(applicantId) : 'basic'),
        (): EligibilityLevel['id'] => 'basic'
    );
    const [sending, setSending] = useState(false);
    const [notice, setNotice] = useState('');
    const busy = useRef(false);
    const gaps = useRef<HTMLDialogElement>(null);
    const current = eligibility?.levels.find((level) => level.id === selected);
    if (!current || !eligibility || eligibility.levels.length !== 4) {
        return (
            <div className={styles.panel} aria-busy={!eligibility}>
                <p role="status">
                    {eligibility ? '等级条件不完整。' : '正在读取等级信息…'}{' '}
                    <button type="button" onClick={() => void retry()}>
                        重新读取
                    </button>
                </p>
                <section className={styles.card}>
                    <h2>四阶阶梯</h2>
                    <div role="group" aria-label="查看等级条件" className={styles.switches}>
                        {pendingLevels.map((level) => (
                            <button key={level.id} aria-label={level.name} disabled>
                                {level.name}
                                <span>待连接</span>
                            </button>
                        ))}
                    </div>
                    <ol className={styles.steps} aria-label="认定流程">
                        <li>学习进度推进</li>
                        <li>达到资格</li>
                        <li>完成认定</li>
                    </ol>
                </section>
                <div className={styles.columns}>
                    <section className={styles.card}>
                        <h2>认定条件</h2>
                        <p>—</p>
                        <button className={styles.apply} disabled>
                            提交工程师等级认定申请
                        </button>
                        <section className={styles.guide} aria-label="工程师等级认定要求及出处">
                            <h3>认定要求</h3>
                            <p>—</p>
                        </section>
                    </section>
                    <section className={styles.card} aria-label="我的证书">
                        <h2>我的证书</h2>
                        <div className={styles.certificate}>—</div>
                    </section>
                </div>
                <section className={styles.card}>
                    <h2>课程进度明细</h2>
                    <p>—</p>
                </section>
            </div>
        );
    }
    const catalogue = new Map(progress?.levels.flatMap((level) => level.courses).map((course) => [course.id, course]));
    const done = current.courses.filter((course) => course.completed === true).length;
    const records = applications?.items.filter((item) => item.level === selected) ?? [];
    const existing = applicationStatus(applications, current);
    const isPendingApproval = existing === 'pendingMinister' || existing === 'pendingAdmin';
    const buttonLabel = existing ? statusLabels[existing] : '提交工程师等级认定申请';
    const applicant = eligibility.accountId;

    async function submit() {
        if (
            busy.current ||
            !applications?.available ||
            applications.accountId !== applicant ||
            (records.length && existing !== 'rejected')
        )
            return;
        if (current?.qualified !== true) return gaps.current?.showModal();
        busy.current = true;
        setSending(true);
        setNotice('');
        try {
            const result = await applyCertification({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                cache: 'no-store',
                body: { accountId: applicant, level: selected, requestKey: crypto.randomUUID() },
            });
            if (result.data) setNotice('申请已提交。');
            else if (result.response?.status === 409) setNotice('申请或课程条件已变化，请核对当前状态。');
            else setNotice('未收到成功回执，请核对当前申请状态。');
        } catch {
            setNotice('未收到成功回执，请核对当前申请状态。');
        } finally {
            await retry();
            busy.current = false;
            setSending(false);
        }
    }

    return (
        <div className={styles.panel}>
            <section className={styles.card}>
                <h2>四阶阶梯</h2>
                <div role="group" aria-label="查看等级条件" className={styles.switches}>
                    {eligibility.levels.map((level) => (
                        <button
                            key={level.id}
                            aria-label={level.name}
                            aria-pressed={level.id === current.id}
                            disabled={sending}
                            onClick={() => {
                                setNotice('');
                                saveLevelSelection(applicant, level.id);
                            }}
                        >
                            {level.name}
                            <span>{levelBadge(level, applications, progress)}</span>
                        </button>
                    ))}
                </div>
                <CertificationSteps level={current} applications={applications} />
            </section>
            <div className={styles.columns}>
                <section className={styles.card}>
                    <h2>
                        {current.name}认定条件{' '}
                        {!!current.courses.length && (
                            <small>
                                已完成 {done}/{current.courses.length} 门课
                            </small>
                        )}
                    </h2>
                    {!current.courses.length ? (
                        <p>暂无</p>
                    ) : (
                        current.courses.map((course) => (
                            <div key={course.id} className={styles.row}>
                                <span aria-hidden="true" className={styles.mark} data-done={course.completed === true}>
                                    {course.completed === null ? '?' : course.completed ? '✓' : ''}
                                </span>
                                <strong>{course.name || '课程名称待核对'}</strong>
                                <span>
                                    {course.completed === null ? '待核对' : course.completed ? '已完成' : '未完成'}
                                </span>
                            </div>
                        ))
                    )}
                    {!current.applicationScope ? (
                        <p>该等级本期仅供查看。</p>
                    ) : (
                        <>
                            {!applications ? (
                                <p role="alert">
                                    申请状态读取失败。 <button onClick={retry}>重新读取</button>
                                </p>
                            ) : (
                                !applications.available && <p>申请服务尚未接入。</p>
                            )}
                            <button
                                className={styles.apply}
                                data-pending={isPendingApproval}
                                disabled={
                                    sending ||
                                    !applications?.available ||
                                    applications.accountId !== applicant ||
                                    !!(existing && existing !== 'rejected')
                                }
                                onClick={submit}
                            >
                                {sending ? '正在核对申请…' : existing === 'rejected' ? '重新提交认定申请' : buttonLabel}
                            </button>
                        </>
                    )}
                    {existing === 'rejected' && (
                        <p role="status">
                            {current.qualified === true
                                ? '申请未通过，可按当前条件重新提交。'
                                : '申请未通过；请先重新满足课程条件后再提交。'}
                        </p>
                    )}
                    {notice && <p role="status">{notice}</p>}
                    <Guide level={current} />
                </section>
                <section className={styles.card} aria-label="我的证书">
                    <h2>我的证书</h2>
                    <div className={styles.certificate}>
                        <CertificatePanel
                            level={current}
                            applications={applications}
                            certificates={certificates}
                            retry={retry}
                        />
                    </div>
                </section>
            </div>
            {!!current.courses.length && (
                <section className={styles.card}>
                    <h2>课程进度明细</h2>
                    {!progress && (
                        <p role="alert">
                            进度读取失败。 <button onClick={retry}>重新读取</button>
                        </p>
                    )}
                    {progress &&
                        current.courses.map((item) => {
                            const course = catalogue.get(item.id);
                            const name = item.name || course?.name || '课程名称待核对';
                            if (!course) return <p key={item.id}>{name}  暂无本人学习记录</p>;
                            const chapters = course.chapters.map((chapter, index) => {
                                const required = chapter.totalRequiredTasks > 0;
                                return {
                                    ...chapter,
                                    required,
                                    label: `第${chapterNumerals[index] ?? index + 1}章`,
                                    percent: required ? Math.min(100, Math.max(0, chapter.progressPercent)) : 0,
                                };
                            });
                            return (
                                <article key={item.id} className={styles.detail}>
                                    <div className={styles.row}>
                                        <Link href={{ pathname: '/learning', query: { courseId: item.id } }}>
                                            {name}
                                        </Link>
                                        {course.ta && <span>助教 {course.ta}</span>}
                                        {!chapters.length && (
                                            <b className={styles.rowPercent}>{course.progressPercent}%</b>
                                        )}
                                        {course.homework && (
                                            <HomeworkReviewStatus homework={course.homework} />
                                        )}
                                    </div>
                                    {!!chapters.length && (
                                        <div className={styles.chapterOverview}>
                                            <div className={styles.chapterHeading}>
                                                <span>章节进度</span>
                                                <b>{course.progressPercent}%</b>
                                                <span>共 {chapters.length} 章</span>
                                            </div>
                                            <ol
                                                className={styles.chapterBlocks}
                                                aria-label={`${name}章节必做任务进度，共 ${chapters.length} 章`}
                                            >
                                                {chapters.map((chapter) => (
                                                    <li key={chapter.id}>
                                                        <span
                                                            className={styles.chapterBlock}
                                                            role="progressbar"
                                                            aria-label={chapter.label}
                                                            aria-valuemin={chapter.required ? 0 : undefined}
                                                            aria-valuemax={chapter.required ? 100 : undefined}
                                                            aria-valuenow={
                                                                chapter.required ? chapter.percent : undefined
                                                            }
                                                            aria-valuetext={
                                                                chapter.required
                                                                    ? `必做任务进度 ${chapter.percent}%`
                                                                    : '无必做任务'
                                                            }
                                                        >
                                                            <span className={styles.chapterLabel} aria-hidden="true">
                                                                {chapter.label}
                                                            </span>
                                                            <span
                                                                className={styles.chapterFill}
                                                                style={{
                                                                    clipPath: `inset(0 ${100 - chapter.percent}% 0 0)`,
                                                                }}
                                                                aria-hidden="true"
                                                            >
                                                                <span>{chapter.label}</span>
                                                            </span>
                                                        </span>
                                                    </li>
                                                ))}
                                            </ol>
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                </section>
            )}
            {current.applicationScope && current.qualified !== true && applications?.available && !existing && (
                <dialog className={styles.gaps} ref={gaps} aria-labelledby="gap-title">
                    <h2 id="gap-title">{current.name}课程条件尚未满足</h2>
                    {!current.courses.length && <p>暂无</p>}
                    {current.courses
                        .filter((item) => item.completed !== true)
                        .map((item) => {
                            const course = catalogue.get(item.id);
                            return (
                                <div key={item.id}>
                                    <strong>
                                        {item.name || '课程名称待核对'}  
                                        {item.completed === false ? '未完成' : '待核对'}
                                    </strong>
                                    {course ? (
                                        <>
                                            <p>任务进度 {course.progressPercent}%</p>
                                            {course.homework ? (
                                                <HomeworkReviewStatus homework={course.homework} />
                                            ) : (
                                                <p>暂无汇报信息</p>
                                            )}
                                        </>
                                    ) : (
                                        <p>暂无进度 暂无汇报信息</p>
                                    )}
                                </div>
                            );
                        })}
                    <button onClick={() => gaps.current?.close()}>知道了</button>
                </dialog>
            )}
        </div>
    );
}
