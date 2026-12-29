/** 展示部长可见的阶段人数和状态分布，不把虚拟关注样本当作业务数据。 */
'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    readManagementAttention,
    readManagementStudentMatrix,
    readManagementStudentOverview,
    type ManagementAttentionItem,
    type ManagementAttentionList,
    type ManagementStudentMatrix,
    type ManagementStudentOverview,
} from '../../../api/generated';
import ManagementReminderDialog from './ManagementReminderDialog';
import styles from './overview.module.css';

type Phase = 'basic' | 'mid' | 'high' | 'top';
type PhaseFilter = Phase | 'all';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const options = { baseUrl, cache: 'no-store' as const };
const phases: { id: PhaseFilter; label: string }[] = [
    { id: 'all', label: '全部阶段' },
    { id: 'basic', label: '初阶' },
    { id: 'mid', label: '中阶' },
    { id: 'high', label: '高阶' },
    { id: 'top', label: '卓越' },
];
// 空矩阵仍按原型保留课程列骨架；有真实矩阵列时始终以接口返回的课程为准。
const prototypeColumns: Record<PhaseFilter, string[]> = {
    all: [
        'C 语言',
        '电路设计与焊接',
        '51 单片机',
        'STM32',
        '现代医学电子仪器原理与设计',
        '医学数字信号处理',
        '医用仪器软件设计（Qt）',
        '嵌入式软件方向',
        '软件+AI 方向',
        '硬件方向',
        '准产品训练（五参数监护系统）',
    ],
    basic: ['C 语言', '电路设计与焊接', '51 单片机', 'STM32'],
    mid: ['现代医学电子仪器原理与设计', '医学数字信号处理', '医用仪器软件设计（Qt）'],
    high: ['嵌入式软件方向', '软件+AI 方向', '硬件方向'],
    top: ['准产品训练（五参数监护系统）'],
};

const matrixStateLabels = {
    completed: '已完成',
    inProgress: '在学',
    notStarted: '未开始',
    unknown: '待核对',
} as const;
const matrixStateSymbols: Partial<Record<keyof typeof matrixStateLabels, string>> = {
    completed: '✓',
    inProgress: '●',
    notStarted: '○',
};
const matrixStatuses = new Set(['正常', '偏慢', '更快', '停滞', '待核对']);
const supportedPhases = new Set<Phase>(['basic', 'mid', 'high', 'top']);

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validOverview(data: unknown, phase: Phase | null): data is ManagementStudentOverview {
    if (!isRecord(data) || !isRecord(data.statusCounts) || !isRecord(data.attention)) return false;
    const result = data as ManagementStudentOverview;
    const counts = result.statusCounts;
    const values = counts && [counts.completed, counts.inProgress, counts.notStarted, counts.unknown];
    return (
        result.phase === phase &&
        Number.isSafeInteger(result.memberCount) &&
        result.memberCount >= 0 &&
        Number.isSafeInteger(result.unknownPhaseMemberCount) &&
        result.unknownPhaseMemberCount >= 0 &&
        result.unknownPhaseMemberCount <= result.memberCount &&
        (phase === null || result.unknownPhaseMemberCount === 0) &&
        Array.isArray(values) &&
        values.every((value) => Number.isSafeInteger(value) && value >= 0) &&
        values.reduce((sum, value) => sum + value, 0) === result.memberCount &&
        result.attention?.status === 'thresholdPending' &&
        result.attention.count === null
    );
}

