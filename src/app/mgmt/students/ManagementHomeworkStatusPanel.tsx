/** 显示部长名册中的当前汇报申请，并独立筛选课程和流程状态。 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { readManagementHomeworkStatus, type ManagementHomeworkStatus } from '../../../api/generated';
import FilterMenu from '../../ta/FilterMenu';
import styles from './homework-status.module.css';

type HomeworkStatus = ManagementHomeworkStatus['items'][number]['status'];
type CourseFilter = string | null;
type StatusFilter = HomeworkStatus | 'all';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const options = { baseUrl, cache: 'no-store' as const };
const stepLabels = ['提交材料', '助教审核', '确定时间', '汇报通过'];
const statusLabels: Record<HomeworkStatus, string> = {
    pendingInspection: '待审核',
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
    if (!isRecord(data) || data.managerId !== managerId || !Array.isArray(data.courses) || !Array.isArray(data.items))
        return false;

    const courses = new Map<string, string>();
    for (const course of data.courses) {
        if (
            !isRecord(course) ||
            !isNonEmptyString(course.id) ||
            !isNonEmptyString(course.name) ||
            courses.has(course.id)
        )
            return false;
        courses.set(course.id, course.name);
    }

    const submissions = new Set<string>();
    const studentCourses = new Set<string>();
    for (const item of data.items) {
        if (
            !isRecord(item) ||
            !isNonEmptyString(item.submissionId) ||
            !isNonEmptyString(item.studentId) ||
            !isNonEmptyString(item.studentName) ||
            !isNonEmptyString(item.courseId) ||
            !isNonEmptyString(item.courseName) ||
            !isNonEmptyString(item.assignmentName) ||
            !supportedStatuses.has(item.status as HomeworkStatus) ||
            !isRecord(item.prerequisites) ||
            !isSafeStep(item.currentStep) ||
            typeof item.prerequisites.studyTasksComplete !== 'boolean' ||
            typeof item.prerequisites.materialReviewPassed !== 'boolean' ||
            typeof item.prerequisites.presentationPassed !== 'boolean' ||
            !(item.reportDate === null || isCalendarDate(item.reportDate))
        )
            return false;

        const status = item.status as HomeworkStatus;
        if (
            item.currentStep !== currentSteps[status] ||
            courses.get(item.courseId) !== item.courseName ||
            submissions.has(item.submissionId)
        )
            return false;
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
 * 展示部长可见的汇报申请、步骤进度及工程师等级认定前置检查。
 * 前置检查只提供提示，不会阻断大作业流程；组件依赖已核实的部长账号读取数据。
 * @param props 当前部长账号；尚未核实账号时保留页面结构但不发送查询。
 * @returns 部长汇报状态表、筛选和所选申请详情入口。
 */
export default function ManagementHomeworkStatusPanel({ managerId }: { managerId?: string }) {
    const router = useRouter();
    const [result, setResult] = useState<ManagementHomeworkStatus>();
    const [status, setStatus] = useState<StatusFilter>('all');
    const [courseId, setCourseId] = useState<CourseFilter>(null);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const manager = managerId ?? '';
        if (!manager) return;
        const controller = new AbortController();

        async function load() {
            const { response, data } = await readManagementHomeworkStatus({
                ...options,
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 403) return router.replace('/today');
            if (!data || !validHomeworkStatus(data, manager)) throw new Error();
            setCourseId((current) => (data.courses.some((course) => course.id === current) ? current : null));
            setResult(data);
        }

        load()
            .catch(() => {
                if (!controller.signal.aborted) setFailed(true);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [managerId, router]);

    const visibleItems = useMemo(
        () =>
            result?.items.filter(
                (item) =>
                    (courseId === null || item.courseId === courseId) && (status === 'all' || item.status === status)
            ) ?? [],
        [courseId, result, status]
    );
    const courseOptions = [
        { value: '', label: '全部课程' },
        ...(result?.courses.map((course) => ({ value: course.id, label: course.name })) ?? []),
    ];
    const statusOptions = [
        { value: '', label: '全部状态' },
        ...(Object.keys(statusLabels) as HomeworkStatus[]).map((value) => ({ value, label: statusLabels[value] })),
    ];

    return (
        <section className={styles.panel} aria-labelledby="management-homework-title" aria-busy={loading}>
            <header className={styles.header}>
                <h3 id="management-homework-title">③ 大作业汇报情况</h3>
                <div className={styles.filterControls}>
                    <FilterMenu
                        label="课程筛选"
                        triggerLabel="课程筛选"
                        options={courseOptions}
                        value={courseId ?? ''}
                        disabled={!result}
                        onChange={(value) => setCourseId(value || null)}
                    />
                    <FilterMenu
                        label="状态筛选"
                        triggerLabel="状态筛选"
                        options={statusOptions}
                        value={status === 'all' ? '' : status}
                        disabled={!result}
                        onChange={(value) => setStatus((value || 'all') as StatusFilter)}
                    />
                </div>
            </header>

            {failed && (
                <p className={styles.error} role="alert">
                    暂时无法读取汇报情况。
                </p>
            )}
            {!failed && loading && (
                <p className={styles.loading} role="status">
                    正在读取汇报情况…
                </p>
            )}
            <div className={styles.list}>
                <div className={styles.columnHead} aria-hidden="true">
                    <span>姓名</span>
                    <span>汇报进度</span>
                    <span>状态</span>
                </div>
                {result &&
                    visibleItems.map((item) => {
                        return (
                            <article className={styles.row} key={item.submissionId}>
                                <strong className={styles.student}>{item.studentName}</strong>
                                <div className={styles.progress}>
                                    <p className={styles.course}>{item.courseName}</p>
                                    <ol className={styles.flow} aria-label="四步汇报流程">
                                        {stepLabels.map((label, index) => {
                                            const step = index + 1;
                                            const stepState =
                                                item.status === 'passed' || step < item.currentStep
                                                    ? 'done'
                                                    : step === item.currentStep
                                                      ? 'current'
                                                      : 'upcoming';
                                            return (
                                                <li
                                                    key={label}
                                                    data-state={stepState}
                                                    aria-label={label}
                                                    title={label}
                                                    aria-current={stepState === 'current' ? 'step' : undefined}
                                                >
                                                    <span aria-hidden="true">{label}</span>
                                                </li>
                                            );
                                        })}
                                    </ol>
                                    <p className={styles.meta}>
                                        {statusLabels[item.status]}
                                        {item.reportDate && (
                                            <>
                                                {' '}
                                                · <time dateTime={item.reportDate}>{item.reportDate}</time>
                                            </>
                                        )}
                                    </p>
                                </div>
                                <span className={styles.badge} data-status={item.status}>
                                    {statusLabels[item.status]}
                                </span>
                            </article>
                        );
                    })}
            </div>
        </section>
    );
}
