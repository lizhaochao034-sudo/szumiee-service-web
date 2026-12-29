'use client';

/** 本人待办的本地候选预览。描述只留在当前页面，不调用模型。 */
import type { Choice } from './useTaskChoices';
import type { useTodos } from './useTodos';
import styles from './todos.module.css';

type Candidate = { requestKey: string; selected: boolean; content: string; date: string; choice: number };
export type Draft = { input: string; items: Candidate[]; message?: string; interrupted?: boolean };
type Props = {
    draft: Draft;
    update: (value: Draft) => void;
    choices?: Choice[] | null;
    today: string;
    busy: boolean;
    save: ReturnType<typeof useTodos>['save'];
};

/** 只归一化明确标注的章、节序号，不把裸数字解释为学习目标。 */
function normalize(text: string) {
    return text
        .replace(/<[^>]*>/g, ' ')
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(
            /第([一二三四五六七八九十])([章节])/g,
            (_, digit, unit) => `第${'零一二三四五六七八九十'.indexOf(digit)}${unit}`
        );
}

/** 只用可辨认的名称或章节点号排序；零分保留普通文本，不猜任务。 */
function suggest(text: string, choices: Choice[]) {
    const plain = normalize(text);
    const tokens = plain.match(/第\d+[章节]|\d+\.\d+|[a-z][a-z0-9.+#-]*|[\u4e00-\u9fff]{2,}/g) ?? [];
    const sections = plain.match(/第\d+[章节]/g) ?? [];
    let best = -1;
    let highest = 0;
    choices.forEach(({ label }, index) => {
        const name = normalize(label);
        const clues = new Set([...tokens, ...sections, ...name.split('·').filter((part) => plain.includes(part))]);
        let score = 0;
        for (const clue of clues) {
            if (clue.length < 2 || /^\d+$/.test(clue)) continue;
            const matches = /^\d+\.\d+$/.test(clue) ? name.match(/\d+\.\d+/g)?.includes(clue) : name.includes(clue);
            if (matches) score += clue.length;
        }
        if (score > highest) {
            highest = score;
            best = index;
        }
    });
    return best;
}

/**
 * 先展示可调整的候选，明示确认后才添加选中项。中断时保留未获回执的请求键。
 * @param props 草稿由本人面板持有，切换筛选保留，退出或换号丢弃。
 */
export default function TodoCandidates({ draft, update, choices, today, busy, save }: Props) {
    const { input, items, message } = draft;

    function preview() {
        const lines = input
            .split(/[\n；;]/)
            .map((line) => line.trim())
            .filter(Boolean);
        if (!lines.length) return update({ ...draft, message: '请先描述要安排的事项。' });
        update({
            input,
            items: lines.map((content) => ({
                requestKey: crypto.randomUUID(),
                selected: true,
                content,
                date: today,
                choice: suggest(content, choices ?? []),
            })),
        });
    }

    function edit(index: number, fields: Partial<Candidate>) {
        update({
            input,
            interrupted: draft.interrupted,
            items: items.map((item, position) => (position === index ? { ...item, ...fields } : item)),
        });
    }

    async function confirm() {
        const selected = items.filter((item) => item.selected);
        if (!selected.length) return update({ ...draft, message: '请选择至少一项候选。' });
        if (
            selected.some(
                (item) =>
                    !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
                    (item.choice < 0 ? !item.content.trim() : !choices?.[item.choice])
            )
        ) {
            return update({ ...draft, message: '请核对选择的任务、日期和普通待办名称。' });
        }
        const accepted = await save(
            selected.map(({ requestKey, choice, date, content }) => ({
                action: 'create',
                requestKey,
                date,
                task: choices?.[choice]?.task,
                content: choice < 0 ? content.trim() : undefined,
            }))
        );
        if (accepted === selected.length) return update({ input: '', items: [] });
        const saved = new Set(selected.slice(0, accepted).map((item) => item.requestKey));
        update({
            input,
            interrupted: true,
            items: items.filter((item) => !saved.has(item.requestKey)),
            message: `本次收到 ${accepted} 项成功回执。请核对清单后再确认剩余项。`,
        });
    }

    return (
        <section className={styles.candidates} aria-label="AI 帮我处理待办">
            <b>AI 帮我处理待办</b>
            <textarea
                aria-label="描述待办"
                rows={3}
                value={input}
                disabled={busy || items.length > 0}
                placeholder="例如：阅读笔记；整理书桌。可换行或用分号分隔。"
                onChange={(event) => update({ input: event.target.value, items: [] })}
            />
            {choices === null && <p>无法读取学习任务，仍可生成普通待办。</p>}
            {!items.length ? (
                <button disabled={busy || choices === undefined} onClick={preview}>
                    生成候选
                </button>
            ) : (
                <>
                    <b>{draft.interrupted ? '剩余候选 · 请先核对清单' : '候选安排 · 尚未加入'}</b>
                    {items.map((item, index) => (
                        <div
                            key={item.requestKey}
                            className={styles.candidate}
                            role="group"
                            aria-label={`候选 ${index + 1}`}
                        >
                            <input
                                type="checkbox"
                                aria-label="选择候选"
                                checked={item.selected}
                                disabled={busy}
                                onChange={(event) => edit(index, { selected: event.target.checked })}
                            />
                            <select
                                aria-label="调整具体关联任务"
                                value={item.choice}
                                disabled={busy}
                                onChange={(event) => edit(index, { choice: Number(event.target.value) })}
                            >
                                <option value={-1}>普通文本待办（不关联学习进度）</option>
                                {choices?.map((entry, position) => (
                                    <option key={position} value={position}>
                                        {entry.label}
                                    </option>
                                ))}
                            </select>
                            <input
                                aria-label="普通待办名称"
                                value={item.content}
                                disabled={busy || item.choice >= 0}
                                onChange={(event) => edit(index, { content: event.target.value })}
                            />
                            <input
                                type="date"
                                aria-label="候选安排日期"
                                value={item.date}
                                disabled={busy}
                                onChange={(event) => edit(index, { date: event.target.value })}
                            />
                        </div>
                    ))}
                    <div>
                        <button disabled={busy} onClick={() => void confirm()}>
                            确认加入所选待办
                        </button>{' '}
                        <button disabled={busy} onClick={() => update({ input, items: [] })}>
                            取消候选
                        </button>
                    </div>
                </>
            )}
            {message && <p role="alert">{message}</p>}
        </section>
    );
}
