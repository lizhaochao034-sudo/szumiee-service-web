/** 助教六列与关注名单共用课程筛选、范围复查和逐课学员抽屉。 */
'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportTutorStudents, readReviewQueue, readTutorAttention, readTutorStudent, readTutorStudents,
    type PublishedAssignmentCount, type ReviewItem, type ReviewQueue, type RosterMember, type StudentRow,
    type TutorAttention, type TutorStudent, type TutorStudents,
} from '../../../api/generated';
import ReminderDialog from './ReminderDialog';
import styles from './students.module.css';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const columns = ['姓名', '目前阶段', '在学课程', '当前章节', '最后更新时间', '状态'];
const options = { baseUrl, cache: 'no-store' as const };
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
type WorkQueues = { review: ReviewQueue; scheduled: ReviewQueue };

function displayTime(value: string | null) {
    return value ? dateFormat.format(new Date(value)) : '—';
}

function validRow(item: StudentRow) {
    return [item?.id, item?.name, item?.phase, item?.studying, item?.chapter]
        .every(value => typeof value === 'string' && value.trim())
        && (item.updatedAt === null || Number.isFinite(Date.parse(item.updatedAt)))
        && (item.status === null || ['停滞', '偏慢', '正常', '更快'].includes(item.status));
}

/** 核对关注、课程摘要和作业统计，失败时不把缺失数据当作零。 */
function validList(data: TutorStudents | TutorAttention, attention: boolean) {
    if (!Array.isArray(data.items) || !Array.isArray(data.courses) || data.total !== data.items.length
        || data.courses.some(course => !course?.id || !course.name)
        || new Set(data.items.map(item => item?.id)).size !== data.total) return false;
    if (!('studentCount' in data)) return !attention && data.items.every(validRow);
    if (!attention || !Number.isSafeInteger(data.studentCount) || !Number.isSafeInteger(data.unknownCount)
        || (data.source !== 'database' && data.source !== 'virtual')
        || !Array.isArray(data.publishedAssignments)) return false;
    const averageValid = data.courseId === null || data.studentCount === 0
        ? data.averageProgressPercent === null : Number.isSafeInteger(data.averageProgressPercent)
            && data.averageProgressPercent !== null
            && data.averageProgressPercent >= 0 && data.averageProgressPercent <= 100;
    return Number.isSafeInteger(data.studentCount) && Number.isSafeInteger(data.unknownCount)
        && data.unknownCount >= 0 && data.total + data.unknownCount <= data.studentCount
        && averageValid
        && (data.courseId !== null || (data.averageProgressPercent === null && !data.publishedAssignments.length))
        && new Set(data.publishedAssignments.map(item => item?.id)).size === data.publishedAssignments.length
        && data.publishedAssignments.every(item => item?.id?.trim() && item.name?.trim()
            && Number.isSafeInteger(item.submittedCount) && item.submittedCount >= 0
            && item.submittedCount <= data.studentCount)
        && data.items.every(item => item?.id?.trim() && item.name?.trim()
            && (item.status === '停滞' || item.status === '偏慢')
            && (item.updatedAt === null || Number.isFinite(Date.parse(item.updatedAt))));
}

/** 校验工作台分页名单与助教、课程及统计范围一致。 */
function validWorkbenchRoster(data: TutorStudents, tutorId: string, courseId: string, studentCount: number) {
    return data.tutorId === tutorId && data.courseId === (courseId || null)
        && data.total === studentCount && Number.isSafeInteger(data.total) && data.total >= 0
        && Array.isArray(data.items) && data.items.length <= 6 && data.items.length <= data.total
        && Array.isArray(data.courses) && data.courses.every(course => course?.id?.trim() && course.name?.trim())
        && new Set(data.items.map(item => item?.id)).size === data.items.length
        && data.items.every(validRow);
}

