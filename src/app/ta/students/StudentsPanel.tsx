/** 助教六列与关注名单共用课程筛选、范围复查和逐课学员抽屉。 */
'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    exportTutorStudents,
    readReviewQueue,
    readTutorAttention,
    readTutorStudent,
    readTutorStudents,
    type ReviewItem,
    type ReviewQueue,
    type RosterMember,
    type StudentRow,
    type TutorAttention,
    type TutorStudent,
    type TutorStudents,
    type WorkbenchReportRow,
} from '../../../api/generated';
import ReminderDialog from './ReminderDialog';
import FilterMenu from '../FilterMenu';
import styles from './students.module.css';
import { reportTime } from '../../report-period';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const columns = ['姓名', '目前阶段', '在学课程', '当前章节', '最后更新时间', '状态'];
const options = { baseUrl, cache: 'no-store' as const };
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
});
type WorkQueues = { review: ReviewQueue; scheduled: ReviewQueue };

function displayTime(value: string | null) {
    return value ? dateFormat.format(new Date(value)) : '—';
}

function validRow(item: StudentRow) {
    return (
        [item?.id, item?.name, item?.phase, item?.studying, item?.chapter].every(
            (value) => typeof value === 'string' && value.trim()
        ) &&
        (item.updatedAt === null || Number.isFinite(Date.parse(item.updatedAt))) &&
        (item.status === null || ['停滞', '偏慢', '正常', '更快'].includes(item.status))
    );
}

/** 核对关注、课程摘要和作业统计，失败时不把缺失数据当作零。 */
function validList(data: TutorStudents | TutorAttention, attention: boolean) {
    if (
        !Array.isArray(data.items) ||
        !Array.isArray(data.courses) ||
        data.courses.some((course) => !course?.id || !course.name) ||
        new Set(data.items.map((item) => item?.id)).size !== data.items.length
    )
        return false;
    if (!('studentCount' in data)) return !attention && data.total === data.items.length && data.items.every(validRow);
    if (!!data.upcomingReports && !Array.isArray(data.upcomingReports)) return false;
    if (
        !attention ||
        !Number.isSafeInteger(data.studentCount) ||
        !Number.isSafeInteger(data.unknownCount) ||
        (data.source !== 'database' && data.source !== 'virtual') ||
        !Array.isArray(data.publishedAssignments)
    )
        return false;
    const averageValid =
        data.courseId === null || data.studentCount === 0
            ? data.averageProgressPercent === null
            : Number.isSafeInteger(data.averageProgressPercent) &&
              data.averageProgressPercent !== null &&
              data.averageProgressPercent >= 0 &&
              data.averageProgressPercent <= 100;
    return (
        Number.isSafeInteger(data.studentCount) &&
        Number.isSafeInteger(data.unknownCount) &&
        data.unknownCount >= 0 &&
        data.total === data.items.length &&
        data.total + data.unknownCount <= data.studentCount &&
        data.publishedAssignments.every((item) => item.submittedCount <= data.studentCount) &&
        (data.courseId === null || data.upcomingReports?.every((item) => item.courseId === data.courseId)) &&
        averageValid &&
        (data.upcomingReports ?? []).every(
            (item) =>
                !!item.submissionId?.trim() &&
                !!item.studentId?.trim() &&
                !!item.studentName?.trim() &&
                !!item.courseId?.trim() &&
                !!item.courseName?.trim() &&
                (data.courseId === null || item.courseId === data.courseId) &&
                (data.courseId === null || data.items.some((student) => student.id === item.studentId)) &&
                !!item.courseId?.trim() &&
                item.status === 'scheduled' &&
                /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
                (item.period === null || item.period === '上午' || item.period === '下午')
        ) &&
        (data.courseId !== null || (data.averageProgressPercent === null && !data.publishedAssignments.length)) &&
        new Set(data.publishedAssignments.map((item) => item?.id)).size === data.publishedAssignments.length &&
        data.publishedAssignments.every(
            (item) =>
                item?.id?.trim() &&
                item.name?.trim() &&
                Number.isSafeInteger(item.submittedCount) &&
                item.submittedCount >= 0 &&
                item.submittedCount <= data.studentCount
        ) &&
        data.items.every(
            (item) =>
                item?.id?.trim() &&
                item.name?.trim() &&
                (item.status === '停滞' || item.status === '偏慢') &&
                (item.updatedAt === null || Number.isFinite(Date.parse(item.updatedAt)))
        )
    );
}

