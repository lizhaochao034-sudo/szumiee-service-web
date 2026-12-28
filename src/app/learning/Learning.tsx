'use client';

/** 按本人课程和章节定位读写，写入后重新获取服务端统计。 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readProgress, setChapter, setTask, type Chapter, type Course, type Progress, type Resource, type Task } from '../../api/generated';
import HomeworkDraft from './HomeworkDraft';
import HomeworkHistory from './HomeworkHistory';
import ReportSteps from './ReportSteps';
import { reportStage } from './report-stage';
import styles from './learning.module.css';
import { reportTime } from '../report-period';

export type LearningSelection = { courseId?: string; chapterId?: string; levelId?: string; resumeId?: string };
type Save = (course: Course, chapter: Chapter, completed: boolean, taskId?: string) => void;
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

function destination(courseId: string, chapter?: string) {
    return { pathname: '/learning', query: { courseId, ...(chapter ? { chapter } : {}) } };
}

function requiredDone(chapter: Chapter) {
    return chapter.totalRequiredTasks > 0 && chapter.completedRequiredTasks === chapter.totalRequiredTasks;
}

type TaskWithResources = Task & {
    resources?: Resource[] | null;
    estimatedMinutes?: number | null;
    countsTowardProgress?: boolean | null;
};
type ChapterWithDescription = Chapter & { description?: string | null };

/** 数据库的作业名以「课程系列｜作业简称」返回时只取最后的作业简称，展示时再拼上所属课程名。 */
function homeworkLabel(name: string) {
    const parts = name.split(/[｜|]/).map((part) => part.trim()).filter(Boolean);
    return parts[parts.length - 1] ?? name;
}

function isHttpUrl(value: string) {
    return /^https?:\/\//i.test(value.trim());
}

/** 任务级资料沿用课程资料结构；接口未返回或结构不完整时不提供空入口。 */
function taskResources(task: Task): Resource[] {
    const resources = (task as TaskWithResources).resources;
    if (!Array.isArray(resources)) return [];
    return resources.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const url = typeof item.url === 'string' ? item.url.trim() : '';
        const code = typeof item.code === 'string' ? item.code.trim() : '';
        return name && isHttpUrl(url) ? [{ name, url, code }] : [];
    });
}

/** 参考课程库的章节导学：优先用接口的章节说明/小节主题，缺失时用真实任务统计生成说明。 */
function chapterGuide(chapter: Chapter) {
    const description = (chapter as ChapterWithDescription).description?.trim();
    if (description) return description;
    const topics = chapter.sections.map((section) => section.topic.trim()).filter(Boolean).join(' ');
    if (topics) return topics;
    const tasks = chapter.sections.flatMap((section) => section.tasks);
    if (!tasks.length) return '本章暂无任务，可先阅读学习资料，为后续学习做准备。';
    const required = tasks.filter((task) => task.requirement === 'required').length;
    const optional = tasks.filter((task) => task.requirement === 'optional').length;
    const untyped = tasks.length - required - optional;
    const types = [`必做 ${required} 项`, `选做 ${optional} 项`];
    if (untyped) types.push(`未分类 ${untyped} 项`);
    return `本章共 ${tasks.length} 项任务，其中${types.join('、')}。建议先完成必做任务，再按自己的节奏完成选做练习。`;
}

function taskMinutes(task: Task) {
    const value = (task as TaskWithResources).estimatedMinutes;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** 靠左展示资料名称、网址和提取码，靠右提供复制与跳转。 */
function ResourceList({ items, label }: { items: Resource[]; label: string }) {
    const [feedback, setFeedback] = useState<{ index: number; ok: boolean } | null>(null);
    const timer = useRef<number | null>(null);

    useEffect(() => () => {
        if (timer.current !== null) window.clearTimeout(timer.current);
    }, []);

    const copy = async (item: Resource, index: number) => {
        let ok = false;
        try {
            if (!item.url.trim() || !navigator.clipboard) throw new Error('clipboard unavailable');
            await navigator.clipboard.writeText(item.url.trim());
            ok = true;
        } catch {
            ok = false;
        }
        setFeedback({ index, ok });
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
            setFeedback(null);
            timer.current = null;
        }, 1800);
    };

    return <>
        <ul className={styles.resourceList} aria-label={label}>
            {items.map((item, index) => {
                const url = item.url.trim();
                const state = feedback?.index === index ? feedback : null;
                return <li className={styles.resourceRow} key={`${item.name}-${index}`}>
                    <div className={styles.resourceInfo}>
                        <strong className={styles.resourceName}>{item.name || '未命名资料'}</strong>
                        <span className={styles.resourceUrl}>{url || '—'}</span>
                        {item.code && <span className={styles.resourceCode}>提取码 {item.code}</span>}
                    </div>
                    <div className={styles.resourceActions}>
                        <button type="button" disabled={!url} title={`复制${item.name || '资料'}链接`}
                            aria-label={`复制${item.name || '资料'}链接`} onClick={() => void copy(item, index)}>
                            {state ? (state.ok ? '已复制' : '复制失败') : '复制'}
                        </button>
                        {isHttpUrl(url) ? <a href={url} target="_blank" rel="noopener noreferrer"
                            aria-label={`跳转${item.name || '资料'}链接`}>跳转</a>
                            : <button type="button" disabled>跳转</button>}
                    </div>
                </li>;
            })}
        </ul>
        <span className={styles.srOnly} role="status">
            {feedback ? (feedback.ok ? '资料链接已复制' : '复制失败，请手动复制网址') : ''}
        </span>
    </>;
}

