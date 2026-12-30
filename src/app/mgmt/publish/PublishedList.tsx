// 展示已发布汇报安排并提供改期和助教调整入口。
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
    assignReportAssistant,
    readPublishedBatches,
    readReportAssistants,
    rescheduleReportBatch,
    type BatchAssistant,
    type PublishedBatch,
    type PublishedBatches,
} from '../../../api/generated';
import styles from './publish.module.css';
import ReportPeriodPicker from './ReportPeriodPicker';
import FilterMenu from '../../ta/FilterMenu';
import type { ReportPeriod } from '../../report-period';
import { reportTime } from '../../report-period';

const pageSize = 6;

/** 查看全部已发布安排。翻页与刷新不改变左侧草选的汇报名单。 */
export default function PublishedList({
    managerId,
    notifyCount = 0,
    onNotice,
}: {
    managerId?: string;
    notifyCount?: number;
    onNotice: (message: string) => void;
}) {
    const router = useRouter();
    const [filter, setFilter] = useState({ page: 1 });
    const [data, setData] = useState<PublishedBatches>();
    const [failed, setFailed] = useState(false);
    const [changing, setChanging] = useState<{ item: PublishedBatch; mode: 'date' | 'assistant' }>();
    const ChangeDialog = changing?.mode === 'date' ? DateDialog : AssistantDialog;

    function load(page: number) {
        setChanging(undefined);
        setFailed(false);
        setData(undefined);
        setFilter({ page });
    }

    useEffect(() => {
        if (!managerId) return;
        const controller = new AbortController();
        async function read() {
            const result = await readPublishedBatches({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                cache: 'no-store',
                query: { page: filter.page, pageSize },
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403 || (result.data && result.data.managerId !== managerId)) {
                return router.replace('/today');
            }
            if (!result.data) throw new Error();
            if (!result.data.items.length && filter.page > 1) return load(1);
            setData(result.data);
        }
        void read().catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, [filter, managerId, router]);

    return (
        <div className={styles.rail}>
            <section className={styles.published} aria-label="已发布的安排">
                <div className={styles.publishedHeader}>
                    <h2>已发布的安排</h2>
                    {data && <span className={styles.batchCount}>{data.total} 个批次</span>}
                </div>
                {changing && (
                    <ChangeDialog
                        item={changing.item}
                        managerId={managerId ?? ''}
                        close={() => setChanging(undefined)}
                        refresh={(message) => {
                            onNotice(message);
                            load(filter.page);
                        }}
                    />
                )}
                {failed ? (
                    <p role="alert" className={styles.publishedNotice}>
                        暂时无法读取已发布安排，请刷新页面重试。
                    </p>
                ) : !data ? (
                    <p role="status" className={styles.publishedNotice}>
                        正在读取安排…
                    </p>
                ) : !data.total ? (
                    <p className={styles.publishedNotice}>暂无已发布的安排</p>
                ) : (
                    <div className={styles.batchList}>
                        {data.items.map((item, index) => (
                            <article key={`${item.id}:${index}`} aria-label={`${item.courseName} ${item.name}`}>
                                <span className={styles.batchCourse} title={item.assignmentName}>
                                    {item.courseName}
                                </span>
                                <strong className={styles.batchName} title={item.assignmentName}>
                                    {item.name}
                                </strong>
                                <time className={styles.batchDate} dateTime={item.date}>
                                    {reportTime(item.date, item.period)}
                                </time>
                                <span className={styles.batchPeople}>{item.studentCount}人</span>
                                {item.assistant ? (
                                    <span className={styles.batchAssistant}>{item.assistant.name}</span>
                                ) : (
                                    <span className={styles.batchUnassigned}>未安排</span>
                                )}
                                <div className={styles.batchActions}>
                                    <button
                                        disabled={!item.id}
                                        title={!item.id ? '旧批次缺少编号，暂不可改期' : undefined}
                                        onClick={() => {
                                            onNotice('');
                                            setChanging({ item, mode: 'date' });
                                        }}
                                    >
                                        改期
                                    </button>
                                    <button
                                        disabled={!item.id}
                                        title={!item.id ? '旧批次缺少编号，暂不可安排助教' : undefined}
                                        onClick={() => {
                                            onNotice('');
                                            setChanging({ item, mode: 'assistant' });
                                        }}
                                    >
                                        {item.assistant ? '更换助教' : '安排助教'}
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
                {data && data.total > pageSize && (
                    <div className={`${styles.row} ${styles.pagination}`}>
                        <button disabled={filter.page === 1} onClick={() => load(filter.page - 1)}>
                            上一页
                        </button>
                        <span>
                            {filter.page} / {Math.ceil(data.total / pageSize)}
                        </span>
                        <button disabled={filter.page * pageSize >= data.total} onClick={() => load(filter.page + 1)}>
                            下一页
                        </button>
                    </div>
                )}
            </section>
            <aside className={styles.notify} aria-live="polite">
                <strong>将通知 {notifyCount} 人</strong>
                <p>只通知新增的人；已发过的不重复打扰。</p>
            </aside>
        </div>
    );
}

type DialogProps = {
    item: PublishedBatch;
    managerId: string;
    close: () => void;
    refresh: (message: string) => void;
};

/** 按部长看到的原日期和人数确认整批改期。响应不确定时只刷新，不再次提交。 */
function DateDialog({ item, managerId, close, refresh }: DialogProps) {
    const router = useRouter();
    const [date, setDate] = useState(item.date);
    const [period, setPeriod] = useState<ReportPeriod | ''>(item.period ?? '');
    const [saving, setSaving] = useState(false);

    async function save() {
        if (
            !item.id ||
            !date ||
            saving ||
            (!item.period && !period) ||
            (date === item.date && (period === item.period || item.period))
        )
            return;
        setSaving(true);
        try {
            const result = await rescheduleReportBatch({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                path: { id: item.id },
                body: {
                    managerId,
                    expectedDate: item.date,
                    expectedStudentCount: item.studentCount,
                    date,
                    ...(period ? { period } : {}),
                },
            });
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (!result.data) return refresh(result.error?.detail || '请核对已发布的安排。');
            const { batch, notifiedCount } = result.data;
            const when = reportTime(batch.date, batch.period);
            refresh(
                notifiedCount
                    ? `${batch.name} 已改至 ${when}，已为 ${notifiedCount} 人写入站内通知。`
                    : `${batch.name} 已是 ${when}，未重复通知。`
            );
        } catch {
            refresh('暂未收到确认，请核对已发布的安排。');
        }
    }

    return (
        <dialog
            ref={(element) => {
                if (element && !element.open) element.showModal();
            }}
            className={styles.modal}
            aria-label="修改汇报日期"
            onCancel={(event) => {
                if (saving) event.preventDefault();
                else close();
            }}
        >
            <h2>
                {item.assignmentName}  {item.name}
            </h2>
            <p>
                原日期：{reportTime(item.date, item.period)}。评审安排不变，将通知本批 {item.studentCount} 名学员。
            </p>
            <div className={styles.modalSchedule}>
                <label>
                    新汇报日期{' '}
                    <input
                        type="date"
                        value={date}
                        disabled={saving}
                        onChange={(event) => setDate(event.target.value)}
                    />
                </label>
                <ReportPeriodPicker
                    value={period}
                    label="新汇报时段"
                    disabled={saving || !!item.period}
                    onChange={setPeriod}
                />
            </div>
            <div className={styles.row}>
                <button disabled={saving} onClick={close}>
                    取消
                </button>
                <button
                    className={styles.confirm}
                    disabled={saving || !date || !period || (date === item.date && period === item.period)}
                    onClick={save}
                >
                    确认改期
                </button>
            </div>
        </dialog>
    );
}

/** 仅变更所选场次的评审。原安排改变或响应丢失时回读名单，避免盲目覆盖。 */
function AssistantDialog({ item, managerId, close, refresh }: DialogProps) {
    const router = useRouter();
    const [staff, setStaff] = useState<BatchAssistant[]>();
    const [choice, setChoice] = useState(item.assistant?.id ?? '');
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        async function read() {
            const result = await readReportAssistants({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                cache: 'no-store',
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403 || (result.data && result.data.managerId !== managerId)) {
                return router.replace('/today');
            }
            if (!result.data) throw new Error();
            setStaff(result.data.items);
        }
        void read().catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, [managerId, router]);

    async function save() {
        if (!item.id || !choice || saving) return;
        setSaving(true);
        try {
            const result = await assignReportAssistant({
                baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
                path: { id: item.id },
                body: { managerId, assistantId: choice, expectedAssistantId: item.assistant?.id ?? null },
            });
            if (result.response?.status === 401) return router.replace('/login');
            if (result.response?.status === 403) return router.replace('/today');
            if (result.data) return refresh(`评审已更新，已为 ${result.data.notifiedCount} 人写入站内通知。`);
            refresh(result.error?.detail || '请核对已发布的安排。');
        } catch {
            refresh('暂未收到确认，请核对已发布的安排。');
        }
    }

    return (
        <dialog
            ref={(element) => {
                if (element && !element.open) element.showModal();
            }}
            className={styles.modal}
            aria-label="选择评审助教"
            onCancel={(event) => {
                if (saving) event.preventDefault();
                else close();
            }}
        >
            <h2>
                {item.name}  {reportTime(item.date, item.period)}
            </h2>
            <p>本次指派仅适用于这场汇报，将通知 {item.studentCount} 名学员。</p>
            {failed ? (
                <p role="alert">助教名单读取失败，请关闭后重试。</p>
            ) : !staff ? (
                <p>正在读取助教名单…</p>
            ) : !staff.length ? (
                <p>暂无可选助教</p>
            ) : (
                <div className={styles.staffPick}>
                    <span>评审助教</span>
                    <FilterMenu
                        wide
                        label="选择评审助教"
                        triggerLabel={staff.find((person) => person.id === choice)?.name ?? '请选择'}
                        value={choice}
                        disabled={saving}
                        onChange={setChoice}
                        options={[
                            { value: '', label: '请选择' },
                            ...staff.map((person) => ({ value: person.id, label: person.name })),
                        ]}
                    />
                </div>
            )}
            <div className={styles.row}>
                <button disabled={saving} onClick={close}>
                    取消
                </button>
                <button
                    className={styles.confirm}
                    disabled={saving || !choice || choice === item.assistant?.id}
                    onClick={save}
                >
                    确认安排
                </button>
            </div>
        </dialog>
    );
}