function validAttention(data: unknown, managerId: string): data is ManagementAttentionList {
    if (!isRecord(data) || !Array.isArray(data.items)) return false;
    const result = data as ManagementAttentionList;
    if (
        result.managerId !== managerId ||
        String(result.source) !== 'database' ||
        result.thresholdStatus !== 'thresholdPending' ||
        result.count !== null ||
        !Number.isSafeInteger(result.unknownCount) ||
        result.unknownCount < 0 ||
        typeof result.truncated !== 'boolean' ||
        result.items.length > 6
    )
        return false;

    const studentIds = new Set<string>();
    return result.items.every((item: unknown): item is ManagementAttentionItem => {
        if (
            !isRecord(item) ||
            typeof item.studentId !== 'string' ||
            !item.studentId.trim() ||
            typeof item.studentName !== 'string' ||
            !item.studentName.trim() ||
            (item.status !== '停滞' && item.status !== '偏慢') ||
            (item.studyStatus !== '在学' && item.studyStatus !== '无在学课程' && item.studyStatus !== '待核对') ||
            !Array.isArray(item.studyingCourses) ||
            !(
                item.updatedAt === null ||
                (typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt)))
            ) ||
            studentIds.has(item.studentId)
        )
            return false;
        const courseIds = new Set<string>();
        const validCourses = item.studyingCourses.every((course: unknown) => {
            if (
                !isRecord(course) ||
                typeof course.courseId !== 'string' ||
                !course.courseId.trim() ||
                typeof course.courseName !== 'string' ||
                !course.courseName.trim() ||
                !(
                    course.currentChapterName === null ||
                    (typeof course.currentChapterName === 'string' && course.currentChapterName.trim())
                ) ||
                courseIds.has(course.courseId)
            )
                return false;
            courseIds.add(course.courseId);
            return true;
        });
        if (!validCourses || (item.studyStatus === '在学') !== item.studyingCourses.length > 0) return false;
        studentIds.add(item.studentId);
        return true;
    });
}

function formatAttentionTime(value: string | null) {
    if (value === null) return '待核对';
    return new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).format(new Date(value));
}

function validMatrix(data: unknown, phase: Phase | null): data is ManagementStudentMatrix {
    if (!isRecord(data)) return false;
    const result = data as ManagementStudentMatrix;
    if (result.phase !== phase || !Array.isArray(result.courses) || !Array.isArray(result.students)) return false;
    const courseIds = new Set<string>();
    for (const course of result.courses) {
        if (
            !isRecord(course) ||
            typeof course.id !== 'string' ||
            !course.id.trim() ||
            typeof course.name !== 'string' ||
            !course.name.trim() ||
            !(
                course.phase === null ||
                (typeof course.phase === 'string' && supportedPhases.has(course.phase as Phase))
            ) ||
            (phase !== null && course.phase !== phase) ||
            courseIds.has(course.id)
        )
            return false;
        courseIds.add(course.id);
    }

    const studentIds = new Set<string>();
    for (const student of result.students) {
        if (
            !isRecord(student) ||
            typeof student.studentId !== 'string' ||
            !student.studentId.trim() ||
            typeof student.name !== 'string' ||
            !student.name.trim() ||
            typeof student.status !== 'string' ||
            !matrixStatuses.has(student.status) ||
            !Array.isArray(student.duties) ||
            !student.duties.length ||
            !student.duties.every((duty: unknown) => typeof duty === 'string' && duty.trim()) ||
            new Set(student.duties).size !== student.duties.length ||
            !Array.isArray(student.cells) ||
            studentIds.has(student.studentId)
        )
            return false;
        studentIds.add(student.studentId);

        const cellIds = new Set<string>();
        for (const cell of student.cells) {
            if (
                !isRecord(cell) ||
                typeof cell.courseId !== 'string' ||
                !courseIds.has(cell.courseId) ||
                typeof cell.state !== 'string' ||
                !Object.hasOwn(matrixStateLabels, cell.state) ||
                cellIds.has(cell.courseId)
            )
                return false;
            cellIds.add(cell.courseId);
        }
    }
    return true;
}

function matrixCell(student: ManagementStudentMatrix['students'][number], courseId: string) {
    return student.cells.find((cell) => cell.courseId === courseId);
}

/**
 * 读取并呈现当前部长的学生概览、阶段矩阵和正式关注数据。
 * 拒绝只有 virtual 来源的关注样本；阶段切换时取消旧请求。
 * 矩阵行支持鼠标导航，姓名链接保留键盘导航并阻止重复跳转。
 *
 * @param managerId 当前登录部长的账号标识，用于校验回包归属。
 * @returns 数据库支持的学生概览、关注名单及阶段课程矩阵。
 */