/** 使用公共导航核实的身份与主题，只有本人快照可用于显示和编辑。 */
export default function Learning({ accountId, dark, courseId, chapterId, levelId, resumeId }: LearningSelection & {
    accountId: string; dark: boolean;
}) {
    const router = useRouter();
    const [snapshot, setSnapshot] = useState<Progress>();
    const [notice, setNotice] = useState('');
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const writing = useRef(false);
    const requestNumber = useRef(0);
    const pendingNotice = useRef('');

    const reload = useCallback(async (signal?: AbortSignal) => {
        const request = ++requestNumber.current;
        const result = await readProgress({ ...options, signal });

        if (signal?.aborted || request !== requestNumber.current) return;
        if (result.response?.status === 401) {
            setSnapshot(undefined);
            router.replace('/login');
            return;
        }
        if (!result.data?.draftScope || result.data.draftScope !== accountId || !Array.isArray(result.data.levels)) {
            setFailed(true);
            setSnapshot(undefined);
            return;
        }
        setFailed(false);
        setNotice(pendingNotice.current);
        setSnapshot(result.data);
    }, [accountId, router]);

    useEffect(() => {
        const controller = new AbortController();
        queueMicrotask(() => {
            if (!controller.signal.aborted) void reload(controller.signal);
        });
        return () => controller.abort();
    }, [reload]);

    const save: Save = async (course, chapter, completed, taskId) => {
        if (writing.current) return;
        writing.current = true;
        requestNumber.current++;
        setSaving(true);
        setNotice('');
        const request = {
            ...options, query: { courseId: course.id }, body: { completed, expectedVersion: chapter.version },
        };
        const path = { chapter_id: chapter.id };

        try {
            const result = taskId === undefined ? await setChapter({ ...request, path })
                : await setTask({ ...request, path: { ...path, task_id: taskId } });
            const status = result.response?.status;

            if (status === 401) {
                setSnapshot(undefined);
                router.replace('/login');
                return;
            }
            let message = '';
            if (status === 409) message = result.error?.detail === '等级申请已提交，必做任务已锁定'
                ? '等级申请已提交，必做任务已锁定。' : '另一处已更新进度，请核对后再勾选。';
            else if (status === 404) message = '该任务或章节已不可用。请核对当前课程。';
            else if (!result.data) message = '未能确认保存结果。已重新读取，请核对当前勾选状态。';
            pendingNotice.current = message;
            await reload();
        } finally {
            writing.current = false;
            setSaving(false);
        }
    };

    if (failed || !snapshot) return <LearningPlaceholder dark={dark} retry={failed ? reload : undefined} />;

    const levels = snapshot.levels;
    const courses = levels.filter((level) => !level.locked).flatMap((level) => level.courses);
    const matches = courses.filter((course) => (!courseId || course.id === courseId) &&
        (!chapterId || course.chapters.some((chapter) => chapter.id === chapterId)));
    const selected = Boolean(courseId || chapterId);
    const level = selected ? levels.find((item) => item.courses.includes(matches[0]))
        : levelId ? levels.find((item) => item.id === levelId)
        : levels.find((item) => !item.locked && item.courses.length);
    const course = selected ? matches[0] : level?.courses[0];
    const chapter = course?.chapters.find((item) => item.id === chapterId);
    const resumeIndex = course?.chapters.findIndex((item) => item.id === resumeId) ?? -1;
    const invalid = (selected && matches.length !== 1) || (levelId && !level) || level?.locked;

    return <div className={styles.shell} data-dark={dark}>
        <div className={styles.content} role="region" aria-label="本人学习进度" aria-busy={saving}>
            <div className={styles.heading} data-chapter={chapter && !invalid ? 'true' : undefined}>
                {chapter && course && !invalid && <Link className={styles.backButton} href={{ pathname: '/learning',
                    query: { courseId: course.id, resume: chapter.id } }} aria-label="返回学习进度" title="返回学习进度">
                    <span aria-hidden="true">‹</span></Link>}
                <h1>{chapter && !invalid ? chapter.name : '学习进度'}</h1>
                {level && !invalid && !chapter && <span>{level.name} · {level.progressPercent}%</span>}
                {!chapter && course && !invalid && resumeIndex >= 0 &&
                    <Link href={destination(course.id, resumeId)}>继续第 {resumeIndex + 1} 章 →</Link>}
            </div>
            {saving && <span role="status" className={styles.saving}>保存中…</span>}
            {(invalid || !course) && notice && <ProgressNotice message={notice} />}
            {invalid ? <p>链接失效或无法唯一确定章节。请从<Link href="/learning">学习进度</Link>重新选择课程。</p>
                : !courses.length ? <p>暂未分配课程，请等待培养安排。</p>
                : chapter && course ? <ChapterDetail {...{ chapter, course, saving, save, notice }} />
                : <div className={styles.columns}>
                    <section><h2>等级</h2>{levels.map((item) => item.locked
                        ? <span key={item.id} className={styles.locked}>{item.name} · 未解锁</span>
                        : <Link key={item.id} href={{ pathname: '/learning', query: { level: item.id } }}
                            aria-current={item === level ? 'true' : undefined}>
                            {item.name}<small>{item.progressPercent}%</small></Link>)}</section>
                    <section><h2>课程</h2>{level?.courses.map((item) =>
                        <Link key={item.id} href={destination(item.id)} aria-current={item === course ? 'true' : undefined}>
                            {item.name}<small>{item.progressPercent}%</small></Link>)}</section>
                    {course ? <CourseList {...{ course, saving, save, notice }} draftScope={snapshot.draftScope} />
                        : <p>该等级暂无课程。</p>}
                </div>}
        </div>
    </div>;
}

