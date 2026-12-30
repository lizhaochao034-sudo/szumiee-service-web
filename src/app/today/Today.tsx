'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    readApplications,
    readCertificates,
    readEligibility,
    readMyMessageCount,
    readProgress,
    readReviewQueue,
    readStaffRoster,
    type InboxCount,
    type RosterMember,
    type Eligibility,
    type MyApplications,
    type MyCertificates,
    type Progress,
} from '../../api/generated';
import AchievementPanel from '../achievements/AchievementPanel';
import ChatSheet from '../history/ChatSheet';
import HistoryPanel from '../history/HistoryPanel';
import LevelPanel from '../level/LevelPanel';
import Learning, { LearningPlaceholder, type LearningSelection } from '../learning/Learning';
import MessagePanel from '../messages/MessagePanel';
import PlanPanel from '../plan/PlanPanel';
import ProfilePanel from '../profile/ProfilePanel';
import SettingsPanel from '../settings/SettingsPanel';
import { usePreferences } from '../settings/usePreferences';
import appearance from '../settings/appearance.module.css';
import TodoPanel from '../todos/TodoPanel';
import { useTodos } from '../todos/useTodos';
import ReviewPanel from '../ta/review/ReviewPanel';
import StudentsPanel from '../ta/students/StudentsPanel';
import CandidatePanel from '../mgmt/publish/CandidatePanel';
import MinisterPanel from '../mgmt/cert/MinisterPanel';
import ManagementHomeworkStatusPanel from '../mgmt/students/ManagementHomeworkStatusPanel';
import ManagementOverviewPanel from '../mgmt/students/ManagementOverviewPanel';
import ManagementLearningPanel from '../mgmt/students/ManagementLearningPanel';
import { notifySessionChange, watchSessionChange } from '../session-change';
import PendingPanel from './PendingPanel';
import NavIcon from './NavIcon';
import styles from './today.module.css';

type Scope = 'ta' | 'department_head';
type Identity = { id: string; name: string; role_label?: string; menu_scopes?: string[] };
type Roster = { scope: Scope; members?: RosterMember[]; failed?: boolean };
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const titles = { ta: '我负责的学员', department_head: '学生情况' };
const levelNames = { basic: '初阶', mid: '中阶', high: '高阶', top: '卓越' };
// 新个人服务没有消息模块；确认 404 后本页壳不再重复请求未读数，旧 API 不受影响。
let messageCountUnsupported = false;

/** 基础名单缺少账号或姓名时整份重读，避免展示半份名单或将同一学员重复计数。 */
function validRoster(items?: RosterMember[]): items is RosterMember[] {
    return (
        Array.isArray(items) &&
        items.every(
            (item) =>
                typeof item?.id === 'string' && item.id.trim() && typeof item.name === 'string' && item.name.trim()
        ) &&
        new Set(items.map((item) => item.id)).size === items.length
    );
}

/** 仅列出本人各级唯一且已生效的记录，待终审和重复记录均不推断为已认定。 */
function grantedLevels(applications?: MyApplications) {
    if (!applications?.available) return '';
    return Object.entries(levelNames)
        .flatMap(([level, name]) => {
            const records = applications.items.filter((item) => item.level === level);
            return records.length === 1 && records[0].status === 'granted' ? [name] : [];
        })
        .join('、');
}

type ProgressChapter = Progress['levels'][number]['courses'][number]['chapters'][number] & { no?: string | null };

/** 优先用数据库章节名中已带有的编号；没有编号时按管理后台顺序补成「第 N 章」。 */
function getChapterLabel(chapter: ProgressChapter, index: number) {
    const name = chapter.name.trim();

    if (/^第\s*[0-9零一二三四五六七八九十百]+\s*章/.test(name)) return name;
    const no = chapter.no
        ?.replace(/^0+(?=\d)/, '')
        .replace(/^第?\s*|\s*章$/g, '')
        .trim();
    return `第 ${no || index + 1} 章 ${name}`;
}

/** 当前要推进的是首个尚未全部完成的章节；全部完成后停在末章供复习。 */
function getCurrentChapter(course: Progress['levels'][number]['courses'][number]) {
    const chapters = course.chapters as ProgressChapter[];
    const index = chapters.findIndex((chapter) => !chapter.completed);

    if (index >= 0) return { chapter: chapters[index], index };
    if (!chapters.length) return undefined;
    return { chapter: chapters[chapters.length - 1], index: chapters.length - 1 };
}

