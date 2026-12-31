'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import styles from './publish.module.css';

export type BatchChoice = {
    value: string;
    label: string;
    unavailable?: boolean;
    detail?: string;
    /** 保存批次目录编号；只有它可在弹层中删除，已发布历史保留。 */
    deletable?: boolean;
};
type FocusIntent = 'first' | 'last' | 'selected' | 'same';

/** 统一批次选择器：点选即生效，新建与删除收在同一菜单，Tab/方向键/Esc 均可用。 */
export default function BatchPicker({
    value,
    choices,
    onChange,
    onCreate,
    onDelete,
    disabled = false,
    busy = false,
    loading = false,
    error = '',
}: {
    value: string;
    choices: BatchChoice[];
    onChange: (name: string) => void;
    onCreate: () => void;
    onDelete: (choice: BatchChoice) => void;
    disabled?: boolean;
    busy?: boolean;
    loading?: boolean;
    error?: string;
}) {
    const root = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [pendingOpen, setPendingOpen] = useState<{ mode: FocusIntent; id: number } | null>(null);
    const pendingId = useRef(0);
    const focusIndex = useRef(0);
    const [openCount, setOpenCount] = useState(0);
    const entries: (BatchChoice | { action: 'create' | 'reset' })[] = [
        { action: 'reset' },
        ...choices,
        { action: 'create' },
    ];
    const selected = choices.find((choice) => choice.value === value);

    function dismiss() {
        setOpen(false);
        setDeleting(null);
        setPendingOpen(null);
    }
    function focusMenu(index: number, mode: FocusIntent) {
        const available = entries.filter((entry) => !('unavailable' in entry && entry.unavailable));
        const target =
            mode === 'first'
                ? available[0]
                : mode === 'last'
                  ? available[available.length - 1]
                  : mode === 'same'
                    ? available[Math.max(0, Math.min(index, available.length - 1))]
                    : selected;
        const offset = target ? entries.indexOf(target) : 0;
        setOpen(true);
        setOpenCount((value) => value + 1);
        pendingId.current += 1;
        setPendingOpen({ mode, id: pendingId.current });
    }
    function openMenu(focus?: 'first' | 'last' | 'selected') {
        if (disabled) return;
        const isEnabled = (index: number) =>
            !(entries[index] as BatchChoice | undefined)?.unavailable &&
            !(deleting && index + 1 === entries.findIndex((entry) => 'value' in entry && entry.value === deleting));
        let at =
            focus === 'last'
                ? entries.length - 1
                : focus === 'selected' && selected
                  ? entries.findIndex((entry) => 'value' in entry && entry.value === value)
                  : 0;
        if (at < 0) at = 0;
        while (at < choices.length + 2 && !isEnabled(at)) at++;
        if (at === choices.length + 2) at = 0;
        focusMenu(at, focus ?? 'first');
    }
    function moveActive(menu: HTMLElement, event: KeyboardEvent<HTMLDivElement> | globalThis.KeyboardEvent) {
        const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].filter(
            (item) => item.getAttribute('aria-disabled') !== 'true'
        );
        if (!items.length) return;
        event.preventDefault();
        event.stopPropagation();
        const backwards = event.key === 'ArrowUp';
        const current = items.findIndex((item) => item === document.activeElement);
        const next =
            event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? items.length - 1
                  : (Math.max(0, current) + (backwards ? -1 : 1) + items.length) % items.length;
        items[next].focus();
    }
    function pick(choice: BatchChoice) {
        if (choice.unavailable || deleting) return;
        onChange(choice.value);
        dismiss();
    }
    function handleKey(event: KeyboardEvent<HTMLDivElement>) {
        if (!event.nativeEvent.isTrusted && event.key !== 'Escape') return;
        if (event.key === 'Escape' && open) {
            event.preventDefault();
            dismiss();
            trigger.current?.focus();
            return;
        }
        if (open && event.target === trigger.current && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            if (event.key === ' ' || event.repeat) dismiss();
            return;
        }
        if (open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || event.target !== trigger.current)
            return;
        event.preventDefault();
        openMenu(event.key === 'End' ? 'last' : 'selected');
    }
    useEffect(() => {
        if (!open) return;
        const outside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) dismiss();
        };
        document.addEventListener('pointerdown', outside);
        return () => document.removeEventListener('pointerdown', outside);
    }, [open]);
    useEffect(() => {
        if (!open) return;
        const menu = menuRef.current;
        if (!menu) return;
        const handle = (event: Event) => {
            const key = event as globalThis.KeyboardEvent;
            if (!key.isTrusted && key.key !== 'Escape') return;
            if (key.key === 'Escape') {
                key.preventDefault();
                trigger.current?.focus();
                dismiss();
                return;
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key.key)) {
                moveActive(menu, key);
                return;
            }
            if (key.key === 'Enter' || key.key === ' ') {
                const target = document.activeElement;
                if (
                    target instanceof HTMLButtonElement &&
                    menu.contains(target) &&
                    !target.hasAttribute('aria-disabled')
                ) {
                    key.preventDefault();
                    key.stopPropagation();
                    if (!key.repeat) target.click();
                }
            }
        };
        menu.addEventListener('keydown', handle, true);
        return () => menu.removeEventListener('keydown', handle, true);
    }, [open]);
    useEffect(() => {
        if (busy || disabled) setDeleting(null);
    }, [busy, disabled]);
    useEffect(() => {
        if (!open || !pendingOpen) return;
        const menu = menuRef.current;
        if (!menu) return;
        const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
        let at = 0;
        if (pendingOpen.mode === 'selected' && value) {
            at =
                [...menu.querySelectorAll<HTMLButtonElement>('[aria-current="true"]')]
                    .map((item) => items.indexOf(item))
                    .find((i) => i >= 0) ?? 0;
        } else if (pendingOpen.mode === 'last') at = items.length - 1;
        const offset = pendingOpen.mode === 'last' ? -1 : 1;
        for (let step = 0; step < items.length; step++) {
            const index = (at + step * offset + items.length) % items.length;
            if (items[index].getAttribute('aria-disabled') !== 'true') {
                items[index].focus();
                break;
            }
        }
        setPendingOpen(null);
    }, [pendingOpen, open, value]);
    return (
        <div
            className={styles.batchPicker}
            ref={root}
            onKeyDown={handleKey}
            onKeyUp={(event) => {
                if (
                    event.nativeEvent.isTrusted &&
                    event.key === 'Enter' &&
                    event.target instanceof HTMLButtonElement &&
                    event.target.getAttribute('role') === 'menuitem'
                )
                    event.preventDefault();
            }}
            onBlur={(event) => {
                if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) dismiss();
            }}
        >
            <span className={styles.batchLabel}>批次</span>
            <button
                type="button"
                ref={trigger}
                className={styles.batchTrigger}
                disabled={disabled}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls="report-batch-options"
                onClick={() => (open ? dismiss() : openMenu('selected'))}
            >
                <span>{loading ? '正在读取批次…' : (selected?.label ?? '未选择')}</span>
                <span className={styles.chevron} aria-hidden="true">
                    ⌄
                </span>
            </button>
            {open && (
                <div
                    id="report-batch-options"
                    ref={menuRef}
                    className={styles.batchPopover}
                    role="menu"
                    aria-label="选择汇报批次"
                >
                    {entries.map((entry) => {
                        if ('action' in entry) {
                            const create = entry.action === 'create';
                            const deletingId = deleting && choices.find((choice) => choice.value === deleting)?.value;
                            return (
                                <button
                                    type="button"
                                    role="menuitem"
                                    tabIndex={-1}
                                    key={entry.action}
                                    className={create ? styles.batchCreate : styles.batchReset}
                                    aria-haspopup={deletingId ? 'menu' : undefined}
                                    aria-disabled={!!deletingId || !!error || (create && !onCreate)}
                                    onClick={() => {
                                        if (deletingId || error || (create && !onCreate)) return;
                                        if (create) {
                                            dismiss();
                                            onCreate();
                                        } else pick({ value: '', label: '未选择' });
                                    }}
                                >
                                    {create ? '＋ 新建批次...' : '未选择'}
                                </button>
                            );
                        }
                        const removeMode = deleting === entry.value;
                        return (
                            <div key={`${entry.value}:${entry.label}`} className={styles.batchOptionWrap}>
                                <button
                                    type="button"
                                    role="menuitem"
                                    tabIndex={-1}
                                    className={styles.batchOption}
                                    aria-disabled={!!entry.unavailable || !!deleting}
                                    aria-current={entry.value === value ? 'true' : undefined}
                                    title={entry.detail}
                                    onClick={() => {
                                        if (!deleting) pick(entry);
                                    }}
                                >
                                    <span>{entry.label}</span>
                                    {entry.detail && <small>{entry.detail}</small>}
                                </button>
                                {entry.deletable && !entry.unavailable && (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        tabIndex={-1}
                                        className={styles.batchOptionDelete}
                                        aria-label={`${removeMode ? '确认' : ''}删除批次 ${entry.label}`}
                                        aria-disabled={busy || (!!deleting && !removeMode)}
                                        onClick={() => {
                                            if (busy || (deleting && !removeMode)) return;
                                            if (!removeMode) {
                                                setDeleting(entry.value);
                                                pendingId.current += 1;
                                                setPendingOpen({ mode: 'same', id: pendingId.current });
                                                return;
                                            }
                                            setDeleting(null);
                                            onDelete(entry);
                                        }}
                                    >
                                        {removeMode ? '确认删除' : '删除'}
                                    </button>
                                )}
                            </div>
                        );
                    })}
                    {deleting && (
                        <div className={styles.batchDeleteConfirm} role="group" aria-label="确认删除批次">
                            <p>只删除未发布的保存项，不影响已发布安排。</p>
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-disabled={busy}
                                onClick={() => {
                                    if (busy) return;
                                    const current = choices.findIndex((choice) => choice.value === deleting);
                                    setDeleting(null);
                                    pendingId.current += 1;
                                    setPendingOpen({ mode: 'same', id: pendingId.current });
                                }}
                            >
                                取消
                            </button>
                        </div>
                    )}
                    {error && (
                        <p className={styles.batchPickerError} role="alert">
                            {error}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