/** 保留学习页结构，等待本人课程或重试时不展示上个账号的内容。 */
export function LearningPlaceholder({ dark, retry }: { dark: boolean; retry?: () => void }) {
    return <div className={styles.shell} data-dark={dark}>
        <div className={styles.content} role="region" aria-label="本人学习进度" aria-busy={!retry}>
            <div className={styles.heading}><h1>学习进度</h1></div>
            {retry && <p role="alert">暂时无法读取学习进度。<button onClick={() => retry()}>重新读取</button></p>}
            <div className={styles.columns}>
                {['等级', '课程', '章节与大作业'].map(title => <section key={title}>
                    <h2>{title}</h2><p>{retry ? '暂不可用' : '加载中…'}</p>
                </section>)}
            </div>
        </div>
    </div>;
}

type Controls = { course: Course; saving: boolean; save: Save; notice: string };

function ProgressNotice({ message }: { message: string }) {
    const panel = useRef<HTMLDivElement>(null);

    useEffect(() => {
        panel.current?.scrollIntoView({ block: 'nearest' });
    }, [message]);

    return <div ref={panel} className={styles.notice} role="status">
        <span aria-hidden="true">!</span>{message}
    </div>;
}

/** 展示服务端必做进度，独立呈现材料状态，避免把任务达标写成汇报通过。 */
function CourseList({ course, saving, save, notice, draftScope }: Controls & { draftScope: string }) {
    return <section>
        <h2>
            <span className={styles.courseName}>{course.name}</span>
            {(course.ta || course.teacher) && <span className={styles.courseContacts}>
                {course.ta && <span>助教 {course.ta}</span>}
                {course.teacher && <span>讲师 {course.teacher}</span>}
            </span>}
        </h2>
        {course.resources.length > 0 && <ResourceList items={course.resources} label={`${course.name}课程资料`} />}
        {!course.chapters.length && <p>暂未安排章节。</p>}
        {course.chapters.map((chapter) => {
            const checked = requiredDone(chapter);
            const locked = course.requiredTasksLocked !== false && chapter.totalRequiredTasks > 0;

            return <div className={styles.row} key={chapter.id}>
                <input type="checkbox" aria-label={`整章 ${chapter.name}`} checked={checked}
                    disabled={saving || locked || !chapter.totalRequiredTasks}
                    onChange={() => save(course, chapter, !checked)} />
                <Link href={destination(course.id, chapter.id)}>{chapter.name}</Link>
                {chapter.completedTasks > 0 && !checked && <button disabled={saving || locked}
                    onClick={() => save(course, chapter, false)}>清空本章</button>}
                <ProgressBar chapter={chapter} />
            </div>;
        })}
        {notice && <ProgressNotice message={notice} />}
        {course.homework && <HomeworkProgress course={course} homework={course.homework} draftScope={draftScope} />}
    </section>;
}