/** 生成首页直接进入本课程当前章节的目标链接。 */
function buildNextLearningLink(courseId: string, chapterId: string) {
    return {
        pathname: '/learning',
        query: { courseId, chapter: chapterId },
    };
}

/** 任一任务已有确认的完成记录即进入首页；成功完成大作业汇报后才从首页移除。 */
function hasStartedCourse(course: Progress['levels'][number]['courses'][number]) {
    const chapters = course.chapters as ProgressChapter[];
    const hasConfirmedTask = chapters.some((chapter) => chapter.completedTasks > 0);

    return hasConfirmedTask && !course.homework?.reportPassed;
}

/** 只在页面开始时展示一门未结束课程的下一章，其余课程进度留在下方列表。 */
function getNextCourse(courses: Progress['levels'][number]['courses'][number][]) {
    return courses.find((course) =>
        course.chapters.some(
            (chapter) => chapter.totalRequiredTasks > 0 && chapter.completedRequiredTasks < chapter.totalRequiredTasks
        )
    );
}

/** 展示今日前四项和全天未完成数，勾选学习任务后同时刷新首页进度。 */
function HomeTodos({ accountId, refreshProgress }: { accountId: string; refreshProgress: () => void }) {
    const { result, failed, unsupported, busy, notice, reload, save } = useTodos(
        accountId,
        'today',
        '',
        '',
        refreshProgress
    );
    return (
        <section className={styles.homeTodos} aria-label="首页本人待办">
            <h2>
                我的待办{result && <small>{result.total - result.completed} 项未完成</small>}
                <Link href="/todos">全部 ›</Link>
            </h2>
            {notice && <p role="status">{notice}</p>}
            {unsupported ? (
                <p role="status">当前后端版本暂未提供待办功能。</p>
            ) : failed ? (
                <p role="alert">
                    暂时无法读取本人待办。
                    <button onClick={reload}>重新读取</button>
                </p>
            ) : !result ? (
                <p role="status">正在读取待办…</p>
            ) : !result.total ? (
                <p role="status">暂无安排，可前往待办添加</p>
            ) : (
                result.items.map((item) => (
                    <div className={styles.homeTodo} key={item.id}>
                        <input
                            type="checkbox"
                            checked={item.done}
                            aria-label={item.content}
                            disabled={busy || (!!item.task && item.task.locked !== false)}
                            onChange={() => void save({ action: 'complete', item })}
                        />
                        <span>{item.done ? <s>{item.content}</s> : item.content}</span>
                        <small>
                            {item.task?.locked
                                ? '必做已锁定'
                                : item.task?.locked === null
                                  ? '锁定状态待核'
                                  : item.done
                                    ? '已完成'
                                    : '未完成'}
                        </small>
                    </div>
                ))
            )}
        </section>
    );
}

/** 独立显示一门已开始且未成功完成大作业汇报的课程进度。 */
function CourseProgressRow({ course }: { course: Progress['levels'][number]['courses'][number] }) {
    const chapter = getCurrentChapter(course);
    const chapterLabel = chapter ? getChapterLabel(chapter.chapter, chapter.index) : '';
    const target = chapter
        ? buildNextLearningLink(course.id, chapter.chapter.id)
        : { pathname: '/learning', query: { courseId: course.id } };

    return (
        <Link className={styles.courseProgressRow} href={target}>
            <span className={styles.courseProgressName}>{course.name}</span>
            {chapterLabel && <span className={styles.courseProgressChapter}>{chapterLabel}</span>}
            <div className={styles.courseProgressBar}>
                <progress aria-label={`${course.name}学习进度`} max={100} value={course.progressPercent} />
                <strong>{course.progressPercent}%</strong>
            </div>
        </Link>
    );
}

type Section =
    | 'today'
    | 'plan'
    | 'todos'
    | 'messages'
    | 'profile'
    | 'achievements'
    | 'level'
    | 'learning'
    | 'review'
    | 'publish'
    | 'onsite'
    | 'cert'
    | 'settings'
    | 'history'
    | 'students'
    | 'attention'
    | 'mgmtStudents';

const expiredMessage = '该对话已超过 7 天，无法继续；请新建对话';

