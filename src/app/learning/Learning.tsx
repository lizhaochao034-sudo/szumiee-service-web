// 展示学员本人的课程和章节，保存勾选后从服务端重新读取进度。
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    readProgress,
    setChapter,
    setTask,
    type Chapter,
    type Course,
    type Progress,
    type Task,
} from '../../api/generated';
import HomeworkDraft from './HomeworkDraft';
import HomeworkHistory from './HomeworkHistory';
import ReportSteps from './ReportSteps';
import { reportStage } from './report-stage';
import styles from './learning.module.css';
import { reportTime } from '../report-period';

export type LearningSelection = {
    courseId?: string;
    chapterId?: string;
    levelId?: string;
    resumeId?: string;
};
type Save = (course: Course, chapter: Chapter, completed: boolean, taskId?: string) => void;

const PROGRESS_OPTIONS = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

function buildLearningLink(courseId: string, chapter?: string) {
    return { pathname: '/learning', query: { courseId, ...(chapter ? { chapter } : {}) } };
}

function areRequiredTasksDone(chapter: Chapter) {
    return (
        chapter['totalRequiredTasks'] > 0 &&
        chapter['completedRequiredTasks'] === chapter['totalRequiredTasks']
    );
}

// 管理后台维护的课程/章节内容和附件由接口返回，前端按可选字段校验并渲染。
type LearningResource = {
    id?: string | null;
    kind?: 'link' | 'file' | null;
    name: string;
    url: string;
    code?: string | null;
    memo?: string | null;
    fileName?: string | null;
    mediaType?: string | null;
    sizeBytes?: number | null;
};
type TaskDetails = Task & {
    resources?: unknown[] | null;
    estimatedMinutes?: number | null;
    countsTowardProgress?: boolean | null;
};
type ChapterDetails = Chapter & {
    description?: string | null;
    referenceNotes?: string | null;
    references?: unknown[] | null;
    referenceLinks?: unknown[] | null;
    no?: string | null;
};
type CourseDetails = Course & {
    description?: string | null;
    materialNotes?: string | null;
};

/** 数据库的作业名以「课程系列｜作业简称」返回时只取最后的作业简称，展示时再拼上所属课程名。 */
function getHomeworkLabel(name: string) {
    const parts = name
        .split(/[｜|]/)
        .map((part) => part.trim())
        .filter(Boolean);

    return parts[parts.length - 1] ?? name;
}

function isHttpUrl(value: string) {
    return /^https?:\/\//i.test(value.trim());
}

function getResourceHref(value: string) {
    const url = value.trim();

    if (isHttpUrl(url)) return url;
    if (url.startsWith('/') && !url.startsWith('//')) return `${PROGRESS_OPTIONS['baseUrl']}${url}`;
    return '';
}

/** 将后台资料规范成统一的链接/附件展示模型，未知或空项直接忽略。 */
function normalizeResource(item: unknown, position = 0): LearningResource | null {
    if (typeof item === 'string') {
        const value = item.trim();

        return value ? { name: value, url: value, kind: 'link', code: '' } : null;
    }
    if (!item || typeof item !== 'object') return null;
    const source = item as Record<string, unknown>;
    const pickText = (key: string) => (typeof source[key] === 'string' ? (source[key] as string).trim() : '');
    const firstText = (...keys: string[]) => keys.map(pickText).find(Boolean) ?? '';
    const kind: 'link' | 'file' = source['kind'] === 'file' ? 'file' : 'link';
    const url = firstText('url', 'href', 'link', 'address');
    const fileName = firstText('fileName', 'filename') || null;
    const name = firstText('name', 'title', 'label', 'text') || fileName || url;

    if (!name) return null;
    return {
        id: firstText('id') || `reference-${position + 1}`,
        kind,
        name,
        url,
        code: firstText('code', 'accessCode', 'password') || null,
        memo: firstText('memo', 'description') || null,
        fileName,
        mediaType: firstText('mediaType', 'media_type') || null,
        sizeBytes: typeof source['sizeBytes'] === 'number'
            ? source['sizeBytes']
            : typeof source['size_bytes'] === 'number'
              ? source['size_bytes']
              : null,
    };
}

