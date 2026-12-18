/** 显示部长名册中的当前汇报申请，并独立筛选课程和流程状态。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    readManagementHomeworkStatus,
    type ManagementHomeworkStatus,
} from '../../../api/generated';
import styles from './homework-status.module.css';

type HomeworkStatus = ManagementHomeworkStatus['items'][number]['status'];
type CourseFilter = string | null;
type StatusFilter = HomeworkStatus | 'all';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const options = { baseUrl, cache: 'no-store' as const };
const stepLabels = ['提交材料', '助教检验', '确定时间', '汇报通过'];
const statusLabels: Record<HomeworkStatus, string> = {
    pendingInspection: '待检验',
    pendingSchedule: '待排期',
    pendingPresentation: '待汇报',
    passed: '已通过',
};
const currentSteps: Record<HomeworkStatus, number> = {
    pendingInspection: 2,
    pendingSchedule: 3,
    pendingPresentation: 4,
    passed: 4,
};
const supportedStatuses = new Set<HomeworkStatus>(Object.keys(statusLabels) as HomeworkStatus[]);

/** 判断接口响应是否为可安全展示的部长当前申请快照。 */
function validHomeworkStatus(data: unknown, managerId: string): data is ManagementHomeworkStatus {
    if (!isRecord(data) || data.managerId !== managerId
        || !Array.isArray(data.courses) || !Array.isArray(data.items)) return false;

    const courses = new Map<string, string>();
    for (const course of data.courses) {
        if (!isRecord(course) || !isNonEmptyString(course.id) || !isNonEmptyString(course.name)
            || courses.has(course.id)) return false;
        courses.set(course.id, course.name);
    }

    const submissions = new Set<string>();
    const studentCourses = new Set<string>();
    for (const item of data.items) {
        if (!isRecord(item) || !isNonEmptyString(item.submissionId) || !isNonEmptyString(item.studentId)
            || !isNonEmptyString(item.studentName) || !isNonEmptyString(item.courseId)
            || !isNonEmptyString(item.courseName) || !isNonEmptyString(item.assignmentName)
            || !supportedStatuses.has(item.status as HomeworkStatus)
            || !isRecord(item.prerequisites) || !isSafeStep(item.currentStep)
            || typeof item.prerequisites.studyTasksComplete !== 'boolean'
            || typeof item.prerequisites.materialReviewPassed !== 'boolean'
            || typeof item.prerequisites.presentationPassed !== 'boolean'
            || !(item.reportDate === null || isCalendarDate(item.reportDate))) return false;

        const status = item.status as HomeworkStatus;
        if (item.currentStep !== currentSteps[status]
            || courses.get(item.courseId) !== item.courseName
            || submissions.has(item.submissionId)) return false;
        if ((status === 'pendingPresentation' || status === 'passed') !== (item.reportDate !== null)) return false;

        const studentCourse = `${item.studentId}\u0000${item.courseId}`;
        if (studentCourses.has(studentCourse)) return false;
        submissions.add(item.submissionId);
        studentCourses.add(studentCourse);
    }
    return true;
}

/** 确认响应字段为非空文本，避免将缺失身份或名称显示为有效记录。 */
function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

/** 确认数值步骤处于四步流程范围内。 */
function isSafeStep(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 2 && value <= 4;
}

/** 拒绝格式正确但日历上不存在的汇报日期。 */
function isCalendarDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** 仅接受普通 JSON 对象，避免数组和 null 被误当成接口记录。 */
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 展示当前已提交的汇报申请、四步进度与等级认证前置检查。
 * 前置检查只用于等级认证，不阻止大作业流程；课程和状态筛选互不依赖阶段矩阵。
 * @param props 当前部长账号，用于核对申请快照归属。
 */