/** 为学员、助教和部长页面提供统一导航，并承载首页与学习进度。 */
export default function Today({
    section = 'today',
    managementStudentId,
    learningSelection,
}: {
    section?: Section;
    managementStudentId?: string;
    learningSelection?: LearningSelection;
}) {
    const planning = section === 'plan';
    const todos = section === 'todos';
    const messages = section === 'messages';
    const profile = section === 'profile';
    const achievements = section === 'achievements';
    const settings = section === 'settings';
    const history = section === 'history';
    const learning = section === 'learning';
    const personal = achievements || settings || history;
    const grading = section === 'level';
    const review = section === 'review';
    const onsite = section === 'onsite';
    const minister = section === 'cert';
    const students = section === 'students';
    const attention = section === 'attention';
    const managementStudents = section === 'mgmtStudents';
    const managementDetail = managementStudents && managementStudentId !== undefined;
    const staffScope =
        review || onsite || students || attention
            ? 'ta'
            : section === 'publish' || minister || managementStudents
              ? 'department_head'
              : undefined;
    const router = useRouter();
    const [identity, setIdentity] = useState<Identity>();
    const [progress, setProgress] = useState<Progress>();
    const [loadingProgress, setLoadingProgress] = useState(true);
    const [eligibility, setEligibility] = useState<Eligibility>();
    const [applications, setApplications] = useState<MyApplications>();
    const [certificates, setCertificates] = useState<MyCertificates>();
    const [roster, setRoster] = useState<Roster>();
    const [reviewCount, setReviewCount] = useState<number>();
    const [inbox, setInbox] = useState<InboxCount>();
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const { dark, setDark, wide, setWide, warning } = usePreferences(identity?.id);
    const [menu, setMenu] = useState(false);
    const [preview, setPreview] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const request = useRef(0);
    const generation = useRef(0);
    const [chat, setChat] = useState<{ id: string; key: number; newConversation: boolean }>();
    const [historyVersion, setHistoryVersion] = useState(0);
    const closeChat = useCallback(() => {
        setChat(undefined);
        if (history && chat) setHistoryVersion((value) => value + 1);
    }, [history, chat]);
    const expireChat = useCallback(() => {
        setChat(undefined);
        setNotice(expiredMessage);
        setHistoryVersion((value) => value + 1);
    }, []);

    function openChat(id = '', newConversation = false) {
        setMenu(false);
        setNotice('');
        setChat({ id, key: ++generation.current, newConversation });
    }

    useEffect(() => {
        if (!identity || (messages && !roster) || messageCountUnsupported) return;
        const controller = new AbortController();
        void readMyMessageCount({ baseUrl: base, cache: 'no-store', signal: controller.signal })
            .then(({ data, response }) => {
                if (controller.signal.aborted) return;
                if (response?.status === 404) {
                    messageCountUnsupported = true;
                    setInbox(undefined);
                    return;
                }
                setInbox(data?.accountId === identity.id ? data : undefined);
            })
            .catch(() => {
                if (!controller.signal.aborted) setInbox(undefined);
            });
        return () => controller.abort();
    }, [identity, messages, roster]);

    const home = useCallback(
        async (message = '') => {
            const version = ++request.current;
            setChat(undefined);
            setRoster(undefined);
            setReviewCount(undefined);
            setProgress(undefined);
            setEligibility(undefined);
            setApplications(undefined);
            setCertificates(undefined);
            setLoadingProgress(true);
            setMenu(false);
            setError('');
            setNotice(message);
            try {
                const result = await fetch(`${base}/api/auth/me`, { cache: 'no-store' });
                if (version !== request.current) return;
                if (result.status === 401) {
                    setIdentity(undefined);
                    router.replace('/login');
                    return;
                }
                if (!result.ok) throw new Error();
                const user: Identity = await result.json();
                if (version !== request.current) return;
                if (planning || todos || messages || personal || learning) {
                    setIdentity(user);
                    return;
                }
                if (staffScope) {
                    if (!user.menu_scopes?.includes(staffScope)) return router.replace('/today');
                    setIdentity(user);
                    return;
                }
                setIdentity(user);
                // 各区独立返回；换号或重新读取后，旧请求不得覆盖当前页面。
                async function load<Data>(
                    pending: Promise<{ data?: Data; response?: Response }>,
                    apply: (data?: Data) => void
                ) {
                    const result = await pending.catch(() => undefined);
                    if (version !== request.current) return;
                    if (result?.response?.status === 401) {
                        request.current++;
                        setIdentity(undefined);
                        router.replace('/login');
                        return;
                    }
                    apply(result?.data);
                }
                const options = { baseUrl: base, cache: 'no-store' } as const;
                void load(readProgress(options), (data) => {
                    setProgress(data?.draftScope === user.id ? data : undefined);
                    setLoadingProgress(false);
                });
                void load(readApplications(options), (data) =>
                    setApplications(data?.accountId === user.id ? data : undefined)
                );
                if (grading) {
                    void load(readEligibility(options), (data) =>
                        setEligibility(data?.accountId === user.id ? data : undefined)
                    );
                    void load(readCertificates(options), (data) =>
                        setCertificates(data?.accountId === user.id ? data : undefined)
                    );
                }
                if (user.menu_scopes?.includes('ta')) {
                    void load(readReviewQueue({ ...options, query: { pageSize: 1 } }), (data) => {
                        if (data?.reviewerId === user.id) setReviewCount(data.allStudentCount);
                    });
                }
            } catch {
                if (version !== request.current) return;
                setIdentity(undefined);
                setError('服务暂不可用');
            }
        },
        [router, staffScope, grading, planning, todos, messages, personal, learning]
    );

    useEffect(() => {
        const generation = request;
        const refresh = (event?: PageTransitionEvent) => {
            if (event?.persisted) setIdentity(undefined);
            if (!event || event.persisted) void home();
        };
        refresh();
        const unsubscribe = watchSessionChange(() => {
            setIdentity(undefined);
            setInbox(undefined);
            setProgress(undefined);
            setEligibility(undefined);
            setApplications(undefined);
            setCertificates(undefined);
            setPreview('');
            void home();
        });
        window.addEventListener('pageshow', refresh);
        return () => {
            generation.current++;
            unsubscribe();
            window.removeEventListener('pageshow', refresh);
        };
    }, [home]);

    useEffect(() => {
        if (identity || !error) return;
        const timer = window.setTimeout(() => {
            if (!document.hidden) void home();
        }, 4000);
        return () => window.clearTimeout(timer);
    }, [error, identity, home]);

    async function loadRoster(scope: Scope) {
        const version = ++request.current;
        setChat(undefined);
        setRoster({ scope });
        setMenu(false);
        setNotice('');
        try {
            const { data, response } = await readStaffRoster({ baseUrl: base, path: { scope }, cache: 'no-store' });
            if (version !== request.current) return;
            if (response?.status === 401) {
                setIdentity(undefined);
                router.replace('/login');
                return;
            }
            if (response?.status === 403) {
                await home('职责已变化，已更新可用菜单。');
                return;
            }
            if (!validRoster(data?.items)) throw new Error();
            setRoster({ scope, members: data.items });
        } catch {
            if (version === request.current) setRoster({ scope, failed: true });
        }
    }

    async function logout() {
        request.current++;
        const result = await fetch(`${base}/api/auth/logout`, { method: 'POST' }).catch(() => null);
        if (!result?.ok && result?.status !== 401) {
            setNotice('退出失败，请重试。');
            return;
        }
        setIdentity(undefined);
        setRoster(undefined);
        setProgress(undefined);
        notifySessionChange();
        window.location.replace(`${base}/login`);
    }

    function showPreview(title: string) {
        setChat(undefined);
        setPreview(title);
        setMenu(false);
        dialog.current?.showModal();
    }

    const ta = identity?.menu_scopes?.includes('ta');
    const head = identity?.menu_scopes?.includes('department_head');
    const roles = identity?.role_label ?? ['学员', ta && '助教', head && '部长'].filter(Boolean).join('  ');
    const granted = grantedLevels(applications);
    const reviewing = review && !roster;
    const reviewWorkspace = !roster && (review || onsite);
    const publishing = section === 'publish' && !roster;
    const counts = identity && inbox?.accountId === identity.id ? inbox : undefined;
    const badge = counts?.count ? <b className={styles.unread}>{counts.count}</b> : null;
    const date = identity
        ? new Date().toLocaleDateString('zh-CN', {
              month: 'long',
              day: 'numeric',
              weekday: 'long',
          })
        : '';
    const title = roster
        ? titles[roster.scope]
        : settings
          ? '设置'
          : achievements
            ? '我的成就'
            : profile
              ? '我的档案'
              : history
                ? '历史聊天记录'
                : managementDetail
                  ? '学员学习进度'
                  : managementStudents
                    ? '学生情况'
                    : students
                      ? titles.ta
                      : messages
                        ? '消息'
                        : learning
                          ? '学习进度'
                          : planning
                            ? '我的规划'
                            : todos
                              ? '待办'
                              : reviewing
                                ? '大作业审核'
                                : onsite
                                  ? '大作业汇报'
                                  : publishing
                                    ? '汇报发布'
                                    : minister
                                      ? '等级认定'
                                      : grading
                                        ? '工程师等级'
                                        : '首页';
    function openProfile() {
        dialog.current?.close();
        setMenu(false);
        if (profile && roster) void home();
    }

    return (
        <div className={`${styles.shell} ${appearance.palette}`} data-dark={dark} data-wide={wide}>
            <header className={styles.toolbar}>
                <button
                    className={styles.menuButton}
                    aria-expanded={menu}
                    aria-controls="sidebar"
                    onClick={() => setMenu(!menu)}
                >
                    {menu ? '关闭' : '菜单'}
                </button>
                <Image src={`${base}/association.png`} width={22} height={22} alt="" unoptimized />
                <strong>卓工协会</strong>
                <span className={styles.crumb}>{title}</span>
                <button className={styles.layoutButton} onClick={() => setWide(!wide)}>
                    ⇔ {wide ? '宽屏' : '标准'}
                </button>
                <button onClick={() => setDark(!dark)}>◐ {dark ? '浅色' : '深色'}</button>
            </header>
            {menu && <button aria-label="收起菜单" className={styles.mask} onClick={() => setMenu(false)} />}
            <aside id="sidebar" className={styles.sidebar} data-open={menu}>
                <Link
                    href="/profile"
                    className={styles.person}
                    onClick={openProfile}
                    aria-current={profile && !roster ? 'page' : undefined}
                >
                    <span>{identity?.name.slice(0, 1)}</span>
                    <span>
                        <b>{identity?.name ?? '个人资料'}</b>
                        <small>{identity ? roles : '加载中…'}</small>
                    </span>
                    ›
                </Link>
                <nav aria-label="功能导航">
                    <Link
                        href="/today"
                        aria-current={!roster && section === 'today' ? 'page' : undefined}
                        onClick={
                            section !== 'today'
                                ? undefined
                                : (event) => {
                                      event.preventDefault();
                                      void home();
                                  }
                        }
                    >
                        <NavIcon name="today" />
                        首页
                    </Link>
                    <Link
                        href="/messages"
                        aria-current={messages && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (messages && roster) void home();
                        }}
                    >
                        <NavIcon name="messages" />
                        消息{badge}
                    </Link>
                    <button onClick={() => showPreview('论坛')}>
                        <NavIcon name="forum" />
                        论坛
                    </button>
                    <Link
                        href="/todos"
                        aria-current={todos && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (todos && roster) void home();
                        }}
                    >
                        <NavIcon name="todos" />
                        待办
                    </Link>
                    <h2>我的</h2>
                    <Link
                        href="/plan"
                        aria-current={planning && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (planning && roster) void home();
                        }}
                    >
                        <NavIcon name="plan" />
                        我的规划
                    </Link>
                    <Link href="/learning" aria-current={learning && !roster ? 'page' : undefined}>
                        <NavIcon name="learning" />
                        学习进度
                    </Link>
                    <Link
                        href="/level"
                        aria-current={grading && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (grading && roster) void home();
                        }}
                    >
                        <NavIcon name="level" />
                        工程师等级
                    </Link>
                    <Link
                        href="/achievements"
                        aria-current={achievements && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (achievements && roster) void home();
                        }}
                    >
                        <NavIcon name="achievements" />
                        我的成就
                    </Link>
                    {ta && (
                        <>
                            <h2 data-scope="ta">助教</h2>
                            <Link
                                href="/ta/attention"
                                aria-current={attention && !roster ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (attention && roster) void home();
                                }}
                            >
                                <NavIcon name="attention" />
                                需要关注
                            </Link>
                            <Link
                                href="/ta/students"
                                aria-current={students && !roster ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (students && roster) void home();
                                }}
                            >
                                <NavIcon name="students" />
                                我负责的学员
                            </Link>
                            <Link
                                href="/ta/review"
                                aria-current={reviewing ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (review && roster) {
                                        request.current++;
                                        setRoster(undefined);
                                    }
                                }}
                            >
                                <NavIcon name="check" />
                                大作业审核
                                {!!reviewCount && <span className={styles.count}>{reviewCount}</span>}
                            </Link>
                            <Link
                                href="/ta/homework"
                                aria-current={onsite && !roster ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (onsite && roster) {
                                        request.current++;
                                        setRoster(undefined);
                                    }
                                }}
                            >
                                <NavIcon name="homework" />
                                大作业汇报
                            </Link>
                        </>
                    )}
                    {head && (
                        <>
                            <h2 data-scope="department_head">管理</h2>
                            <Link
                                href="/mgmt/students"
                                aria-current={managementStudents && !roster ? 'page' : undefined}
                                onClick={() => setMenu(false)}
                            >
                                <NavIcon name="students" />
                                学生情况
                            </Link>
                            <Link
                                href="/mgmt/publish"
                                aria-current={publishing ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (section === 'publish' && roster) {
                                        request.current++;
                                        setRoster(undefined);
                                    }
                                }}
                            >
                                <NavIcon name="publish" />
                                汇报发布
                            </Link>
                            <Link
                                href="/mgmt/cert"
                                aria-current={minister && !roster ? 'page' : undefined}
                                onClick={() => {
                                    setMenu(false);
                                    if (minister && roster) void home();
                                }}
                            >
                                <NavIcon name="taLevel" />
                                等级认定
                            </Link>
                        </>
                    )}
                    <hr />
                    <button disabled={!identity} onClick={() => openChat('', true)}>
                        <NavIcon name="dialog" />
                        新建对话
                    </button>
                    <Link
                        href="/history"
                        aria-current={history && !roster ? 'page' : undefined}
                        onClick={() => {
                            closeChat();
                            setMenu(false);
                            if (history && roster) void home();
                        }}
                    >
                        <NavIcon name="history" />
                        历史聊天记录
                    </Link>
                </nav>
                <div className={styles.footer}>
                    <Link
                        href="/settings"
                        aria-current={settings && !roster ? 'page' : undefined}
                        onClick={() => {
                            setMenu(false);
                            if (settings && roster) void home();
                        }}
                    >
                        <NavIcon name="settings" />
                        设置
                    </Link>
                    <button onClick={logout}>退出登录</button>
                </div>
            </aside>
            <main className={styles.body} data-learning={(learning && !roster) || undefined} inert={!!chat}>
                {reviewWorkspace && <h1 className={styles.visuallyHidden}>{title}</h1>}
                {!learning &&
                    (!(
                        messages ||
                        planning ||
                        todos ||
                        history ||
                        students ||
                        attention ||
                        managementStudents ||
                        reviewWorkspace
                    ) ||
                        roster) && (
                        <div className={styles.heading}>
                            {profile && !roster ? (
                                <>
                                    <h1>个人资料</h1>
                                    <span>只读</span>
                                </>
                            ) : (
                                <>
                                    <h1>{title}</h1>
                                    {(!(planning || todos || personal) || roster) && <span>{date}</span>}
                                </>
                            )}
                            {roster ? (
                                <button onClick={() => loadRoster(roster.scope)}>刷新名单</button>
                            ) : (
                                section === 'today' && (
                                    <Link href="/messages" className={styles.messageButton}>
                                        消息{badge}
                                    </Link>
                                )
                            )}
                        </div>
                    )}
                {notice && (
                    <p role="status" className={styles.notice}>
                        {notice}
                    </p>
                )}
                {warning && (
                    <p role="status" className={styles.notice}>
                        {warning}
                    </p>
                )}
                {!identity && error && (
                    <p role="alert" className={styles.notice}>
                        {error}，正在自动重试。
                        <button type="button" onClick={() => void home()}>
                            立即重试
                        </button>
                    </p>
                )}
                {!identity && settings ? (
                    <SettingsPanel key="pending-settings" />
                ) : !identity && section === 'today' ? (
                    <Dashboard loading granted="" retry={() => home()} show={showPreview} />
                ) : !identity && learning ? (
                    <LearningPlaceholder dark={dark} />
                ) : !identity && profile ? (
                    <ProfilePanel key="pending-profile" progress={progress} progressPending />
                ) : !identity && achievements ? (
                    <AchievementPanel key="pending-achievements" />
                ) : !identity && grading ? (
                    <LevelPanel key="pending-level" retry={() => home()} />
                ) : !identity && planning ? (
                    <PlanPanel key="pending-plan" />
                ) : !identity && todos ? (
                    <TodoPanel key="pending-todos" />
                ) : !identity && messages ? (
                    <MessagePanel key="pending-messages" report={setInbox} />
                ) : !identity && history ? (
                    <HistoryPanel
                        key="pending-history"
                        open={openChat}
                        expired={() => setNotice(expiredMessage)}
                        canCreate={false}
                    />
                ) : !identity && (review || onsite) ? (
                    <ReviewPanel key="pending-review" onsite={onsite} />
                ) : !identity && publishing ? (
                    <CandidatePanel key="pending-publish" onCancel={() => router.push('/mgmt/students')} />
                ) : !identity && minister ? (
                    <MinisterPanel key="pending-minister" />
                ) : !identity && managementStudents ? (
                    managementDetail ? (
                        <ManagementLearningPanel
                            key={`pending-learning:${managementStudentId}`}
                            studentId={managementStudentId ?? ''}
                        />
                    ) : (
                        <>
                            <ManagementOverviewPanel key="pending-overview" />
                            <ManagementHomeworkStatusPanel key="pending-homework" />
                        </>
                    )
                ) : !identity && (students || attention) ? (
                    <StudentsPanel key="pending-students" attention={attention} />
                ) : !identity ? (
                    <PendingPanel section={section} />
                ) : roster ? (
                    <section className={styles.roster}>
                        {roster.failed ? (
                            <p role="alert">读取失败，请刷新名单。</p>
                        ) : !roster.members ? (
                            <p role="status">正在读取名单…</p>
                        ) : !roster.members.length ? (
                            <p>暂无学员</p>
                        ) : (
                            <>
                                <h2>
                                    学员姓名 <small>共 {roster.members.length} 人</small>
                                </h2>
                                {roster.members.map((member) => (
                                    <div key={member.id}>
                                        <span aria-hidden="true">{member.name.slice(0, 1)}</span>
                                        <strong>{member.name}</strong>
                                    </div>
                                ))}
                            </>
                        )}
                    </section>
                ) : reviewing || onsite ? (
                    <ReviewPanel
                        key={`${identity.id}:${section}`}
                        reviewerId={identity.id}
                        onsite={onsite}
                        onCount={onsite ? undefined : setReviewCount}
                    />
                ) : managementStudents ? (
                    managementDetail ? (
                        <ManagementLearningPanel
                            key={`${identity.id}:${managementStudentId}`}
                            managerId={identity.id}
                            studentId={managementStudentId}
                        />
                    ) : (
                        <>
                            <ManagementOverviewPanel key={`overview:${identity.id}`} managerId={identity.id} />
                            <ManagementHomeworkStatusPanel key={identity.id} managerId={identity.id} />
                        </>
                    )
                ) : students || attention ? (
                    <StudentsPanel key={`${identity.id}:${section}`} tutorId={identity.id} attention={attention} />
                ) : minister ? (
                    <MinisterPanel key={identity.id} managerId={identity.id} />
                ) : messages ? (
                    <MessagePanel key={identity.id} accountId={identity.id} counts={counts} report={setInbox} />
                ) : learning ? (
                    <Learning
                        key={[identity.id, learningSelection?.courseId ?? '', learningSelection?.chapterId ?? ''].join(
                            ':'
                        )}
                        accountId={identity.id}
                        dark={dark}
                        {...learningSelection}
                    />
                ) : planning ? (
                    <PlanPanel key={identity.id} accountId={identity.id} />
                ) : profile ? (
                    <ProfilePanel
                        key={identity.id}
                        accountId={identity.id}
                        progress={progress}
                        progressPending={loadingProgress}
                    />
                ) : achievements ? (
                    <AchievementPanel key={identity.id} accountId={identity.id} />
                ) : history ? (
                    <HistoryPanel
                        key={`${identity.id}:${historyVersion}`}
                        accountId={identity.id}
                        canCreate
                        open={openChat}
                        expired={() => setNotice(expiredMessage)}
                    />
                ) : settings ? (
                    <SettingsPanel key={identity.id} accountId={identity.id} />
                ) : todos ? (
                    <TodoPanel key={identity.id} accountId={identity.id} />
                ) : publishing ? (
                    <CandidatePanel
                        key={identity.id}
                        managerId={identity.id}
                        onCancel={() => router.push('/mgmt/students')}
                    />
                ) : grading ? (
                    <LevelPanel
                        key={identity.id}
                        eligibility={eligibility}
                        applications={applications}
                        progress={progress}
                        certificates={certificates}
                        retry={() => home()}
                    />
                ) : (
                    <Dashboard
                        loading={loadingProgress}
                        accountId={identity.id}
                        progress={progress}
                        granted={granted}
                        retry={() => home()}
                        show={showPreview}
                    />
                )}
                <button className={styles.dock} disabled={!identity} onClick={() => openChat()}>
                    <span>✦</span>跟 Agent 说点什么…
                </button>
            </main>
            {identity && chat && (
                <ChatSheet
                    key={`${identity.id}:${chat.key}`}
                    id={chat.id}
                    accountId={identity.id}
                    newConversation={chat.newConversation}
                    close={closeChat}
                    expire={expireChat}
                />
            )}
            <dialog ref={dialog} className={styles.dialog} aria-labelledby="panel-title">
                <h2 id="panel-title">{preview}</h2>
                {preview === '论坛' && <p>交流区暂未开放。</p>}
                <button onClick={() => dialog.current?.close()}>关闭</button>
            </dialog>
        </div>
    );
}