function normalizeResources(items: unknown): LearningResource[] {
    if (!Array.isArray(items)) return [];
    return items.flatMap((item, position) => {
        const resource = normalizeResource(item, position);

        return resource ? [resource] : [];
    });
}

/** 任务级资料沿用课程资料结构；接口未返回或结构不完整时不提供空入口。 */
function getTaskResources(task: Task): LearningResource[] {
    return normalizeResources((task as TaskDetails)['resources']).filter((item) =>
        Boolean(getResourceHref(item.url))
    );
}

function getCourseResources(course: Course) {
    return normalizeResources(course['resources']);
}

/** 章节说明只读取管理后台配置；未配置时使用小节主题，不把统计结果冒充教师说明。 */
function getChapterGuide(chapter: Chapter) {
    const description = (chapter as ChapterDetails)['description']?.trim();

    if (description) return description;
    const topics = chapter['sections']
        .map((section) => section['topic'].trim())
        .filter(Boolean)
        .join(' ');

    if (topics) return topics;
    return '本章暂无补充说明。';
}

function getEstimatedMinutes(task: Task) {
    const value = (task as TaskDetails)['estimatedMinutes'];

    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** 是否计入进度以管理后台保存的 counts_toward_progress 为准，未返回时才兼容旧规则。 */
function isTaskCounted(task: Task) {
    const value = (task as TaskDetails)['countsTowardProgress'];

    if (typeof value === 'boolean') return value;
    return task['requirement'] === 'required';
}

/** 新接口返回规范化 references；未升级的环境仍可读取旧的 referenceLinks。 */
function getChapterReferences(chapter: Chapter) {
    const details = chapter as ChapterDetails;
    const references = details['references'];

    return normalizeResources(Array.isArray(references) ? references : details['referenceLinks']);
}

function getResourceFileType(item: LearningResource) {
    const source = item.fileName || item.name;
    const match = /\.([a-z0-9]+)$/i.exec(source);

    return match ? match[1].toUpperCase() : '';
}

function formatFileSize(size: number | null | undefined) {
    if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return '';
    if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    if (size >= 1024) return `${Math.ceil(size / 1024)} KB`;
    return `${size} B`;
}

/** 展示链接和上传附件；链接提供复制/跳转，附件提供受保护下载。 */
function ResourceList({
    items,
    label,
    compact = false,
}: {
    items: LearningResource[];
    label: string;
    compact?: boolean;
}) {
    const [feedback, setFeedback] = useState<{ index: number; ok: boolean } | null>(null);
    const feedbackTimer = useRef<number | null>(null);

    useEffect(
        () => () => {
            if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
        },
        []
    );

    const copyResourceUrl = async (item: LearningResource, index: number) => {
        let ok = false;
        const url = item.url.trim();

        try {
            if (!url || !navigator.clipboard) throw new Error('clipboard unavailable');
            await navigator.clipboard.writeText(url);
            ok = true;
        } catch {
            ok = false;
        }

        setFeedback({ index, ok });
        if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
        feedbackTimer.current = window.setTimeout(() => {
            setFeedback(null);
            feedbackTimer.current = null;
        }, 1800);
    };

    return (
        <>
            <ul
                className={[styles.resourceList, compact ? styles.resourceListCompact : '']
                    .filter(Boolean)
                    .join(' ')}
                aria-label={label}
            >
                {items.map((item, index) => {
                    const url = item.url.trim();
                    const href = getResourceHref(url);
                    const isFile = item.kind === 'file';
                    const state = feedback?.['index'] === index ? feedback : null;
                    const fileType = getResourceFileType(item);
                    const sizeText = formatFileSize(item.sizeBytes);

                    if (isFile) {
                        return (
                            <li className={styles.resourceRow} data-kind="file"
                                key={`${item.id ?? item.fileName ?? item.name}-${index}`}>
                                <div className={styles.resourceFileInfo}>
                                    <strong className={styles.resourceName}>
                                        {item.name || '未命名资料'}
                                    </strong>
                                    {item.memo && <p className={styles.resourceMemo}>{item.memo}</p>}
                                    {(fileType || sizeText || (item.fileName && item.fileName !== item.name)) && (
                                        <div className={styles.resourceFileMeta}>
                                            {fileType && (
                                                <span className={styles.resourceFileTag}>{fileType}</span>
                                            )}
                                            {item.fileName && item.fileName !== item.name && (
                                                <span className={styles.resourceFileName}>{item.fileName}</span>
                                            )}
                                            {sizeText && <span>{sizeText}</span>}
                                        </div>
                                    )}
                                </div>
                                <div className={styles.resourceActions}>
                                    {href ? (
                                        <a
                                            href={href}
                                            download={item.fileName || item.name}
                                            aria-label={`下载${item.name || '资料'}`}
                                        >
                                            下载
                                        </a>
                                    ) : (
                                        <button type="button" disabled>
                                            下载
                                        </button>
                                    )}
                                </div>
                            </li>
                        );
                    }

                    return (
                        <li className={styles.resourceRow} data-kind="link"
                            key={`${item.id ?? item.name}-${index}`}>
                            <div className={styles.resourceInfo}>
                                <strong className={styles.resourceName}>
                                    {item.name || '未命名资料'}
                                </strong>
                                <span className={styles.resourceUrl}>{url || '—'}</span>
                                {item.code && (
                                    <span className={styles.resourceCode}>提取码 {item.code}</span>
                                )}
                                {item.memo && <p className={styles.resourceMemo}>{item.memo}</p>}
                            </div>
                            <div className={styles.resourceActions}>
                                <button
                                    type="button"
                                    disabled={!url}
                                    title={`复制${item.name || '资料'}链接`}
                                    aria-label={`复制${item.name || '资料'}链接`}
                                    onClick={() => void copyResourceUrl(item, index)}
                                >
                                    {state ? (state.ok ? '已复制' : '复制失败') : '复制'}
                                </button>
                                {href ? (
                                    <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`跳转${item.name || '资料'}链接`}
                                    >
                                        跳转
                                    </a>
                                ) : (
                                    <button type="button" disabled>
                                        跳转
                                    </button>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <span className={styles.srOnly} role="status">
                {feedback ? (feedback['ok'] ? '资料链接已复制' : '复制失败，请手动复制网址') : ''}
            </span>
        </>
    );
}

/**
 * 根据当前选择显示课程列表或章节详情。
 *
 * @param props 公共导航确认的账号、主题，以及链接中的等级、课程和章节定位信息。
 * @returns 本人进度视图；快照不可用时显示占位或重试入口。
 */
export default function Learning({
    accountId,
    dark,
    courseId,
    chapterId,
    levelId,
    resumeId,
}: LearningSelection & {
    accountId: string;
    dark: boolean;
}) {
    const router = useRouter();
    const [snapshot, setSnapshot] = useState<Progress>();
    const [notice, setNotice] = useState('');
    const [hasLoadError, setHasLoadError] = useState(false);
    const [saving, setSaving] = useState(false);
    const isWriting = useRef(false);
    const latestRequestId = useRef(0);
    const pendingNotice = useRef('');

    const reloadProgress = useCallback(
        async (signal?: AbortSignal) => {
            const requestId = ++latestRequestId.current;
            const result = await readProgress({ ...PROGRESS_OPTIONS, signal });

            // 切换账号或开始保存后，旧请求即使晚到也不能覆盖新快照。
            if (signal?.aborted || requestId !== latestRequestId.current) return;
            if (result['response']?.['status'] === 401) {
                setSnapshot(undefined);
                router.replace('/login');
                return;
            }

            if (
                !result['data']?.['draftScope'] ||
                result['data']['draftScope'] !== accountId ||
                !Array.isArray(result['data']['levels'])
            ) {
                setHasLoadError(true);
                setSnapshot(undefined);
                return;
            }

            setHasLoadError(false);
            setNotice(pendingNotice.current);
            setSnapshot(result['data']);
        },
        [accountId, router]
    );

    useEffect(() => {
        const controller = new AbortController();

        queueMicrotask(() => {
            if (!controller.signal.aborted) void reloadProgress(controller.signal);
        });
        return () => controller.abort();
    }, [reloadProgress]);

    const save: Save = async (course, chapter, completed, taskId) => {
        // React 重新渲染前仍可能收到第二次点击，先用同步标记拦住重复提交。
        if (isWriting.current) return;
        isWriting.current = true;
        latestRequestId.current++;
        setSaving(true);
        setNotice('');
        const request = {
            ...PROGRESS_OPTIONS,
            query: { courseId: course['id'] },
            body: { completed, expectedVersion: chapter['version'] },
        };
        const path = { chapter_id: chapter['id'] };

        try {
            const result =
                taskId === undefined
                    ? await setChapter({ ...request, path })
                    : await setTask({ ...request, path: { ...path, task_id: taskId } });
            const status = result['response']?.['status'];

            if (status === 401) {
                setSnapshot(undefined);
                router.replace('/login');
                return;
            }

            let message = '';

            if (status === 409)
                message =
                    result['error']?.['detail'] === '等级申请已提交，必做任务已锁定'
                        ? '等级申请已提交，必做任务已锁定。'
                        : '另一处已更新进度，请核对后再勾选。';
            else if (status === 404) message = '该任务或章节已不可用。请核对当前课程。';
            else if (!result['data']) message = '未能确认保存结果。已重新读取，请核对当前勾选状态。';

            // 写入结果可能不确定，只回读最新进度，不自动重发勾选请求。
            pendingNotice.current = message;
            await reloadProgress();
        } finally {
            isWriting.current = false;
            setSaving(false);
        }
    };

    if (hasLoadError || !snapshot)
        return <LearningPlaceholder dark={dark} retry={hasLoadError ? reloadProgress : undefined} />;

    const levels = snapshot['levels'];
    const courses = levels.filter((level) => !level['locked']).flatMap((level) => level['courses']);

    // 旧链接可能只带章节编号；同一编号跨课程重复时不能默认选第一门。
    const matchingCourses = courses.filter(
        (course) =>
            (!courseId || course['id'] === courseId) &&
            (!chapterId || course['chapters'].some((chapter) => chapter['id'] === chapterId))
    );
    const hasSelection = Boolean(courseId || chapterId);
    const level = hasSelection
        ? levels.find((item) => item['courses'].includes(matchingCourses[0]))
        : levelId
          ? levels.find((item) => item['id'] === levelId)
          : levels.find((item) => !item['locked'] && item['courses'].length);
    const course = hasSelection ? matchingCourses[0] : level?.['courses'][0];
    const chapter = course?.['chapters'].find((item) => item['id'] === chapterId);
    const resumeIndex = course?.['chapters'].findIndex((item) => item['id'] === resumeId) ?? -1;
    const isInvalidSelection =
        (hasSelection && matchingCourses.length !== 1) || (levelId && !level) || level?.['locked'];

    return (
        <div className={styles.shell} data-dark={dark}>
            <div className={styles.content} role="region" aria-label="本人学习进度" aria-busy={saving}>
                <div
                    className={styles.heading}
                    data-chapter={chapter && !isInvalidSelection ? 'true' : undefined}
                >
                    {chapter && course && !isInvalidSelection && (
                        <Link
                            className={styles.backButton}
                            href={{
                                pathname: '/learning',
                                query: { courseId: course['id'], resume: chapter['id'] },
                            }}
                            aria-label="返回学习进度"
                            title="返回学习进度"
                        >
                            <span aria-hidden="true">‹</span>
                        </Link>
                    )}
                    <h1>{chapter && !isInvalidSelection ? chapter['name'] : '学习进度'}</h1>
                    {level && !isInvalidSelection && !chapter && (
                        <span>
                            {level['name']} · {level['progressPercent']}%
                        </span>
                    )}
                    {!chapter && course && !isInvalidSelection && resumeIndex >= 0 && (
                        <Link href={buildLearningLink(course['id'], resumeId)}>
                            继续第 {resumeIndex + 1} 章 →
                        </Link>
                    )}
                </div>
                {saving && (
                    <span role="status" className={styles.saving}>
                        保存中…
                    </span>
                )}
                {(isInvalidSelection || !course) && notice && <ProgressNotice message={notice} />}
                {isInvalidSelection ? (
                    <p>
                        链接失效或无法唯一确定章节。请从<Link href="/learning">学习进度</Link>重新选择课程。
                    </p>
                ) : !courses.length ? (
                    <p>暂未分配课程，请等待培养安排。</p>
                ) : chapter && course ? (
                    <ChapterDetail
                        {...{ chapter, course, saving, save, notice }}
                        levelName={level?.['name']}
                    />
                ) : (
                    <div className={styles.columns}>
                        <section>
                            <h2>等级</h2>
                            {levels.map((item) =>
                                item['locked'] ? (
                                    <span key={item['id']} className={styles.locked}>
                                        {item['name']} · 未解锁
                                    </span>
                                ) : (
                                    <Link
                                        key={item['id']}
                                        href={{ pathname: '/learning', query: { level: item['id'] } }}
                                        aria-current={item === level ? 'true' : undefined}
                                    >
                                        {item['name']}
                                        <small>{item['progressPercent']}%</small>
                                    </Link>
                                )
                            )}
                        </section>
                        <section>
                            <h2>课程</h2>
                            {level?.['courses'].map((item) => (
                                <Link
                                    key={item['id']}
                                    href={buildLearningLink(item['id'])}
                                    aria-current={item === course ? 'true' : undefined}
                                >
                                    {item['name']}
                                    <small>{item['progressPercent']}%</small>
                                </Link>
                            ))}
                        </section>
                        {course ? (
                            <CourseList
                                {...{ course, saving, save, notice }}
                                draftScope={snapshot['draftScope']}
                            />
                        ) : (
                            <p>该等级暂无课程。</p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

/**
 * 在身份或进度尚未确认时保留页面结构，不展示上个账号的数据。
 *
 * @param props 当前主题和可选的重试回调。
 * @returns 不含个人数据的学习进度占位视图。
 */
export function LearningPlaceholder({ dark, retry }: { dark: boolean; retry?: () => void }) {
    return (
        <div className={styles.shell} data-dark={dark}>
            <div className={styles.content} role="region" aria-label="本人学习进度" aria-busy={!retry}>
                <div className={styles.heading}>
                    <h1>学习进度</h1>
                </div>
                {retry && (
                    <p role="alert">
                        暂时无法读取学习进度。<button onClick={() => retry()}>重新读取</button>
                    </p>
                )}
                <div className={styles.columns}>
                    {['等级', '课程', '章节与大作业'].map((title) => (
                        <section key={title}>
                            <h2>{title}</h2>
                            <p>{retry ? '暂不可用' : '加载中…'}</p>
                        </section>
                    ))}
                </div>
            </div>
        </div>
    );
}

type Controls = { course: Course; saving: boolean; save: Save; notice: string };

function ProgressNotice({ message }: { message: string }) {
    const panel = useRef<HTMLDivElement>(null);

    useEffect(() => {
        panel.current?.scrollIntoView({ block: 'nearest' });
    }, [message]);

    return (
        <div ref={panel} className={styles.notice} role="status">
            <span aria-hidden="true">!</span>
            {message}
        </div>
    );
}

/** 展示服务端必做进度，独立呈现材料状态，避免把任务达标写成汇报通过。 */
function CourseList({ course, saving, save, notice, draftScope }: Controls & { draftScope: string }) {
    const details = course as CourseDetails;
    const description = details['description']?.trim();
    const materialNotes = details['materialNotes']?.trim();
    const resources = getCourseResources(course);

    return (
        <section>
            <h2>
                <span className={styles.courseName}>{course['name']}</span>
                {(course['ta'] || course['teacher']) && (
                    <span className={styles.courseContacts}>
                        {course['ta'] && <span>助教 {course['ta']}</span>}
                        {course['teacher'] && <span>讲师 {course['teacher']}</span>}
                    </span>
                )}
            </h2>
            {description && <p className={styles.courseIntro}>{description}</p>}
            <div className={styles.materialsBlock} role="group" aria-label={`${course['name']}课程资源与资料`}>
                <h3 className={styles.materialsHeading}>
                    课程资源与资料 <small>共 {resources.length} 项</small>
                </h3>
                {materialNotes && <p className={styles.materialsNote}>{materialNotes}</p>}
                {resources.length > 0 ? (
                    <ResourceList items={resources} label={`${course['name']}课程资料`} />
                ) : (
                    <p className={styles.materialsEmpty}>暂无课程资料</p>
                )}
            </div>
            {!course['chapters'].length && <p>暂未安排章节。</p>}
            {course['chapters'].map((chapter) => {
                const checked = areRequiredTasksDone(chapter);
                const locked = course['requiredTasksLocked'] !== false && chapter['totalRequiredTasks'] > 0;

                return (
                    <div className={styles.row} key={chapter['id']}>
                        <input
                            type="checkbox"
                            aria-label={`整章 ${chapter['name']}`}
                            checked={checked}
                            disabled={saving || locked || !chapter['totalRequiredTasks']}
                            onChange={() => save(course, chapter, !checked)}
                        />
                        <Link href={buildLearningLink(course['id'], chapter['id'])}>{chapter['name']}</Link>
                        {chapter['completedTasks'] > 0 && !checked && (
                            <button disabled={saving || locked} onClick={() => save(course, chapter, false)}>
                                清空本章
                            </button>
                        )}
                        <ProgressBar chapter={chapter} />
                    </div>
                );
            })}
            {notice && <ProgressNotice message={notice} />}
            {course['homework'] && (
                <HomeworkProgress course={course} homework={course['homework']} draftScope={draftScope} />
            )}
        </section>
    );
}

/** 优先按本人当次现场结论标出步骤。现场未过原因与材料审核意见分开展示。 */
function HomeworkProgress({
    course,
    homework,
    draftScope,
}: {
    course: Course;
    homework: NonNullable<Course['homework']>;
    draftScope: string;
}) {
    const rejection = homework['reportRejection'];
    const { step, label, badge, rejected } = reportStage(homework);
    const tone = rejected
        ? 'rejected'
        : homework['reportPassed']
          ? 'passed'
          : step === 4
            ? 'scheduled'
            : 'pending';

    return (
        <section className={styles.homework} aria-label="作业汇报进度">
            <div className={styles.reportTitle}>
                <strong>
                    {course['name']}-{getHomeworkLabel(homework['name'])}
                </strong>
                <span className={styles.status} data-tone={tone} data-rejected={rejected} title={label}>
                    {badge}
                </span>
                <div className={styles.reportActions}>
                    {step === 1 && (!rejected || homework['resubmitFrom']) && (
                        <HomeworkDraft
                            key={JSON.stringify([
                                draftScope,
                                course['id'],
                                homework['assignmentId'],
                                homework['resubmitFrom'],
                            ])}
                            course={course}
                            assignment={homework}
                            draftScope={draftScope}
                        />
                    )}
                    {homework['accountId'] === draftScope &&
                        !['未提交', 'none', 'draft', '草稿'].includes(homework['status'].trim()) && (
                            <HomeworkHistory
                                key={JSON.stringify([
                                    draftScope,
                                    course['id'],
                                    homework['assignmentId'],
                                    homework['submissionId'],
                                ])}
                                courseId={course['id']}
                                homework={homework}
                            />
                        )}
                </div>
            </div>
            {rejection && (
                <p className={styles.feedback}>
                    现场未通过原因：{rejection['reason'] ?? '原记录未填写，待核对'}
                </p>
            )}
            {homework['reviewComment'] && (
                <p className={styles.feedback}>审核意见：{homework['reviewComment']}</p>
            )}
            {homework['schedule'] && (
                <p className={styles.feedback}>
                    {homework['schedule']['batchName']}{' · '}
                    {reportTime(homework['schedule']['date'], homework['schedule']['period'])} · 评审助教
                    {homework['schedule']['assistantName'] ?? '未安排'}
                </p>
            )}
            <ReportSteps step={step} rejected={rejected} />
        </section>
    );
}

function ProgressBar({ chapter, showCount = true }: { chapter: Chapter; showCount?: boolean }) {
    return (
        <div className={styles.progress}>
            {showCount && (
                <small>
                    必做 {chapter['completedRequiredTasks']}/{chapter['totalRequiredTasks']}
                </small>
            )}
            <progress
                aria-label={`${chapter['name']}必做进度`}
                max={100}
                value={chapter['progressPercent']}
            />
            <span>{chapter['progressPercent']}%</span>
        </div>
    );
}

/** 单条任务勾选后回读快照；有任务资料才显示入口，资料弹窗同时可复制与跳转。 */
function TaskItem({
    course,
    chapter,
    task,
    saving,
    save,
    index,
}: {
    course: Course;
    chapter: Chapter;
    task: Task;
    saving: boolean;
    save: Save;
    index: number;
}) {
    const resources = getTaskResources(task);
    const modal = useRef<HTMLDialogElement>(null);
    const titleId = `task-resources-${task['id']}`;
    const minutes = getEstimatedMinutes(task);
    const progressText = isTaskCounted(task) ? '计入进度' : '不计入进度';

    return (
        <>
            <div className={`${styles.row} ${styles.taskRow}`} data-done={task['done'] ? 'true' : 'false'}>
                <span className={styles.taskNumber} aria-hidden="true">
                    {String(index).padStart(2, '0')}
                </span>
                <div className={styles.taskBody}>
                    <div className={styles.taskTitle}>
                        <strong className={styles.taskName}>{task['name']}</strong>
                        <em data-kind={task['requirement']}>
                            {task['requirement'] === 'required'
                                ? '必做'
                                : task['requirement'] === 'optional'
                                  ? '选做'
                                  : '未分类'}
                        </em>
                    </div>
                    <div className={styles.taskMeta}>
                        {minutes ? `预计 ${minutes} 分钟 · ` : ''}
                        {progressText}
                    </div>
                    {task['description'] && <p className={styles.taskDescription}>{task['description']}</p>}
                </div>
                <div className={styles.taskSide}>
                    {resources.length > 0 && (
                        <button
                            type="button"
                            className={styles.taskResourceButton}
                            onClick={() => modal.current?.showModal()}
                        >
                            查看资料
                        </button>
                    )}
                    <label className={styles.taskCheck}>
                        <input
                            type="checkbox"
                            checked={task['done']}
                            aria-label={task['name']}
                            disabled={
                                saving ||
                                (task['requirement'] === 'required' &&
                                    course['requiredTasksLocked'] !== false)
                            }
                            onChange={() => save(course, chapter, !task['done'], task['id'])}
                        />
                        <span>{task['done'] ? '已完成' : '未完成'}</span>
                    </label>
                </div>
            </div>
            {resources.length > 0 && (
                <dialog
                    ref={modal}
                    className={styles.draft}
                    aria-labelledby={titleId}
                    onClick={(event) => {
                        if (event.target === event.currentTarget) modal.current?.close();
                    }}
                >
                    <div className={styles.draftTitle}>
                        <strong id={titleId}>{task['name']} · 资料</strong>
                        <button
                            type="button"
                            aria-label="关闭任务资料"
                            onClick={() => modal.current?.close()}
                        >
                            ×
                        </button>
                    </div>
                    <div className={styles.draftBody}>
                        <ResourceList items={resources} label={`${task['name']}任务资料`} />
                    </div>
                </dialog>
            )}
        </>
    );
}

/** 展示管理后台配置的课程简介、说明、资料、附件和任务；切换章节时保留课程编号。 */
function ChapterDetail({
    course,
    chapter,
    levelName,
    saving,
    save,
    notice,
}: Controls & { chapter: Chapter; levelName?: string }) {
    const index = course['chapters'].indexOf(chapter);
    const previous = course['chapters'][index - 1];
    const next = course['chapters'][index + 1];
    const tasks = chapter['sections'].flatMap((section) => section['tasks']);
    const details = course as CourseDetails;
    const chapterDetails = chapter as ChapterDetails;
    const courseDescription = details['description']?.trim();
    const materialNotes = details['materialNotes']?.trim();
    const referenceNotes = chapterDetails['referenceNotes']?.trim();
    const courseResources = getCourseResources(course);
    const chapterReferences = getChapterReferences(chapter);

    return (
        <section className={styles.detail}>
            <aside className={styles.chapterAside} aria-label="课程基本信息与学习资料">
                <section className={styles.asideSection}>
                    <h2 className={styles.asideTitle}>课程简介</h2>
                    <p className={styles.asideMeta}>
                        {course['name']}
                        {levelName ? ` · ${levelName}` : ''}
                    </p>
                    <p className={styles.asideText}>{courseDescription || '暂无课程简介。'}</p>
                </section>
                <section className={styles.asideSection}>
                    <h2 className={styles.asideTitle}>本章说明</h2>
                    <p className={styles.asideText}>{getChapterGuide(chapter)}</p>
                </section>
                <section className={styles.asideSection}>
                    <h2 className={styles.asideTitle}>
                        课程资源与资料 <small>共 {courseResources.length} 项</small>
                    </h2>
                    {materialNotes && <p className={styles.asideNote}>{materialNotes}</p>}
                    {courseResources.length > 0 ? (
                        <ResourceList
                            items={courseResources}
                            label={`${course['name']}课程资源与资料`}
                            compact
                        />
                    ) : (
                        <p className={styles.asideEmpty}>暂无课程资料</p>
                    )}
                </section>
                <section className={styles.asideSection}>
                    <h2 className={styles.asideTitle}>
                        本章参考资料 <small>共 {chapterReferences.length} 项</small>
                    </h2>
                    {referenceNotes && <p className={styles.asideNote}>{referenceNotes}</p>}
                    {chapterReferences.length > 0 ? (
                        <ResourceList
                            items={chapterReferences}
                            label={`${chapter['name']}本章参考资料`}
                            compact
                        />
                    ) : (
                        <p className={styles.asideEmpty}>暂无参考资料</p>
                    )}
                </section>
            </aside>
            <div className={styles.detailMain}>
                <h2 className={styles.taskHeading}>
                    本章任务<small>{chapter['totalTasks']} 项</small>
                </h2>
                {!chapter['totalTasks'] && <p>本章暂无任务。</p>}
                {chapter['sections'].map((section) => (
                    <div key={section['id']} className={styles.taskSection}>
                        {section['topic'] && <p className={styles.sectionTopic}>{section['topic']}</p>}
                        {section['tasks'].map((task) => (
                            <TaskItem
                                key={task['id']}
                                index={tasks.findIndex((item) => item['id'] === task['id']) + 1}
                                {...{ course, chapter, task, saving, save }}
                            />
                        ))}
                    </div>
                ))}
                {notice && <ProgressNotice message={notice} />}
                <nav className={styles.chapterNav} aria-label="章节导航">
                    {previous ? (
                        <Link
                            className={styles.navButton}
                            href={buildLearningLink(course['id'], previous.id)}
                        >
                            ← 上一章
                        </Link>
                    ) : (
                        <button className={styles.navButton} type="button" disabled>
                            ← 上一章
                        </button>
                    )}
                    <ol className={styles.chapterNumbers} aria-label="章节序号">
                        {course['chapters'].map((item, position) => (
                            <li key={item['id']}>
                                <Link
                                    href={buildLearningLink(course['id'], item['id'])}
                                    aria-current={item['id'] === chapter['id'] ? 'page' : undefined}
                                    aria-label={`第 ${position + 1} 章${item['id'] === chapter['id'] ? '，当前章' : ''}`}
                                >
                                    {position + 1}
                                </Link>
                            </li>
                        ))}
                    </ol>
                    {next ? (
                        <Link className={styles.navButton} href={buildLearningLink(course['id'], next.id)}>
                            下一章 →
                        </Link>
                    ) : (
                        <button className={styles.navButton} type="button" disabled>
                            下一章 →
                        </button>
                    )}
                </nav>
            </div>
        </section>
    );
}
