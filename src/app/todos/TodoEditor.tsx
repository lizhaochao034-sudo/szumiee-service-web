'use client';

/** 人工添加和编辑入口，不依赖模型服务；只使用本人学习进度列出的任务。 */
import { useState } from 'react';
import type { TodoItem } from '../../api/generated';
import FilterMenu from '../ta/FilterMenu';
import type { Choice } from './useTaskChoices';
import type { useTodos } from './useTodos';
import styles from './todos.module.css';

type EditorProps = {
    choices?: Choice[] | null;
    initialDate: string;
    edit?: TodoItem;
    busy: boolean;
    save: ReturnType<typeof useTodos>['save'];
    cancel: () => void;
};

/** 在提交前明确选择普通事项或具体任务，任务名称和完成位不由表单填写。 */
export default function TodoEditor({ choices, initialDate, edit, busy, save, cancel }: EditorProps) {
    const [content, setContent] = useState(edit?.content ?? '');
    const [date, setDate] = useState(edit?.date ?? initialDate);
    const [choice, setChoice] = useState('');
    const [error, setError] = useState('');
    const [requestKey] = useState(() => crypto.randomUUID());
    const isLinkedEdit = Boolean(edit?.task);
    const choiceValue = choice || 'personal';
    const choiceLabel = choice ? (choices?.[Number(choice)]?.label ?? '请选择关联任务') : '个人待办';

    async function confirm() {
        const task = choice ? choices?.[Number(choice)]?.task : undefined;
        if (!date || (!edit && !task && !content.trim()) || (choice && !task)) {
            setError('请填写日期和普通待办名称，或选择具体任务。');
            return;
        }
        await save(
            edit
                ? { action: 'edit', item: edit, date, content: isLinkedEdit ? undefined : content.trim() }
                : { action: 'create', date, requestKey, task, content: task ? undefined : content.trim() }
        );
        cancel();
    }

    return (
        <form
            aria-label={edit ? (isLinkedEdit ? '调整待办日期' : '编辑待办') : '手动添加'}
            className={styles.editor}
            onSubmit={(event) => {
                event.preventDefault();
                void confirm();
            }}
        >
            {!edit && (
                <div className={styles.taskChoice}>
                    <FilterMenu
                        wide
                        label="待办类型或关联学习任务"
                        triggerLabel={choiceLabel}
                        value={choiceValue}
                        disabled={busy}
                        onChange={(value) => setChoice(value === 'personal' ? '' : value)}
                        options={[
                            { value: 'personal', label: '个人待办' },
                            ...(choices?.map((item, index) => ({ value: String(index), label: item.label })) ?? []),
                        ]}
                    />
                </div>
            )}
            {!choice && !isLinkedEdit && (
                <input
                    aria-label="普通待办名称"
                    placeholder="普通待办名称"
                    value={content}
                    disabled={busy}
                    onChange={(event) => setContent(event.target.value)}
                />
            )}
            <input
                type="date"
                aria-label="待办日期"
                value={date}
                disabled={busy}
                onChange={(event) => setDate(event.target.value)}
            />
            <button disabled={busy}>{edit ? (isLinkedEdit ? '保存改期' : '保存修改') : '确认添加'}</button>
            <button type="button" disabled={busy} onClick={cancel}>
                取消
            </button>
            {!edit && choices === null && <p role="status">暂时无法读取学习任务，仍可添加个人待办。</p>}
            {error && <p role="alert">{error}</p>}
        </form>
    );
}