/** 优先按本人当次现场结论标出步骤。现场未过原因与材料审核意见分开展示。 */
function HomeworkProgress({ course, homework, draftScope }: {
    course: Course; homework: NonNullable<Course['homework']>; draftScope: string;
}) {
    const rejection = homework.reportRejection;
    const { step, label, badge, rejected } = reportStage(homework);
    const tone = rejected ? 'rejected' : homework.reportPassed ? 'passed' : step === 4 ? 'scheduled' : 'pending';

    return <section className={styles.homework} aria-label="作业汇报进度">
        <div className={styles.reportTitle}>
            <strong>{course.name}-{homeworkLabel(homework.name)}</strong>
            <span className={styles.status} data-tone={tone} data-rejected={rejected} title={label}>{badge}</span>
            <div className={styles.reportActions}>
                {step === 1 && (!rejected || homework.resubmitFrom) && <HomeworkDraft
                    key={JSON.stringify([draftScope, course.id, homework.assignmentId, homework.resubmitFrom])}
                    course={course} assignment={homework} draftScope={draftScope} />}
                {homework.accountId === draftScope && !['未提交', 'none', 'draft', '草稿'].includes(homework.status.trim()) &&
                    <HomeworkHistory key={JSON.stringify([draftScope, course.id, homework.assignmentId, homework.submissionId])}
                        courseId={course.id} homework={homework} />}
            </div>
        </div>
        {rejection && <p className={styles.feedback}>现场未通过原因：{rejection.reason ?? '原记录未填写，待核对'}</p>}
        {homework.reviewComment && <p className={styles.feedback}>审核意见：{homework.reviewComment}</p>}
        {homework.schedule && <p className={styles.feedback}>
                {homework.schedule.batchName} · {reportTime(homework.schedule.date, homework.schedule.period)} · 评审助教{homework.schedule.assistantName ?? '未安排'}
        </p>}
        <ReportSteps step={step} rejected={rejected} />
    </section>;
}

function ProgressBar({ chapter, showCount = true }: { chapter: Chapter; showCount?: boolean }) {
    return <div className={styles.progress}>
        {showCount && <small>必做 {chapter.completedRequiredTasks}/{chapter.totalRequiredTasks}</small>}
        <progress aria-label={`${chapter.name}必做进度`} max={100} value={chapter.progressPercent} />
        <span>{chapter.progressPercent}%</span>
    </div>;
}

/** 单条任务勾选后回读快照；有任务资料才显示入口，资料弹窗同时可复制与跳转。 */
function TaskItem({ course, chapter, task, saving, save, index }: {
    course: Course; chapter: Chapter; task: Task; saving: boolean; save: Save; index: number;
}) {
    const resources = taskResources(task);
    const modal = useRef<HTMLDialogElement>(null);
    const titleId = `task-resources-${task.id}`;
    const minutes = taskMinutes(task);
    const progressText = task.requirement === 'required' ? '计入进度'
        : task.requirement === 'optional' ? '不计入进度' : '未分类';

    return <>
        <div className={`${styles.row} ${styles.taskRow}`} data-done={task.done ? 'true' : 'false'}>
            <span className={styles.taskNumber} aria-hidden="true">{String(index).padStart(2, '0')}</span>
            <div className={styles.taskBody}>
                <div className={styles.taskTitle}>
                    <strong className={styles.taskName}>{task.name}</strong>
                    <em data-kind={task.requirement}>{task.requirement === 'required' ? '必做'
                        : task.requirement === 'optional' ? '选做' : '未分类'}</em>
                </div>
                <div className={styles.taskMeta}>{minutes ? `预计 ${minutes} 分钟 · ` : ''}{progressText}</div>
                {task.description && <p className={styles.taskDescription}>{task.description}</p>}
            </div>
            <div className={styles.taskSide}>
                {resources.length > 0 && <button type="button" className={styles.taskResourceButton}
                    onClick={() => modal.current?.showModal()}>查看资料</button>}
                <label className={styles.taskCheck}>
                    <input type="checkbox" checked={task.done} aria-label={task.name}
                        disabled={saving || (task.requirement === 'required' && course.requiredTasksLocked !== false)}
                        onChange={() => save(course, chapter, !task.done, task.id)} />
                    <span>{task.done ? '已完成' : '未完成'}</span>
                </label>
            </div>
        </div>
        {resources.length > 0 && <dialog ref={modal} className={styles.draft} aria-labelledby={titleId}
            onClick={(event) => { if (event.target === event.currentTarget) modal.current?.close(); }}>
            <div className={styles.draftTitle}>
                <strong id={titleId}>{task.name} · 资料</strong>
                <button type="button" aria-label="关闭任务资料" onClick={() => modal.current?.close()}>×</button>
            </div>
            <div className={styles.draftBody}><ResourceList items={resources} label={`${task.name}任务资料`} /></div>
        </dialog>}
    </>;
}