/** 校验工作台缩略课程详情，避免把失效负责关系或未知进度显示为有效数据。 */
function validProgressDetail(data: TutorStudent | undefined, tutorId: string, studentId: string, courseId: string) {
    return Boolean(data && data.tutorId === tutorId && data.courseId === (courseId || null)
        && data.student?.id === studentId && validRow(data.student)
        && Array.isArray(data.courses) && data.courses.length > 0
        && new Set(data.courses.map(course => course?.id)).size === data.courses.length
        && data.courses.every(course => course?.id?.trim() && course.name?.trim()
            && ['已完成', '在学', '未开始', '待核对'].includes(course.state)
            && Number.isSafeInteger(course.progressPercent) && course.progressPercent >= 0
            && course.progressPercent <= 100 && Array.isArray(course.chapters)));
}

/** 校验两类待办仍属于当前助教，并且预览范围和每条申请均完整。 */
function validQueue(data: ReviewQueue, tutorId: string, status: ReviewItem['status']) {
    return data.reviewerId === tutorId && Number.isSafeInteger(data.allStudentCount)
        && Number.isSafeInteger(data.studentCount) && Number.isSafeInteger(data.total)
        && data.allStudentCount >= 0 && data.studentCount >= 0 && data.studentCount <= data.allStudentCount
        && data.total >= 0 && data.items.length <= 3 && data.items.length <= data.total
        && Array.isArray(data.courses) && data.courses.every(course => course?.id?.trim() && course.name?.trim())
        && new Set(data.items.map(item => item?.submissionId)).size === data.items.length
        && data.items.every(item => item?.submissionId?.trim() && item.studentId?.trim()
            && item.studentName?.trim() && item.courseId?.trim() && item.courseName?.trim()
            && item.assignmentName?.trim() && item.status === status
            && Number.isFinite(Date.parse(item.submittedAt))
            && (item.date == null || Number.isFinite(Date.parse(item.date))));
}

function Status({ value }: { value: StudentRow['status'] }) {
    return <span className={styles.status} data-status={value}>{value ?? '待核对'}</span>;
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
                if (data?.tutorId !== tutorId || data.courseId !== (courseId || null) || data.student?.id !== id
                    || !validRow(data.student) || !Array.isArray(data.courses) || !data.courses.length
                    || data.courses.some(course => !course?.id || (courseId && course.id !== courseId)
                        || !Array.isArray(course.chapters))) return setResult(null);
                setResult(data);
            }).catch(() => { if (!signal.aborted) setResult(null); });
        return () => controller.abort();
    }, [courseId, denied, id, removed, revision, tutorId]);

    return <dialog ref={dialog} className={styles.drawer} aria-label="学员详情" onCancel={close}
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <div>
            <header>
                {result && <span className={styles.avatar}>{result.student.name.slice(0, 1)}</span>}
                <div><h2>{result?.student.name ?? '学员详情'}</h2><small>学员</small></div>
                <button onClick={close}>关闭</button>
            </header>
            {result === null ? <p role="alert">无法读取学员详情。<button onClick={() => {
                setResult(undefined);
                setRevision(value => value + 1);
            }}>重新读取</button></p> : !result ? <p role="status">正在核对负责范围…</p> : <>
                <h3>章节完成情况</h3>
                {result.courses.map(course => <section key={course.id} aria-label={course.name}>
                    <h4>{course.name}<small>{course.state}</small></h4>
                    <div className={styles.grid}>{course.chapters.map(chapter => {
                        const title = `第 ${chapter.number} 章 · ${chapter.name} · ${chapter.state}`;

                        return <span key={chapter.id} title={title} aria-label={title} data-state={chapter.state}>
                            {chapter.number}</span>;
                    })}</div>
                    {!course.chapters.length && <small>暂无章节</small>}
                    <p>任务进度 {course.progressPercent}%</p>
                </section>)}
                <div className={styles.summary}>
                    <Status value={result.student.status} />
                    <small>最后更新：{displayTime(result.student.updatedAt)}</small>
                </div>
                <button aria-haspopup="dialog" onClick={() => remind(result.student)}>发提醒</button>
            </>}
        </div>
    </dialog>;
}