export default function ManagementHomeworkStatusPanel({ managerId }: { managerId: string }) {
    const router = useRouter();
    const [result, setResult] = useState<ManagementHomeworkStatus>();
    const [status, setStatus] = useState<StatusFilter>('all');
    const [courseId, setCourseId] = useState<CourseFilter>(null);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);
    const courseControl = useRef<HTMLSelectElement>(null);
    const statusControl = useRef<HTMLSelectElement>(null);

    useEffect(() => {
        const controller = new AbortController();

        async function load() {
            const { response, data } = await readManagementHomeworkStatus({
                ...options,
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 403) return router.replace('/today');
            if (!data || !validHomeworkStatus(data, managerId)) throw new Error();
            setCourseId(current => data.courses.some(course => course.id === current) ? current : null);
            setResult(data);
        }

        load().catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [managerId, revision, router]);

    const visibleItems = useMemo(() => result?.items.filter(item =>
        (courseId === null || item.courseId === courseId)
        && (status === 'all' || item.status === status)) ?? [], [courseId, result, status]);
    const selectedCourse = result?.courses.find(course => course.id === courseId);

    function reload() {
        setResult(undefined);
        setFailed(false);
        setLoading(true);
        setRevision(value => value + 1);
    }

    return <section className={styles.panel} aria-labelledby="management-homework-title" aria-busy={loading}>
        <header className={styles.header}>
            <h3 id="management-homework-title">③ 大作业汇报情况</h3>
            {result && <span className={styles.headerCount}>{result.items.length} 份申请</span>}
            <button type="button" disabled={loading} onClick={reload}>重新读取</button>
            <div className={styles.filterControls}>
                <select ref={courseControl} aria-label="按课程筛选大作业汇报" value={courseId ?? ''}
                    disabled={!result} data-filtered={selectedCourse !== undefined}
                    onChange={event => setCourseId(event.currentTarget.value || null)}>
                    <option value="">全部课程</option>
                    {result?.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
                </select>
                <select ref={statusControl} aria-label="按汇报状态筛选" value={status}
                    data-filtered={status !== 'all'}
                    onChange={event => setStatus(event.currentTarget.value as StatusFilter)}>
                    <option value="all">全部状态</option>
                    {(Object.keys(statusLabels) as HomeworkStatus[]).map(value =>
                        <option key={value} value={value}>{statusLabels[value]}</option>)}
                </select>
            </div>
        </header>

        <div className={styles.filterSummary} role="group" aria-label="当前汇报筛选">
            {selectedCourse ? <button type="button" aria-label={`清除课程筛选：${selectedCourse.name}`}
                onClick={() => { setCourseId(null); courseControl.current?.focus(); }}>
                {selectedCourse.name} <span aria-hidden="true">×</span>
            </button> : <span>全部课程</span>}
            {status === 'all' ? <span>全部状态</span>
                : <button type="button" aria-label={`清除状态筛选：${statusLabels[status]}`}
                    onClick={() => { setStatus('all'); statusControl.current?.focus(); }}>
                    {statusLabels[status]} <span aria-hidden="true">×</span>
                </button>}
        </div>
        <p className={styles.note}>前置检查仅用于等级认证，不作为大作业提交或汇报门槛。</p>

        {failed ? <p className={styles.error} role="alert">汇报情况暂时无法读取；请重新读取。</p>
            : !result ? <p className={styles.loading} role="status">正在读取汇报情况…</p>
                : !result.items.length ? <p className={styles.empty}>暂无已提交的汇报申请。</p>
                    : !visibleItems.length ? <p className={styles.empty}>暂无符合筛选条件的申请。</p>
                        : <>
                            <p className={styles.scope} role="status">显示 {visibleItems.length} / {result.items.length} 份申请</p>
                            <div className={styles.list}>
                                <div className={styles.columnHead} aria-hidden="true">
                                    <span>姓名</span><span>汇报进度</span><span>前置检查</span><span>状态</span>
                                </div>
                                {visibleItems.map(item => {
                                    const checks = item.prerequisites;
                                    const complete = checks.studyTasksComplete && checks.materialReviewPassed
                                        && checks.presentationPassed;
                                    const checkTitle = `学习任务${checks.studyTasksComplete ? '已完成' : '未完成'}；材料检验${checks.materialReviewPassed ? '已通过' : '未通过'}；现场汇报${checks.presentationPassed ? '已通过' : '未通过'}`;
                                    return <article className={styles.row} key={item.submissionId}>
                                        <strong className={styles.student}>{item.studentName}</strong>
                                        <div className={styles.progress}>
                                            <p className={styles.course}>{item.courseName} · {item.assignmentName}</p>
                                            <ol className={styles.flow} aria-label="四步汇报流程">
                                                {stepLabels.map((label, index) => {
                                                    const step = index + 1;
                                                    const stepState = item.status === 'passed' || step < item.currentStep
                                                        ? 'done' : step === item.currentStep ? 'current' : 'upcoming';
                                                    return <li key={label} data-state={stepState}
                                                        aria-current={stepState === 'current' ? 'step' : undefined}>
                                                        {label}
                                                    </li>;
                                                })}
                                            </ol>
                                            <p className={styles.meta}>
                                                第 {item.currentStep} 步 · {statusLabels[item.status]} · 汇报日期：{item.reportDate ?? '待排期'}
                                            </p>
                                        </div>
                                        <div className={styles.precheck} title={checkTitle}>
                                            <span>前置检查</span>
                                            <strong data-complete={complete}>{complete ? '已完成' : '未完成'}</strong>
                                        </div>
                                        <span className={styles.badge} data-status={item.status}>
                                            {statusLabels[item.status]}
                                        </span>
                                    </article>;
                                })}
                            </div>
                        </>}
    </section>;
}
