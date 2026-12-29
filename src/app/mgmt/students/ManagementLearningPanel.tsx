/** 部长查看单名学员当前选课版本的只读学习树。 */
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { readManagementStudentLearningProgress, type ManagementStudentLearningProgress } from '../../../api/generated';
import styles from './management-learning.module.css';

type Phase = 'basic' | 'mid' | 'high' | 'top';

const baseUrl = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const options = { baseUrl, cache: 'no-store' as const };
const supportedPhases = new Set<Phase>(['basic', 'mid', 'high', 'top']);
const phaseLabels: Record<Phase, string> = {
    basic: '初阶',
    mid: '中阶',
    high: '高阶',
    top: '卓越',
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPercent(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

/** 验证页面展示数据与会话、路径及锁定章节边界相符。 */
function validLearningProgress(
    value: unknown,
    managerId: string,
    studentId: string
): value is ManagementStudentLearningProgress {
    if (
        !isRecord(value) ||
        value.managerId !== managerId ||
        value.studentId !== studentId ||
        typeof value.studentName !== 'string' ||
        !value.studentName.trim() ||
        !Array.isArray(value.courses) ||
        value.courses.length === 0
    )
        return false;

    const courseIds = new Set<string>();
    for (const course of value.courses) {
        if (
            !isRecord(course) ||
            typeof course.courseId !== 'string' ||
            !course.courseId.trim() ||
            typeof course.courseName !== 'string' ||
            !course.courseName.trim() ||
            !(
                course.phase === null ||
                (typeof course.phase === 'string' && supportedPhases.has(course.phase as Phase))
            ) ||
            !isPercent(course.progressPercent) ||
            !(course.courseCompleted === null || typeof course.courseCompleted === 'boolean') ||
            !Array.isArray(course.chapters) ||
            courseIds.has(course.courseId)
        )
            return false;
        courseIds.add(course.courseId);

        const chapterIds = new Set<string>();
        for (const chapter of course.chapters) {
            if (
                !isRecord(chapter) ||
                typeof chapter.chapterId !== 'string' ||
                !chapter.chapterId.trim() ||
                typeof chapter.chapterName !== 'string' ||
                !chapter.chapterName.trim() ||
                typeof chapter.locked !== 'boolean' ||
                !Array.isArray(chapter.sections) ||
                chapterIds.has(chapter.chapterId)
            )
                return false;
            chapterIds.add(chapter.chapterId);
            if (chapter.locked) {
                if (chapter.progressPercent !== null || chapter.sections.length !== 0) return false;
            } else if (!isPercent(chapter.progressPercent)) return false;

            const sectionIds = new Set<string>();
            for (const section of chapter.sections) {
                if (
                    !isRecord(section) ||
                    typeof section.sectionId !== 'string' ||
                    !section.sectionId.trim() ||
                    typeof section.sectionName !== 'string' ||
                    !section.sectionName.trim() ||
                    !Array.isArray(section.tasks) ||
                    sectionIds.has(section.sectionId)
                )
                    return false;
                sectionIds.add(section.sectionId);

                const taskIds = new Set<string>();
                for (const task of section.tasks) {
                    if (
                        !isRecord(task) ||
                        typeof task.taskId !== 'string' ||
                        !task.taskId.trim() ||
                        typeof task.taskName !== 'string' ||
                        !task.taskName.trim() ||
                        !(
                            task.requirement === null ||
                            task.requirement === 'required' ||
                            task.requirement === 'optional'
                        ) ||
                        typeof task.done !== 'boolean' ||
                        taskIds.has(task.taskId)
                    )
                        return false;
                    taskIds.add(task.taskId);
                }
            }
        }
    }
    return true;
}

/**
 * 读取并呈现部长有权查看的学员当前学习版本。
 * 切换部长账号或学员时丢弃旧请求；此页没有任何写入控件。
 */
export default function ManagementLearningPanel({ managerId, studentId }: { managerId?: string; studentId: string }) {
    const router = useRouter();
    const [result, setResult] = useState<ManagementStudentLearningProgress>();
    const [failed, setFailed] = useState(false);
    const [notFound, setNotFound] = useState(false);
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        const manager = managerId ?? '';
        if (!manager) return;
        const controller = new AbortController();

        async function load() {
            const { response, data } = await readManagementStudentLearningProgress({
                ...options,
                path: { student_id: studentId },
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (response?.status === 401) {
                router.replace('/login');
                return;
            }
            if (response?.status === 403) {
                router.replace('/today');
                return;
            }
            if (response?.status === 404) {
                setNotFound(true);
                return;
            }
            if (!response?.ok || !data || !validLearningProgress(data, manager, studentId)) {
                throw new Error('部长学员学习响应无效');
            }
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
    }, [managerId, revision, router, studentId]);

    function retry() {
        setResult(undefined);
        setFailed(false);
        setNotFound(false);
        setLoading(true);
        setRevision((value) => value + 1);
    }

    return (
        <section className={styles.panel} aria-labelledby="management-learning-title" aria-busy={loading}>
            <Link className={styles.backLink} href="/mgmt/students">
                返回学生情况
            </Link>
            <header className={styles.header}>
                <div>
                    <p className={styles.eyebrow}>管理 / 学生情况</p>
                    <h2 id="management-learning-title">{result?.studentName ?? '学员学习进度'}</h2>
                    <p className={styles.note}>当前选课版本 · 只读</p>
                </div>
                <button type="button" disabled={loading} onClick={retry}>
                    重新读取
                </button>
            </header>

            {loading ? (
                <p className={styles.loading} role="status">
                    正在读取学员学习进度…
                </p>
            ) : notFound ? (
                <p className={styles.error} role="alert">
                    学员不在当前管理范围或学习记录不可用。
                </p>
            ) : failed ? (
                <div className={styles.error} role="alert">
                    <p>学习进度读取失败，未显示旧数据。</p>
                    <button type="button" onClick={retry}>
                        重试
                    </button>
                </div>
            ) : result ? (
                <div className={styles.courses}>
                    {result.courses.map((course) => (
                        <section className={styles.course} key={course.courseId}>
                            <header className={styles.courseHeader}>
                                <div>
                                    <h3>{course.courseName}</h3>
                                    <span>{course.phase ? phaseLabels[course.phase] : '阶段待核'}</span>
                                </div>
                                <div className={styles.courseStatus}>
                                    <span>必做进度 {course.progressPercent}%</span>
                                    <span>
                                        {course.courseCompleted === null
                                            ? '完成状态待核'
                                            : course.courseCompleted
                                              ? '已完成'
                                              : '未完成'}
                                    </span>
                                </div>
                            </header>
                            <progress
                                className={styles.progress}
                                max={100}
                                value={course.progressPercent}
                                aria-label={`${course.courseName}必做进度`}
                            />
                            {course.chapters.length ? (
                                <ol className={styles.chapters}>
                                    {course.chapters.map((chapter) => (
                                        <li key={chapter.chapterId}>
                                            <details className={styles.chapter}>
                                                <summary>
                                                    <span>{chapter.chapterName}</span>
                                                    <span>
                                                        {chapter.locked ? '未解锁' : `进度 ${chapter.progressPercent}%`}
                                                    </span>
                                                </summary>
                                                {chapter.locked ? (
                                                    <p className={styles.locked}>未解锁</p>
                                                ) : chapter.sections.length ? (
                                                    chapter.sections.map((section) => (
                                                        <section className={styles.section} key={section.sectionId}>
                                                            <h4>{section.sectionName}</h4>
                                                            <ul className={styles.tasks}>
                                                                {section.tasks.map((task) => (
                                                                    <li key={task.taskId}>
                                                                        <span>{task.taskName}</span>
                                                                        <span className={styles.taskMeta}>
                                                                            {task.requirement === 'required'
                                                                                ? '必做'
                                                                                : task.requirement === 'optional'
                                                                                  ? '选做'
                                                                                  : '要求待核'}
                                                                            <b data-done={task.done}>
                                                                                {task.done ? '已完成' : '未完成'}
                                                                            </b>
                                                                        </span>
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        </section>
                                                    ))
                                                ) : (
                                                    <p className={styles.note}>当前章节暂无任务明细。</p>
                                                )}
                                            </details>
                                        </li>
                                    ))}
                                </ol>
                            ) : (
                                <p className={styles.note}>当前版本暂无章节。</p>
                            )}
                        </section>
                    ))}
                </div>
            ) : null}
        </section>
    );
}