/** 校验工作台分页名单与助教、课程及统计范围一致。 */
function validWorkbenchRoster(data: TutorStudents, tutorId: string, courseId: string, studentCount: number) {
    return (
        data.tutorId === tutorId &&
        data.courseId === (courseId || null) &&
        data.total === studentCount &&
        Number.isSafeInteger(data.total) &&
        data.total >= 0 &&
        Array.isArray(data.items) &&
        data.items.length === data.total &&
        Array.isArray(data.courses) &&
        data.courses.every((course) => course?.id?.trim() && course.name?.trim()) &&
        new Set(data.items.map((item) => item?.id)).size === data.items.length &&
        data.items.every(validRow)
    );
}

/** 校验工作台缩略课程详情，避免把失效负责关系或未知进度显示为有效数据。 */
function validProgressDetail(data: TutorStudent | undefined, tutorId: string, studentId: string, courseId: string) {
    return Boolean(
        data &&
        data.tutorId === tutorId &&
        data.courseId === (courseId || null) &&
        data.student?.id === studentId &&
        validRow(data.student) &&
        Array.isArray(data.courses) &&
        data.courses.length > 0 &&
        new Set(data.courses.map((course) => course?.id)).size === data.courses.length &&
        data.courses.every(
            (course) =>
                course?.id?.trim() &&
                course.name?.trim() &&
                ['已完成', '在学', '未开始', '待核对'].includes(course.state) &&
                Number.isSafeInteger(course.progressPercent) &&
                course.progressPercent >= 0 &&
                course.progressPercent <= 100 &&
                Array.isArray(course.chapters)
        )
    );
}

/** 校验两类待办仍属于当前助教，并且预览范围和每条申请均完整。 */
function validQueue(data: ReviewQueue, tutorId: string, status: ReviewItem['status']) {
    return (
        data.reviewerId === tutorId &&
        Number.isSafeInteger(data.allStudentCount) &&
        Number.isSafeInteger(data.studentCount) &&
        Number.isSafeInteger(data.total) &&
        data.allStudentCount >= 0 &&
        data.studentCount >= 0 &&
        data.studentCount <= data.allStudentCount &&
        data.total >= 0 &&
        data.items.length <= data.total &&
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

function Status({ value }: { value: StudentRow['status'] }) {
    return (
        <span className={styles.status} data-status={value}>
            {value ?? '待核对'}
        </span>
    );
}

type Remind = (recipient: RosterMember) => void;

type DrawerProps = {
    remind: Remind;
    id: string;
    tutorId: string;
    courseId: string;
    close: () => void;
    removed: () => void;
    denied: (status?: number) => boolean;
};

/** 仅取当前选中学员与筛选范围内的进度，不复用列表旧状态作为读取依据。 */
function StudentDrawer({ id, tutorId, courseId, close, removed, denied, remind }: DrawerProps) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [result, setResult] = useState<TutorStudent | null>();
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        void readTutorStudent({ ...options, signal, path: { id }, query: { courseId: courseId || undefined } })
            .then(({ data, response }) => {
                if (signal.aborted || denied(response?.status)) return;
                if (response?.status === 404) return removed();
                if (
                    data?.tutorId !== tutorId ||
                    data.courseId !== (courseId || null) ||
                    data.student?.id !== id ||
                    !validRow(data.student) ||
                    !Array.isArray(data.courses) ||
                    !data.courses.length ||
                    data.courses.some(
                        (course) =>
                            !course?.id || (courseId && course.id !== courseId) || !Array.isArray(course.chapters)
                    )
                )
                    return setResult(null);
                setResult(data);
            })
            .catch(() => {
                if (!signal.aborted) setResult(null);
            });
        return () => controller.abort();
    }, [courseId, denied, id, removed, revision, tutorId]);

    return (
        <dialog
            ref={dialog}
            className={styles.drawer}
            aria-label="学员详情"
            onCancel={close}
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <div>
                <header>
                    {result && <span className={styles.avatar}>{result.student.name.slice(0, 1)}</span>}
                    <div>
                        <h2>{result?.student.name ?? '学员详情'}</h2>
                        <small>学员</small>
                    </div>
                    <button onClick={close}>关闭</button>
                </header>
                {result === null && (
                    <p role="alert">
                        无法读取学员详情。
                        <button
                            onClick={() => {
                                setResult(undefined);
                                setRevision((value) => value + 1);
                            }}
                        >
                            重新读取
                        </button>
                    </p>
                )}
                {!result && result !== null && <p role="status">正在核对负责范围…</p>}
                <h3>章节完成情况</h3>
                {result ? (
                    <>
                        {result.courses.map((course) => (
                            <section key={course.id} aria-label={course.name}>
                                <h4>
                                    {course.name}
                                    <small>{course.state}</small>
                                </h4>
                                <div className={styles.grid}>
                                    {course.chapters.map((chapter) => {
                                        const title = `第 ${chapter.number} 章 · ${chapter.name} · ${chapter.state}`;

                                        return (
                                            <span
                                                key={chapter.id}
                                                title={title}
                                                aria-label={title}
                                                data-state={chapter.state}
                                            >
                                                {chapter.number}
                                            </span>
                                        );
                                    })}
                                </div>
                                {!course.chapters.length && <small>暂无章节</small>}
                                <p>任务进度 {course.progressPercent}%</p>
                            </section>
                        ))}
                        <div className={styles.summary}>
                            <Status value={result.student.status} />
                            <small>最后更新：{displayTime(result.student.updatedAt)}</small>
                        </div>
                    </>
                ) : (
                    <p>—</p>
                )}
                <button
                    aria-haspopup="dialog"
                    disabled={!result}
                    onClick={() => {
                        if (result) remind(result.student);
                    }}
                >
                    发提醒
                </button>
            </div>
        </dialog>
    );
}

