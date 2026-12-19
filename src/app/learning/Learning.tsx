'use client';

/** 按本人课程和章节定位读写，写入后重新获取服务端统计。 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readProgress, setChapter, setTask, type Chapter, type Course, type Progress } from '../../api/generated';
import HomeworkDraft from './HomeworkDraft';
import HomeworkHistory from './HomeworkHistory';
import ReportSteps from './ReportSteps';
import { reportStage } from './report-stage';
import styles from './learning.module.css';

export type LearningSelection = { courseId?: string; chapterId?: string; levelId?: string; resumeId?: string };
type Save = (course: Course, chapter: Chapter, completed: boolean, taskId?: string) => void;
const options = { baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '', cache: 'no-store' } as const;

function destination(courseId: string, chapter?: string) {
    return { pathname: '/learning', query: { courseId, ...(chapter ? { chapter } : {}) } };
}

function requiredDone(chapter: Chapter) {
    return chapter.totalRequiredTasks > 0 && chapter.completedRequiredTasks === chapter.totalRequiredTasks;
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
            <div className={styles.heading}>
                <h1>{chapter && !invalid ? chapter.name : '学习进度'}</h1>
                {level && !invalid && <span>{level.name} · {level.progressPercent}%</span>}
                {chapter && course && !invalid && <Link href={{ pathname: '/learning',
                    query: { courseId: course.id, resume: chapter.id } }}>← 返回学习进度</Link>}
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

const completionTime = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** 课程和章节均照录账号中的逐课完成状态，不用进度、汇报或时间推断结论。 */
function CourseCompletion({ course }: { course: Course }) {
    const completed = course.courseCompleted === true;
    const finished = completed && course.courseFinishedAt;
    const text = completed ? '课程已完成' : course.courseCompleted === false ? '课程未完成' : '课程完成状态待核对';

    return <p className={styles.completion} data-complete={completed}>
        <span>{text}</span>
        {finished && <time dateTime={finished}> · 完成时间 {completionTime.format(new Date(finished))}（上海时间）</time>}
        {course.requiredTasksLocked !== false && <span>{course.requiredTasksLocked
            ? ' · 等级申请已提交，必做已锁定，选做仍可修改。' : ' · 等级申请范围待核对，必做暂不可修改。'}</span>}
    </p>;
}

/** 展示服务端必做进度，独立呈现材料状态，避免把任务达标写成汇报通过。 */
function CourseList({ course, saving, save, notice, draftScope }: Controls & { draftScope: string }) {
    return <section>
        <h2>{course.name}{(course.ta || course.teacher) && <small>
            {[course.ta && `助教 ${course.ta}`, course.teacher && `讲师 ${course.teacher}`].filter(Boolean).join(' · ')}
        </small>}</h2>
        <CourseCompletion course={course} />
        {course.resources.map((item, index) => <p key={index}>
            {/^https?:\/\//i.test(item.url) ? <a href={item.url} target="_blank" rel="noopener noreferrer">
                {item.name}</a> : item.name} {item.code && `提取码 ${item.code}`}</p>)}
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

    return <section className={styles.homework} aria-label="大作业汇报进度">
        <div className={styles.reportTitle}>
            <strong>大作业 · {homework.name}</strong>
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
            {homework.schedule.batchName} · {homework.schedule.date} · 评审助教{homework.schedule.assistantName ?? '未安排'}
        </p>}
        <ReportSteps step={step} rejected={rejected} />
    </section>;
}

function ProgressBar({ chapter }: { chapter: Chapter }) {
    return <div className={styles.progress}>
        <small>必做 {chapter.completedRequiredTasks}/{chapter.totalRequiredTasks}</small>
        <progress aria-label={`${chapter.name}必做进度`} max={100} value={chapter.progressPercent} />
        <span>{chapter.progressPercent}%</span>
    </div>;
}

/** 只更新当前任务，前后章链接始终带上所属课程。 */
function ChapterDetail({ course, chapter, saving, save, notice }: Controls & { chapter: Chapter }) {
    const index = course.chapters.indexOf(chapter);
    const previous = course.chapters[index - 1];
    const next = course.chapters[index + 1];

    return <section className={styles.detail}>
        <div className={styles.row}><b>{course.name} · 第 {index + 1} 章 / 共 {course.chapters.length} 章</b>
            <ProgressBar chapter={chapter} /></div>
        {course.ta && <p>助教　{course.ta}</p>}
        <CourseCompletion course={course} />
        <h2>本章任务</h2>
        {!chapter.totalTasks && <p>本章暂无任务。</p>}
        {chapter.sections.map((section) => <div key={section.id}>
            {section.topic && <p>{section.topic}</p>}
            {section.tasks.map((task) => <label key={task.id} className={styles.row}>
                <input type="checkbox" checked={task.done} aria-label={task.name}
                    disabled={saving || (task.requirement === 'required' && course.requiredTasksLocked !== false)}
                    onChange={() => save(course, chapter, !task.done, task.id)} />
                <span>{task.name}{task.description && <small>{task.description}</small>}</span>
                <em data-kind={task.requirement}>{task.requirement === 'required' ? '必做'
                    : task.requirement === 'optional' ? '选做' : '未分类'}</em>
            </label>)}
        </div>)}
        {notice && <ProgressNotice message={notice} />}
        <nav>{previous ? <Link href={destination(course.id, previous.id)}>← 上一章</Link>
            : <button disabled>← 上一章</button>}
            {next ? <Link href={destination(course.id, next.id)}>下一章 →</Link>
                : <button disabled>下一章 →</button>}</nav>
    </section>;
}