export default function ManagementOverviewPanel({ managerId }: { managerId?: string }) {
    const router = useRouter();
    const [phase, setPhase] = useState<PhaseFilter>('basic');
    const [matrix, setMatrix] = useState<ManagementStudentMatrix>();
    const [attention, setAttention] = useState<ManagementAttentionList>();
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [attentionFailed, setAttentionFailed] = useState(false);
    const [attentionLoading, setAttentionLoading] = useState(true);
    const [attentionRevision, setAttentionRevision] = useState(0);
    const [reminding, setReminding] = useState<ManagementAttentionItem | null>(null);
    const [remindedStudentIds, setRemindedStudentIds] = useState<string[]>([]);
    const selectedPhase = phase === 'all' ? null : phase;

    function choosePhase(next: PhaseFilter) {
        if (next === phase) return;
        setPhase(next);
        setMatrix(undefined);
        setFailed(false);
        setLoading(true);
    }

    function reloadAttention() {
        setAttention(undefined);
        setAttentionFailed(false);
        setAttentionLoading(true);
        setAttentionRevision((value) => value + 1);
    }

    useEffect(() => {
        const manager = managerId ?? '';
        if (!manager) return;
        const controller = new AbortController();

        async function load() {
            const [{ response: overviewResponse, data: overviewData }, { response: matrixResponse, data: matrixData }] =
                await Promise.all([
                    readManagementStudentOverview({
                        ...options,
                        query: selectedPhase ? { phase: selectedPhase } : {},
                        signal: controller.signal,
                    }),
                    readManagementStudentMatrix({
                        ...options,
                        query: selectedPhase ? { phase: selectedPhase } : {},
                        signal: controller.signal,
                    }),
                ]);
            if (controller.signal.aborted) return;
            if ([overviewResponse, matrixResponse].some((response) => response?.status === 401)) {
                return router.replace('/login');
            }
            if ([overviewResponse, matrixResponse].some((response) => response?.status === 403)) {
                return router.replace('/today');
            }
            if (
                !overviewData ||
                !validOverview(overviewData, selectedPhase) ||
                !matrixData ||
                !validMatrix(matrixData, selectedPhase)
            )
                throw new Error();
            setMatrix(matrixData);
        }

        load()
            .catch(() => {
                if (!controller.signal.aborted) setFailed(true);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [managerId, router, selectedPhase]);

    useEffect(() => {
        const manager = managerId ?? '';
        if (!manager) return;
        const controller = new AbortController();

        async function loadAttention() {
            const { response, data } = await readManagementAttention({ ...options, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (response?.status === 401) return router.replace('/login');
            if (response?.status === 403) return router.replace('/today');
            if (!data || !validAttention(data, manager)) throw new Error();
            setAttention(data);
        }

        loadAttention()
            .catch(() => {
                if (!controller.signal.aborted) setAttentionFailed(true);
            })
            .finally(() => {
                if (!controller.signal.aborted) setAttentionLoading(false);
            });
        return () => controller.abort();
    }, [attentionRevision, managerId, router]);

    const scaffold = !!matrix && !matrix.courses.length;
    const matrixColumns = matrix?.courses.length
        ? matrix.courses.map((course) => ({ id: course.id, name: course.name }))
        : scaffold
          ? (prototypeColumns[phase] ?? []).map((name, index) => ({ id: `scaffold-${index}`, name }))
          : [];

    return (
        <>
            <section className={styles.panel} aria-labelledby="management-students-title" aria-busy={loading}>
                <header className={styles.header}>
                    <h1 id="management-students-title">学生情况</h1>
                </header>

                <section
                    className={styles.attentionSection}
                    aria-labelledby="management-attention-title"
                    aria-busy={attentionLoading}
                >
                    <header className={styles.attentionHeader}>
                        <h2 id="management-attention-title">① 需要关注</h2>
                    </header>
                    {attentionFailed ? (
                        <p className={styles.error} role="alert">
                            暂时无法读取关注名单。
                        </p>
                    ) : attentionLoading || !attention ? (
                        <p className={styles.loading} role="status">
                            正在读取关注名单…
                        </p>
                    ) : (
                        <>
                            {!!attention.items.length && (
                                <ul className={styles.attentionList}>
                                    {attention.items.map((item) => {
                                        const learningHref = `/mgmt/students/${encodeURIComponent(
                                            item.studentId
                                        )}/learning`;
                                        const courseSummary =
                                            item.studyStatus === '在学'
                                                ? item.studyingCourses
                                                      .map((course) =>
                                                          [
                                                              course.courseName,
                                                              course.currentChapterName ?? '当前章待核对',
                                                          ].join(' · ')
                                                      )
                                                      .join('；')
                                                : item.studyStatus === '待核对'
                                                  ? '在学课程待核对'
                                                  : '—';
                                        return (
                                            <li key={item.studentId} data-status={item.status}>
                                                <Link
                                                    className={styles.attentionName}
                                                    href={learningHref}
                                                    aria-label={`查看${item.studentName}的学习进度`}
                                                >
                                                    {item.studentName}
                                                </Link>
                                                <p className={styles.attentionCourses} aria-label="在学课程和当前章">
                                                    {courseSummary}
                                                </p>
                                                <span className={styles.attentionStatus}>{item.status}</span>
                                                <span className={styles.attentionUpdated}>
                                                    最后更新{' '}
                                                    <time dateTime={item.updatedAt ?? undefined}>
                                                        {formatAttentionTime(item.updatedAt)}
                                                    </time>
                                                </span>
                                                <button
                                                    type="button"
                                                    className={styles.attentionRemind}
                                                    aria-label={`提醒${item.studentName}`}
                                                    disabled={remindedStudentIds.includes(item.studentId)}
                                                    onClick={() => setReminding(item)}
                                                >
                                                    {remindedStudentIds.includes(item.studentId)
                                                        ? '今日已提醒'
                                                        : '提醒'}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                            {attention.truncated && <p className={styles.note}>仅展示排序靠前的 6 名学员。</p>}
                        </>
                    )}
                </section>

                <section className={styles.matrixSection} aria-labelledby="management-matrix-title" aria-busy={loading}>
                    <header className={styles.matrixHeader}>
                        <h2 id="management-matrix-title">② 学员情况</h2>
                        <span>✓ 已完成 · ● 在学 · ○ 未开始</span>
                    </header>
                    <div className={styles.filters} role="group" aria-label="按学习阶段筛选">
                        {phases.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={phase === item.id}
                                onClick={() => choosePhase(item.id)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    {failed && (
                        <p className={styles.error} role="alert">
                            暂时无法读取学生情况。
                        </p>
                    )}
                    {!failed && loading && (
                        <p className={styles.loading} role="status">
                            正在读取学生情况…
                        </p>
                    )}
                    <div className={styles.matrixScroll}>
                        <table className={styles.matrix} aria-label="阶段课程矩阵">
                            <thead>
                                <tr>
                                    <th scope="col">姓名</th>
                                    {matrixColumns.map((course) => (
                                        <th scope="col" key={course.id}>
                                            {course.name}
                                        </th>
                                    ))}
                                    <th scope="col">状态</th>
                                    <th scope="col">担任职务</th>
                                </tr>
                            </thead>
                            <tbody>
                                {matrix?.students.map((student) => {
                                    const learningHref = `/mgmt/students/${encodeURIComponent(
                                        student.studentId
                                    )}/learning`;
                                    return (
                                        <tr
                                            key={student.studentId}
                                            className={styles.studentRow}
                                            onClick={(event) => {
                                                const target = event.target;
                                                if (
                                                    target instanceof Element &&
                                                    target.closest('a,button,input,select,textarea')
                                                )
                                                    return;
                                                router.push(learningHref);
                                            }}
                                        >
                                            <th scope="row">
                                                <Link
                                                    className={styles.studentLink}
                                                    href={learningHref}
                                                    onClick={(event) => event.stopPropagation()}
                                                    aria-label={`查看${student.name}的学习进度`}
                                                >
                                                    {student.name}
                                                </Link>
                                            </th>
                                            {matrix.courses.map((course) => {
                                                const cell = matrixCell(student, course.id);
                                                const label = cell ? matrixStateLabels[cell.state] : '未关联';
                                                const symbol = cell ? matrixStateSymbols[cell.state] : '○';
                                                return (
                                                    <td
                                                        key={course.id}
                                                        data-state={cell?.state ?? 'notEnrolled'}
                                                        aria-label={`${course.name}：${label}`}
                                                    >
                                                        {symbol ? <span aria-hidden="true">{symbol}</span> : label}
                                                    </td>
                                                );
                                            })}
                                            <td className={styles.matrixStatusCell}>
                                                <span className={styles.matrixStatus} data-status={student.status}>
                                                    {student.status}
                                                </span>
                                            </td>
                                            <td className={styles.dutyCell}>{student.duties.join('、')}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            </section>
            {reminding && (
                <ManagementReminderDialog
                    key={`${managerId}:${reminding.studentId}`}
                    managerId={managerId ?? ''}
                    recipient={reminding}
                    close={() => setReminding(null)}
                    removed={() => {
                        setReminding(null);
                        reloadAttention();
                    }}
                    sent={(studentId) =>
                        setRemindedStudentIds((current) =>
                            current.includes(studentId) ? current : [...current, studentId]
                        )
                    }
                />
            )}
        </>
    );
}