/** 只更新当前任务，前后章链接始终带上所属课程。 */
function ChapterDetail({ course, chapter, saving, save, notice }: Controls & { chapter: Chapter }) {
    const index = course.chapters.indexOf(chapter);
    const previous = course.chapters[index - 1];
    const next = course.chapters[index + 1];
    const tasks = chapter.sections.flatMap((section) => section.tasks);
    const references = course.resources ?? [];

    return <section className={styles.detail}>
        <aside className={styles.chapterAside} aria-label="本章说明与学习资料">
            <section className={styles.asideSection}>
                <h2 className={styles.asideTitle}>本章说明</h2>
                <p className={styles.asideText}>{chapterGuide(chapter)}</p>
            </section>
            <section className={styles.asideSection}>
                <h2 className={styles.asideTitle}>学习资料 <small>共 {references.length} 项</small></h2>
                {references.length > 0 ? <ul className={styles.asideResourceList}>
                    {references.map((item, position) => <li key={`${item.name}-${position}`} className={styles.asideResourceItem}>
                        {isHttpUrl(item.url) ? <a className={styles.asideResourceLink} href={item.url.trim()}
                            target="_blank" rel="noopener noreferrer">{item.name || '未命名资料'} <span aria-hidden="true">↗</span></a>
                            : <span>{item.name || '未命名资料'}</span>}
                        {item.code && <small className={styles.asideResourceCode}>提取码 {item.code}</small>}
                    </li>)}
                </ul> : <p className={styles.asideEmpty}>暂无学习资料</p>}
                {references.length > 0 && <p className={styles.asideFootnote}>课程共享资料，适用于本章及后续学习。</p>}
            </section>
        </aside>
        <div className={styles.detailMain}>
            <div className={`${styles.row} ${styles.detailProgress}`}>
                <ProgressBar chapter={chapter} showCount={false} />
            </div>
            <h2 className={styles.taskHeading}>本章任务<small>{chapter.totalTasks} 项</small></h2>
            {!chapter.totalTasks && <p>本章暂无任务。</p>}
            {chapter.sections.map((section) => <div key={section.id} className={styles.taskSection}>
                {section.topic && <p className={styles.sectionTopic}>{section.topic}</p>}
                {section.tasks.map((task) => <TaskItem key={task.id} index={tasks.findIndex((item) => item.id === task.id) + 1}
                    {...{ course, chapter, task, saving, save }} />)}
            </div>)}
            {notice && <ProgressNotice message={notice} />}
            <nav className={styles.chapterNav} aria-label="章节导航">
                {previous ? <Link className={styles.navButton} href={destination(course.id, previous.id)}>← 上一章</Link>
                    : <button className={styles.navButton} type="button" disabled>← 上一章</button>}
                <ol className={styles.chapterNumbers} aria-label="章节序号">
                    {course.chapters.map((item, position) => <li key={item.id}>
                        <Link href={destination(course.id, item.id)} aria-current={item.id === chapter.id ? 'page' : undefined}
                            aria-label={`第 ${position + 1} 章${item.id === chapter.id ? '，当前章' : ''}`}>{position + 1}</Link>
                    </li>)}
                </ol>
                {next ? <Link className={styles.navButton} href={destination(course.id, next.id)}>下一章 →</Link>
                    : <button className={styles.navButton} type="button" disabled>下一章 →</button>}
            </nav>
        </div>
    </section>;
}