type DashboardProps = {
    loading: boolean;
    accountId?: string;
    progress?: Progress;
    granted: string;
    retry: () => void;
    show: (title: string) => void;
};

/** 分开展示本人学习进度与后台确认的等级，不从完成率推测认定结果。 */
function Dashboard({ accountId, loading, progress, granted, retry, show }: DashboardProps) {
    const levels = progress?.levels.filter((level) => !level.locked && level.courses.length) ?? [];
    const activeLevels = levels
        .map((level) => ({ ...level, courses: level.courses.filter(hasStartedCourse) }))
        .filter((level) => level.courses.length);
    const courses = levels.flatMap((level) => level.courses);
    const activeCourses = activeLevels.flatMap((level) => level.courses);
    const nextCourse = getNextCourse(activeCourses);
    const nextChapter = nextCourse ? getCurrentChapter(nextCourse) : undefined;
    const caption = loading
        ? '正在读取课程…'
        : !progress
          ? '暂时无法读取学习进度'
          : !courses.length
            ? '尚未分配课程。'
          : !activeCourses.length
            ? courses.some((course) => course.homework?.reportPassed)
                ? '课程已完成汇报。'
                : '开始学习后，这里会显示你的下一步。'
            : !nextCourse
              ? '课程必做任务已完成。'
            : '';
    const nextLabel =
        nextCourse && nextChapter
            ? `${nextCourse.name}　${getChapterLabel(nextChapter.chapter, nextChapter.index)}`
            : '';

    return (
        <>
            <section className={styles.hero}>
                <span>下一步</span>
                <div className={styles.heroContent}>
                    <h2>{loading || !progress || !nextLabel ? caption : nextLabel}</h2>
                    {nextCourse && nextChapter && (
                        <Link
                            href={buildNextLearningLink(nextCourse.id, nextChapter.chapter.id)}
                            aria-label={`继续学习：${nextCourse.name} ${getChapterLabel(
                                nextChapter.chapter,
                                nextChapter.index
                            )}`}
                        >
                            继续学习
                        </Link>
                    )}
                </div>
            </section>
            <section className={styles.progress}>
                {loading ? (
                    <p role="status">正在读取学习进度…</p>
                ) : !progress ? (
                    <button onClick={retry}>重新读取</button>
                ) : !activeLevels.length ? (
                    <p>开始完成课程任务后，这里会逐门显示课程进度；已完成大作业汇报的课程不再显示。</p>
                ) : (
                    activeLevels.map((level) => {
                        return (
                            <div key={level.id} className={styles.level}>
                                <div className={styles.levelHeader}>
                                    <strong>{level.name}</strong>
                                </div>
                                <div className={styles.courseProgressList}>
                                    {level.courses.map((course) => (
                                        <CourseProgressRow key={course.id} course={course} />
                                    ))}
                                </div>
                            </div>
                        );
                    })
                )}
                {granted && <p className={styles.granted}>已认定工程师等级：{granted}</p>}
            </section>
            <div className={styles.columns}>
                {accountId ? (
                    <HomeTodos key={accountId} accountId={accountId} refreshProgress={retry} />
                ) : (
                    <section className={styles.homeTodos}>
                        <h2>
                            我的待办<Link href="/todos">全部 ›</Link>
                        </h2>
                        <p role="status">正在读取待办…</p>
                    </section>
                )}
                <section>
                    <h2>
                        论坛<button onClick={() => show('论坛')}>全部 ›</button>
                    </h2>
                    <p>交流区暂未开放。</p>
                    <button onClick={() => show('论坛')}>查看交流区预览</button>
                </section>
            </div>
        </>
    );
}