/** 单列展示已标注的两类学员；缺状态不能解释为全员正常。 */
function AttentionList({ result, open, remind }: {
    result: TutorAttention; open: (id: string) => void; remind: Remind;
}) {
    const onlyUnknown = result.source === 'database' && result.studentCount > 0
        && result.unknownCount === result.studentCount;
    return <section className={styles.attention} aria-label="关注学员">
        <h2>{onlyUnknown ? '关注情况待核对' : '需要关注'} {!onlyUnknown && <small>{result.total} 人</small>}</h2>
        {!!result.unknownCount && <p role="status">{onlyUnknown
            ? `${result.unknownCount} 名学员的关注状态待核对，暂不判定风险。`
            : `另有 ${result.unknownCount} 名学员的学习状态待核对。`}</p>}
        {!result.total && !result.unknownCount && <p role="status">暂无</p>}
        {result.items.map(item => <div key={item.id} className={styles.row}>
            <button type="button" className={styles.summaryButton} aria-haspopup="dialog" onClick={() => open(item.id)}>
                <b>{item.name}</b><Status value={item.status} /><small>最后更新 {displayTime(item.updatedAt)}</small>
            </button>
            <div className={styles.actions}>
                <button aria-haspopup="dialog" onClick={() => open(item.id)}>查看</button>
                <button aria-haspopup="dialog" onClick={() => remind(item)}>提醒</button>
            </div>
        </div>)}
    </section>;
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
    const router = useRouter();
    const [queues, setQueues] = useState<WorkQueues>();
    const [roster, setRoster] = useState<TutorStudents>();
    const [courseProgress, setCourseProgress] = useState<Record<string, TutorStudent['courses']>>({});
    const [failed, setFailed] = useState(false);
    const [assignmentId, setAssignmentId] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        async function load() {
            const [rosterResult, reviewResult, scheduledResult] = await Promise.all([
                readTutorStudents({ ...options, signal, query: { courseId: courseId || undefined, page: 1, pageSize: 6 } }),
                readReviewQueue({ ...options, signal, query: { status: 'review', page: 1, pageSize: 3 } }),
                readReviewQueue({ ...options, signal, query: { status: 'scheduled', page: 1, pageSize: 3 } }),
            ]);
            if (signal.aborted) return;
            const authStatus = [rosterResult.response?.status, reviewResult.response?.status, scheduledResult.response?.status]
                .find(status => status === 401 || status === 403);
            if (authStatus === 401 || authStatus === 403) {
                router.replace(authStatus === 401 ? '/login' : '/today');
                return;
            }
            if (!rosterResult.data || !reviewResult.data || !scheduledResult.data
                || !validWorkbenchRoster(rosterResult.data, tutorId, courseId, summary.studentCount)
                || !validQueue(reviewResult.data, tutorId, 'review')
                || !validQueue(scheduledResult.data, tutorId, 'scheduled')) return setFailed(true);
            const progressResults = await Promise.all(rosterResult.data.items.map(student => readTutorStudent({
                ...options, signal, path: { id: student.id }, query: { courseId: courseId || undefined },
            })));
            if (signal.aborted) return;
            const deniedStatus = progressResults.find(({ response }) => response?.status === 401 || response?.status === 403)
                ?.response?.status;
            if (deniedStatus === 401 || deniedStatus === 403) {
                router.replace(deniedStatus === 401 ? '/login' : '/today');
                return;
            }
            if (progressResults.some(({ response }) => response?.status === 404)) return setFailed(true);
            const details = progressResults.map(({ data }) => data);
            if (!details.every((detail, index) => validProgressDetail(detail, tutorId,
                rosterResult.data!.items[index].id, courseId))) return setFailed(true);
            setRoster(rosterResult.data);
            setCourseProgress(Object.fromEntries(details.map(detail => [detail!.student.id, detail!.courses])));
            setQueues({ review: reviewResult.data, scheduled: scheduledResult.data });
        }

        void load().catch(() => { if (!signal.aborted) setFailed(true); });
        return () => controller.abort();
    }, [courseId, refresh, router, summary.studentCount, tutorId]);

    const assignments: PublishedAssignmentCount[] = summary.publishedAssignments;
    const currentAssignment = assignments.length === 1 ? assignments[0]
        : assignments.find(item => item.id === assignmentId);

    return <section className={styles.workbench} aria-label="助教工作台摘要和待办理">
        <h2 className={styles.visuallyHidden}>助教工作台摘要和待办理</h2>
        {failed ? <div className={styles.workbenchState}>
            <p role="alert">工作台数据读取失败，未将异常解释为零。</p>
            <button type="button" onClick={refresh}>重新读取</button>
        </div> : !queues ? <p className={styles.workbenchState} role="status">正在读取工作台数据…</p> : <>
            <div className={styles.metrics} data-course-filtered={courseId ? 'true' : 'false'}>
                <div className={styles.metric}>
                    <span>我负责的学员</span><strong>{summary.studentCount}</strong>
                    {courseId ? <>
                        {summary.averageProgressPercent === null ? <small>暂无</small> : <>
                            <div className={styles.progressTrack} role="img"
                                aria-label={`平均进度 ${summary.averageProgressPercent}%`}>
                                <span style={{ width: `${summary.averageProgressPercent}%` }} />
                            </div>
                            <small>平均进度 {summary.averageProgressPercent}%</small>
                        </>}
                    </> : <small>{summary.studentCount ? '全部课程去重统计' : '暂无'}</small>}
                </div>
                <div className={`${styles.metric} ${styles.todoMetric}`}><span>待我处理</span>
                    <strong>{queues.review.total + queues.scheduled.total}</strong>
                    <small>待审核 {queues.review.total} · 待评价 {queues.scheduled.total}</small></div>
                <div className={styles.metric}>
                    <span>待我认定</span><strong>暂无</strong>
                </div>
                <div className={styles.metric}>
                    <span>大作业已报</span>
                    {assignments.length > 1 ? <label>选择当前发布作业
                        <select aria-label="选择当前发布的大作业" value={assignmentId}
                            onChange={event => setAssignmentId(event.target.value)}>
                            <option value="">请选择</option>
                            {assignments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select></label> : currentAssignment && <small>当前大作业：{currentAssignment.name}</small>}
                    {currentAssignment && summary.studentCount ? <>
                        <strong>{currentAssignment.submittedCount} / {summary.studentCount}</strong>
                        <small>已报 {currentAssignment.submittedCount} 人 · 未报 {summary.studentCount - currentAssignment.submittedCount} 人</small>
                    </> : <strong>暂无</strong>}
                </div>
            </div>
            <div className={styles.workbenchGrid}>
                <section className={styles.rosterCard} aria-labelledby="workbench-roster-title">
                    <header className={styles.cardHead}>
                        <h2 id="workbench-roster-title">我负责的学员 <small>{roster?.total ?? 0} 人</small></h2>
                        <label className={styles.courseFilter}>课程
                            <select aria-label="按课程筛选" value={courseId} onChange={event => filter(event.target.value)}>
                                <option value="">全部</option>
                                {courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
                            </select>
                        </label>
                    </header>
                    {!roster?.items.length ? <p className={styles.rosterEmpty}>暂无</p>
                        : <ul className={styles.rosterList}>{roster.items.map(item => {
                            const courses = courseProgress[item.id] ?? [];
                            const visibleCourses = courses.filter(course =>
                                ['在学', '已完成', '未开始', '待核对'].includes(course.state));
                            const selectedCourse = courses.find(course => course.id === courseId);

                            return <li key={item.id}>
                                <button type="button" className={styles.rosterItem} onClick={() => open(item.id)}>
                                    <span className={styles.rosterIdentity}>
                                        <strong>{item.name}</strong>
                                        <span className={styles.courseTags}>
                                            {visibleCourses.length ? visibleCourses.map(course => <span key={course.id}
                                                className={styles.courseTag} data-state={course.state}>
                                                {course.state === '已完成' ? '✓ ' : ''}{course.name}
                                                {course.state !== '已完成' ? ` · ${course.state}` : ''}
                                            </span>) : <small className={styles.noCourses}>暂无在学课程</small>}
                                        </span>
                                    </span>
                                    <Status value={item.status} />
                                    {courseId && selectedCourse && selectedCourse.state !== '待核对'
                                        && <span className={styles.studentProgress}>
                                            <span className={styles.progressTrack} role="img"
                                                aria-label={`${item.name}课程进度 ${selectedCourse.progressPercent}%`}>
                                                <span style={{ width: `${selectedCourse.progressPercent}%` }} />
                                            </span>
                                            <small>{selectedCourse.progressPercent}%</small>
                                        </span>}
                                </button>
                            </li>;
                        })}</ul>}
                    {roster && roster.total > roster.items.length && <Link className={styles.queueAll} href="/ta/students">
                        查看全部 {roster.total} 人
                    </Link>}
                </section>
                <section className={styles.todoCard} aria-labelledby="workbench-todo-title">
                    <header className={styles.cardHead}><h2 id="workbench-todo-title">待我处理
                        <small>{queues.review.total + queues.scheduled.total} 项 · 待审核 {queues.review.total} ·
                            待评价 {queues.scheduled.total}</small>
                    </h2></header>
                    <div className={styles.queueTableWrap}>
                        <table className={styles.queueTable} aria-label="待我处理">
                            <thead><tr><th scope="col">大作业</th><th scope="col">日期</th>
                                <th scope="col">谁</th><th scope="col">状态</th></tr></thead>
                            <tbody>{[
                                ...queues.review.items.map(item => ({ item, status: 'review' as const })),
                                ...queues.scheduled.items.map(item => ({ item, status: 'scheduled' as const })),
                            ].map(({ item, status }) => {
                                const onsite = status === 'scheduled';
                                const target = onsite ? '/ta/homework' : '/ta/review';
                                const date = onsite ? item.date ?? item.submittedAt : item.submittedAt;
                                const label = onsite ? '待评价' : '待审核';
                                return <tr key={item.submissionId}>
                                    <td data-label="大作业"><Link href={`${target}?submissionId=${encodeURIComponent(item.submissionId)}`}>
                                        {item.courseName} · {item.assignmentName}
                                    </Link></td>
                                    <td data-label="日期"><time dateTime={date}>{displayTime(date)}</time></td>
                                    <td data-label="谁">{item.studentName}</td>
                                    <td data-label="状态"><span className={styles.queueStatus} data-status={status}>{label}</span></td>
                                </tr>;
                            })}</tbody>
                        </table>
                        {!queues.review.items.length && !queues.scheduled.items.length
                            && <p className={styles.queueEmpty}>暂无</p>}
                    </div>
                    <footer className={styles.queueFooter}>
                        <Link className={styles.queueAll} href="/ta/review">查看全部待审核</Link>
                        <Link className={styles.queueAll} href="/ta/homework">查看全部待评价</Link>
                    </footer>
                </section>
            </div>
        </>}
    </section>;
}

/**
 * 展示按当前负责关系筛选的学员，切换账号由外壳重新挂载。
 * @param tutorId 已核实的当前助教标识，仅供核对，不作为查询条件。
 * @param attention 只读取关注名单时隐藏六列导出，避免误导出全部学员。
 * @returns 助教负责学员名单或需要关注工作台。
 */
export default function StudentsPanel({ tutorId, attention }: { tutorId: string; attention: boolean }) {
    const router = useRouter();
    const [courseId, setCourseId] = useState('');
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState<TutorStudents | TutorAttention | null>();
    const [selected, setSelected] = useState('');
    const [recipient, setRecipient] = useState<RosterMember>();
    const [message, setMessage] = useState('');
    const [exporting, setExporting] = useState(false);
    const [filterOpen, setFilterOpen] = useState(false);
    const download = useRef<AbortController | null>(null);

    const denied = useCallback((status?: number) => {
        if (status !== 401 && status !== 403) return false;
        setRecipient(undefined);
        setSelected('');
        setResult(undefined);
        download.current?.abort();
        router.replace(status === 401 ? '/login' : '/today');
        return true;
    }, [router]);

    const refresh = useCallback((notice = '') => {
        download.current?.abort();
        setExporting(false);
        setMessage(notice);
        setRecipient(undefined);
        setSelected('');
        setResult(undefined);
        setRevision(value => value + 1);
    }, []);
    const removed = useCallback(() => refresh('学员已不在当前负责范围，名单已重新读取。'), [refresh]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        const request = { ...options, signal, query: { courseId: courseId || undefined } };
        void (attention ? readTutorAttention(request) : readTutorStudents(request))
            .then(({ data, response }) => {
                if (signal.aborted || denied(response?.status)) return;
                if (data?.tutorId !== tutorId || data.courseId !== (courseId || null)
                    || !validList(data, attention)) return setResult(null);
                setResult(data);
            }).catch(() => { if (!signal.aborted) setResult(null); });
        return () => {
            controller.abort();
            download.current?.abort();
        };
    }, [attention, courseId, denied, revision, tutorId]);

    function filter(value: string) {
        setCourseId(value);
        refresh();
        setFilterOpen(false);
    }

    async function exportRows() {
        const controller = new AbortController();
        const { signal } = controller;
        download.current = controller;
        setExporting(true);
        setMessage('');

        try {
            const { data, response } = await exportTutorStudents({ ...options, signal, parseAs: 'blob',
                query: { courseId: courseId || undefined } });
            if (signal.aborted || denied(response?.status)) return;
            const owner = response?.headers.get('x-roster-owner');
            if (!owner || decodeURIComponent(owner) !== tutorId || !(data instanceof Blob)
                || !data.type.startsWith('text/csv')) throw new Error();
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

    const current = result?.courses.find(course => course.id === courseId);
    return <section className={`${styles.panel} ${attention ? styles.attentionPage : styles.rosterPage}`}>
        <header>
            <h1>{attention ? '需要关注' : '我负责的学员'}</h1>
            {result && !attention && !('studentCount' in result) && <small>共 {result.total} 人</small>}
            {attention && result && 'studentCount' in result && <small>{result.studentCount} 名学员
                {result.unknownCount ? ` · ${result.unknownCount} 名状态待核对` : ''}</small>}
            <div className={styles.actions}>
                {attention && result && 'studentCount' in result && <>
                    <a className={styles.shortcut} href="#workbench-todo-title">待我处理</a>
                    {result.items[0] && <button type="button" onClick={() => setSelected(result.items[0].id)}>
                        看学员详情
                    </button>}
                </>}
                {!attention && <button type="button" aria-expanded={filterOpen} aria-controls="roster-course-filter"
                    disabled={!result} onClick={() => setFilterOpen(open => !open)}>筛选</button>}
                {!attention && filterOpen && <select id="roster-course-filter" aria-label="按课程筛选" value={courseId}
                    onChange={event => filter(event.target.value)}>
                    <option value="">全部</option>
                    {courseId && !current && <option value={courseId}>当前课程</option>}
                    {result?.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
                </select>}
                {!attention && <button disabled={!result?.total || exporting} onClick={exportRows}>
                    {exporting ? '导出中…' : '导出'}</button>}
            </div>
        </header>
        {message && <p role="status">{message}</p>}
        {attention ? result && 'studentCount' in result ? <>
            <AttentionList result={result} open={setSelected} remind={setRecipient} />
            <Workbench key={`${tutorId}:${courseId}:${revision}`} summary={result} tutorId={tutorId}
                courseId={courseId} courses={result.courses} filter={filter} open={setSelected} refresh={refresh} />
        </> : result === null ? <p role="alert">读取失败，请稍后重试。</p>
            : <p role="status">正在读取工作台数据…</p>
            : result === null ? <p role="alert">读取失败，请稍后重试。</p>
                : !result ? <p role="status">正在读取名单…</p>
                    : 'studentCount' in result ? <AttentionList result={result} open={setSelected} remind={setRecipient} />
                        : <div className={styles.scroll}>
                <table aria-label="我负责的学员">
                    <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
                    <tbody>
                        {result.items.map(item => <tr key={item.id} onClick={() => setSelected(item.id)}>
                            <td><button aria-haspopup="dialog">{item.name}</button></td>
                            <td>{item.phase}</td><td>{item.studying}</td><td>{item.chapter}</td>
                            <td>{displayTime(item.updatedAt)}</td><td><Status value={item.status} /></td>
                        </tr>)}
                        {!result.items.length && <tr className={styles.emptyRow}>
                            <td colSpan={columns.length} role="status">暂无</td></tr>}
                    </tbody>
                </table>
                        </div>}
        {selected && <StudentDrawer id={selected} tutorId={tutorId} courseId={courseId} close={() => setSelected('')}
            removed={removed} denied={denied} remind={setRecipient} />}
        {recipient && <ReminderDialog recipient={recipient} tutorId={tutorId} courseId={courseId}
            close={() => setRecipient(undefined)} removed={removed} denied={denied} />}
    </section>;
}