/** 单列展示已标注的两类学员；缺状态不能解释为全员正常。 */
function AttentionList({
    result,
    open,
    remind,
}: {
    result: TutorAttention;
    open: (id: string) => void;
    remind: Remind;
}) {
    const onlyUnknown =
        result.source === 'database' && result.studentCount > 0 && result.unknownCount === result.studentCount;
    return (
        <section className={styles.attention} aria-label="关注学员">
            <h2>
                {onlyUnknown ? '关注情况待核对' : '需要关注'} {!onlyUnknown && <small>{result.total} 人</small>}
            </h2>
            {!!result.unknownCount && (
                <p role="status">
                    {onlyUnknown
                        ? `${result.unknownCount} 名学员的关注状态待核对，暂不判定风险。`
                        : `另有 ${result.unknownCount} 名学员的学习状态待核对。`}
                </p>
            )}
            {!result.total && !result.unknownCount && <p role="status">暂无</p>}
            {result.items.map((item) => (
                <div key={item.id} className={styles.row}>
                    <button
                        type="button"
                        className={styles.summaryButton}
                        aria-haspopup="dialog"
                        onClick={() => open(item.id)}
                    >
                        <b>{item.name}</b>
                        <Status value={item.status} />
                        <small>最后更新 {displayTime(item.updatedAt)}</small>
                    </button>
                    <div className={styles.actions}>
                        <button aria-haspopup="dialog" onClick={() => open(item.id)}>
                            查看
                        </button>
                        <button aria-haspopup="dialog" onClick={() => remind(item)}>
                            提醒
                        </button>
                    </div>
                </div>
            ))}
        </section>
    );
}

type WorkbenchProps = {
    summary: TutorAttention;
    tutorId: string;
    courseId: string;
    courses: TutorAttention['courses'];
    filter: (courseId: string) => void;
    open: (id: string) => void;
    refresh: () => void;
};

/**
 * 按原型展示课程摘要、负责学员及带状态区分的助教待办。
 *
 * @param props 助教负责范围、课程筛选和页面交互回调。
 * @returns 当前授权范围内的助教工作台。
 */
function Workbench(props: WorkbenchProps) {
    const { summary, tutorId, courseId, courses, filter, open, refresh } = props;
    const [queues, setQueues] = useState<WorkQueues>();
    const [roster, setRoster] = useState<TutorStudents>();
    const [courseProgress, setCourseProgress] = useState<Record<string, TutorStudent['courses']>>({});
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        async function load() {
            const rosterResult = await readTutorStudents({
                ...options,
                signal,
                query: { courseId: courseId || undefined, page: 1, pageSize: Math.max(1, summary.studentCount) },
            });
            if (signal.aborted) return;
            if (
                !rosterResult.response?.ok ||
                !rosterResult.data ||
                !validWorkbenchRoster(rosterResult.data, tutorId, courseId, summary.studentCount) ||
                !validList(summary, true)
            )
                return setFailed(true);
            const reviewItems: ReviewItem[] = [];
            let reviewData: ReviewQueue | undefined;
            for (let page = 1; ; page++) {
                const result = await readReviewQueue({
                    ...options,
                    signal,
                    query: {
                        status: 'review',
                        courseId: courseId || undefined,
                        page,
                        pageSize: 100,
                    },
                });
                if (signal.aborted) return;
                if (!result.response?.ok || !result.data || !validQueue(result.data, tutorId, 'review'))
                    return setFailed(true);
                if (reviewData) {
                    if (
                        result.data.total !== reviewData.total ||
                        result.data.studentCount !== reviewData.studentCount ||
                        result.data.allStudentCount !== reviewData.allStudentCount
                    )
                        return setFailed(true);
                } else reviewData = result.data;
                reviewItems.push(...result.data.items);
                if (reviewItems.length >= result.data.total) break;
                if (!result.data.items.length) return setFailed(true);
            }
            if (!reviewData || reviewItems.length !== reviewData.total) return setFailed(true);
            const progressResults = await Promise.all(
                rosterResult.data.items.map((student) =>
                    readTutorStudent({
                        ...options,
                        signal,
                        path: { id: student.id },
                        query: { courseId: courseId || undefined },
                    })
                )
            );
            if (signal.aborted) return;
            if (progressResults.some(({ response }) => !response?.ok)) return setFailed(true);
            const details = progressResults.map(({ data }) => data);
            if (
                !details.every((detail, index) =>
                    validProgressDetail(detail, tutorId, rosterResult.data!.items[index].id, courseId)
                )
            )
                return setFailed(true);
            setRoster(rosterResult.data);
            setCourseProgress(Object.fromEntries(details.map((detail) => [detail!.student.id, detail!.courses])));
            setQueues({ review: { ...reviewData, items: reviewItems }, scheduled: reviewData });
        }

        void load().catch(() => {
            if (!signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, [courseId, refresh, summary, tutorId]);

    const courseOptions = [
        { value: '', label: '全部' },
        ...courses.map((course) => ({ value: course.id, label: course.name })),
    ];
    const filterButton = (label: string, disabled = false) => (
        <span className={styles.metricFilter}>
            <FilterMenu
                label={label}
                triggerLabel="筛选"
                value={courseId}
                onChange={filter}
                options={courseOptions}
                disabled={disabled}
            />
        </span>
    );
    return (
        <section className={styles.workbench} aria-label="助教工作台摘要和待办理" aria-busy={!queues && !failed}>
            <h2 className={styles.visuallyHidden}>助教工作台摘要和待办理</h2>
            {failed && (
                <div className={styles.workbenchState}>
                    <p role="alert">工作台数据读取失败，未将异常解释为零。</p>
                    <button type="button" onClick={refresh}>
                        重新读取
                    </button>
                </div>
            )}
            {!failed && !queues && (
                <p className={styles.workbenchState} role="status">
                    正在读取工作台数据…
                </p>
            )}
            <div className={styles.metricColumns}>
                <section className={styles.metricColumn} aria-labelledby="workbench-roster-title">
                    <header className={styles.metricHeading}>
                        <h3 id="workbench-roster-title">我负责的学员</h3>
                        <strong>{summary.studentCount}</strong>
                        {filterButton('我负责的学员课程筛选', !queues)}
                    </header>
                    {!!roster?.items.length && (
                        <div className={styles.metricBody}>
                            {!!roster?.items.length && (
                                <ul className={styles.rosterList}>
                                    {roster.items.map((item) => {
                                        const courses = courseProgress[item.id] ?? [];
                                        const activeCourses = courses.filter((course) => course.state === '在学');
                                        const currentCourses = activeCourses.length
                                            ? activeCourses
                                            : courses.filter((course) => course.state === '已完成');

                                        return (
                                            <li key={item.id}>
                                                <button
                                                    type="button"
                                                    className={styles.rosterItem}
                                                    onClick={() => open(item.id)}
                                                >
                                                    <span className={styles.rosterIdentity}>
                                                        <strong>{item.name}</strong>
                                                        <span className={styles.courseTags}>
                                                            {currentCourses.length ? (
                                                                currentCourses.map((course) => (
                                                                    <span
                                                                        key={course.id}
                                                                        className={styles.courseTag}
                                                                        data-state={course.state}
                                                                    >
                                                                        {course.name} · {course.state}
                                                                        {course.state === '在学'
                                                                            ? ` ${course.progressPercent}%`
                                                                            : ''}
                                                                    </span>
                                                                ))
                                                            ) : (
                                                                <small className={styles.noCourses}>暂无在学课程</small>
                                                            )}
                                                        </span>
                                                    </span>
                                                    <Status value={item.status} />
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                            {roster && roster.total > roster.items.length && (
                                <Link className={styles.queueAll} href="/ta/students">
                                    查看全部 {roster.total} 人
                                </Link>
                            )}
                        </div>
                    )}
                </section>
                {(['review', 'scheduled'] as const).map((kind) => {
                    const onsite = kind === 'scheduled';
                    const label = onsite ? '待评价' : '待审核';
                    const queue = queues ? (onsite ? (summary.upcomingReports ?? []) : queues[kind].items) : [];
                    return (
                        <section key={kind} className={styles.metricColumn} aria-labelledby={`workbench-${kind}-title`}>
                            <header className={styles.metricHeading}>
                                <h3 id={`workbench-${kind}-title`}>{label}</h3>
                                <strong>{onsite ? summary.pendingEvaluationCount : summary.pendingReviewCount}</strong>
                                {filterButton(`${label}课程筛选`, !queues)}
                            </header>
                            {!!queue.length && (
                                <div className={styles.metricBody}>
                                    {!onsite && (
                                        <ul className={styles.taskList}>
                                            {queue.map((item) => {
                                                const review = item as ReviewItem;
                                                return (
                                                    <li key={item.submissionId}>
                                                        <Link
                                                            className={styles.taskLink}
                                                            href={`/ta/review?submissionId=${encodeURIComponent(
                                                                item.submissionId
                                                            )}`}
                                                            title={[
                                                                review.studentName,
                                                                review.courseName,
                                                                review.assignmentName,
                                                                `提交于 ${dateFormat.format(
                                                                    new Date(review.submittedAt)
                                                                )}`,
                                                            ].join(' · ')}
                                                        >
                                                            <strong>{review.studentName}</strong>
                                                            <span className={styles.taskDetail}>
                                                                {review.courseName}
                                                            </span>
                                                            <span className={styles.queueStatus} data-status={kind}>
                                                                {label}
                                                            </span>
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                    {onsite && (
                                        <ul className={styles.taskList}>
                                            {queue.map((item) => {
                                                const report = item as WorkbenchReportRow;
                                                return (
                                                    <li key={item.submissionId}>
                                                        <Link
                                                            className={styles.taskLink}
                                                            href={`/ta/homework?submissionId=${encodeURIComponent(
                                                                item.submissionId
                                                            )}`}
                                                            title={[
                                                                report.studentName,
                                                                report.courseName,
                                                                reportTime(report.date, report.period),
                                                            ].join(' · ')}
                                                        >
                                                            <strong>{report.studentName}</strong>
                                                            <span className={styles.taskDetail}>
                                                                {reportTime(report.date, report.period)}
                                                            </span>
                                                            <span className={styles.queueStatus} data-status={kind}>
                                                                {label}
                                                            </span>
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        </section>
    );
}

/** 摘要未到时仍显示三列工作台卡和禁用的课程筛选入口。 */
function WorkbenchPending({ courseId, filter }: { courseId: string; filter: (courseId: string) => void }) {
    const cards = [
        ['我负责的学员', 'workbench-roster-title'],
        ['待审核', 'workbench-review-title'],
        ['待评价', 'workbench-scheduled-title'],
    ] as const;
    return (
        <section className={styles.workbench} aria-label="助教工作台摘要和待办理" aria-busy="true">
            <h2 className={styles.visuallyHidden}>助教工作台摘要和待办理</h2>
            <div className={styles.metricColumns}>
                {cards.map(([label, id]) => (
                    <section key={id} className={styles.metricColumn} aria-labelledby={id}>
                        <header className={styles.metricHeading}>
                            <h3 id={id}>{label}</h3>
                            <strong>—</strong>
                            <span className={styles.metricFilter}>
                                <FilterMenu
                                    label={`${label}课程筛选`}
                                    triggerLabel="筛选"
                                    value={courseId}
                                    onChange={filter}
                                    options={[{ value: '', label: '全部' }]}
                                    disabled
                                />
                            </span>
                        </header>
                    </section>
                ))}
            </div>
        </section>
    );
}

/**
 * 展示按当前负责关系筛选的学员，切换账号由外壳重新挂载。
 * @param tutorId 已核实的当前助教标识，仅供核对，不作为查询条件。
 * @param attention 只读取关注名单时隐藏六列导出，避免误导出全部学员。
 * @returns 助教负责学员名单或需要关注工作台。
 */
export default function StudentsPanel({ tutorId, attention }: { tutorId?: string; attention: boolean }) {
    const router = useRouter();
    const [courseId, setCourseId] = useState('');
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState<TutorStudents | TutorAttention | null>();
    const [selected, setSelected] = useState('');
    const [recipient, setRecipient] = useState<RosterMember>();
    const [message, setMessage] = useState('');
    const [exporting, setExporting] = useState(false);
    const download = useRef<AbortController | null>(null);

    const denied = useCallback(
        (status?: number) => {
            if (status !== 401 && status !== 403) return false;
            setRecipient(undefined);
            setSelected('');
            setResult(undefined);
            download.current?.abort();
            router.replace(status === 401 ? '/login' : '/today');
            return true;
        },
        [router]
    );

    const refresh = useCallback((notice = '') => {
        download.current?.abort();
        setExporting(false);
        setMessage(notice);
        setRecipient(undefined);
        setSelected('');
        setResult(undefined);
        setRevision((value) => value + 1);
    }, []);
    const removed = useCallback(() => refresh('学员已不在当前负责范围，名单已重新读取。'), [refresh]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        if (!tutorId) return;

        const request = { ...options, signal, query: { courseId: courseId || undefined } };
        void (attention ? readTutorAttention(request) : readTutorStudents(request))
            .then(({ data, response }) => {
                if (signal.aborted || denied(response?.status)) return;
                if (data?.tutorId !== tutorId || data.courseId !== (courseId || null) || !validList(data, attention))
                    return setResult(null);
                setResult(data);
            })
            .catch(() => {
                if (!signal.aborted) setResult(null);
            });
        return () => {
            controller.abort();
            download.current?.abort();
        };
    }, [attention, courseId, denied, revision, tutorId]);

    function filter(value: string) {
        setCourseId(value);
        refresh();
    }

    async function exportRows() {
        if (!tutorId) return;
        const controller = new AbortController();
        const { signal } = controller;
        download.current = controller;
        setExporting(true);
        setMessage('');

        try {
            const { data, response } = await exportTutorStudents({
                ...options,
                signal,
                parseAs: 'blob',
                query: { courseId: courseId || undefined },
            });
            if (signal.aborted || denied(response?.status)) return;
            const owner = response?.headers.get('x-roster-owner');
            if (
                !owner ||
                decodeURIComponent(owner) !== tutorId ||
                !(data instanceof Blob) ||
                !data.type.startsWith('text/csv')
            )
                throw new Error();
            const url = URL.createObjectURL(data);
            const link = document.createElement('a');
            link.href = url;
            link.download = '学员名单.csv';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            if (!signal.aborted) setMessage('导出失败，请稍后重试。');
        } finally {
            if (!signal.aborted) setExporting(false);
        }
    }

    const current = result?.courses.find((course) => course.id === courseId);
    return (
        <section className={`${styles.panel} ${attention ? styles.attentionPage : styles.rosterPage}`}>
            <header>
                <h1>{attention ? '需要关注' : '我负责的学员'}</h1>
                {result && !attention && !('studentCount' in result) && <small>共 {result.total} 人</small>}
                {attention && result && 'studentCount' in result && (
                    <small>
                        {result.studentCount} 名学员
                        {result.unknownCount ? ` · ${result.unknownCount} 名状态待核对` : ''}
                    </small>
                )}
                <div className={styles.actions}>
                    {attention && result && 'studentCount' in result && result.items[0] && (
                        <button type="button" onClick={() => setSelected(result.items[0].id)}>
                            看学员详情
                        </button>
                    )}
                    {!attention && (
                        <FilterMenu
                            label="按课程筛选"
                            value={courseId}
                            disabled={!result}
                            onChange={filter}
                            options={[
                                { value: '', label: '全部' },
                                ...(courseId && !current ? [{ value: courseId, label: '当前课程' }] : []),
                                ...(result?.courses.map((course) => ({ value: course.id, label: course.name })) ?? []),
                            ]}
                        />
                    )}
                    {!attention && (
                        <button disabled={!result?.total || exporting} onClick={exportRows}>
                            {exporting ? '导出中…' : '导出'}
                        </button>
                    )}
                </div>
            </header>
            {message && <p role="status">{message}</p>}
            {attention ? (
                result && 'studentCount' in result ? (
                    <>
                        <AttentionList result={result} open={setSelected} remind={setRecipient} />
                        <Workbench
                            key={`${tutorId ?? ''}:${courseId}:${revision}`}
                            summary={result}
                            tutorId={tutorId ?? ''}
                            courseId={courseId}
                            courses={result.courses}
                            filter={filter}
                            open={setSelected}
                            refresh={refresh}
                        />
                    </>
                ) : (
                    <>
                        <section className={styles.attention} aria-label="关注学员">
                            <h2>需要关注</h2>
                            {result === null ? (
                                <p role="alert">
                                    读取失败，请稍后重试。
                                    <button type="button" onClick={() => refresh()}>
                                        重新读取
                                    </button>
                                </p>
                            ) : (
                                <p role="status">正在读取工作台数据…</p>
                            )}
                        </section>
                        <WorkbenchPending courseId={courseId} filter={filter} />
                    </>
                )
            ) : (
                <div className={styles.scroll}>
                    <table aria-label="我负责的学员">
                        <thead>
                            <tr>
                                {columns.map((column) => (
                                    <th key={column} scope="col">
                                        {column}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {result &&
                                !('studentCount' in result) &&
                                result.items.map((item) => (
                                    <tr key={item.id} onClick={() => setSelected(item.id)}>
                                        <td>
                                            <button aria-haspopup="dialog">{item.name}</button>
                                        </td>
                                        <td>{item.phase}</td>
                                        <td>{item.studying}</td>
                                        <td>{item.chapter}</td>
                                        <td>{displayTime(item.updatedAt)}</td>
                                        <td>
                                            <Status value={item.status} />
                                        </td>
                                    </tr>
                                ))}
                            {result === null ? (
                                <tr className={styles.emptyRow}>
                                    <td colSpan={columns.length} role="alert">
                                        读取失败，请稍后重试。
                                        <button type="button" onClick={() => refresh()}>
                                            重新读取
                                        </button>
                                    </td>
                                </tr>
                            ) : !result ? (
                                <tr className={styles.emptyRow}>
                                    <td colSpan={columns.length} role="status">
                                        正在读取名单…
                                    </td>
                                </tr>
                            ) : (
                                !('studentCount' in result) &&
                                !result.items.length && (
                                    <tr className={styles.emptyRow}>
                                        <td colSpan={columns.length} role="status">
                                            暂无
                                        </td>
                                    </tr>
                                )
                            )}
                        </tbody>
                    </table>
                </div>
            )}
            {selected && (
                <StudentDrawer
                    id={selected}
                    tutorId={tutorId ?? ''}
                    courseId={courseId}
                    close={() => setSelected('')}
                    removed={removed}
                    denied={denied}
                    remind={setRecipient}
                />
            )}
            {recipient && (
                <ReminderDialog
                    recipient={recipient}
                    tutorId={tutorId ?? ''}
                    courseId={courseId}
                    close={() => setRecipient(undefined)}
                    removed={removed}
                    denied={denied}
                />
            )}
        </section>
    );
}
