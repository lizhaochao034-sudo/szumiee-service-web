'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import styles from './publish.module.css';

type AssistantChoice = { value: string; label: string };

/** 评价助教选择器：与批次、筛选一致的原型弹层，支持鼠标和键盘点选。 */
export default function AssistantPicker({
    value,
    options,
    onChange,
    disabled = false,
    loading = false,
    error = false,
}: {
    value: string;
    options: AssistantChoice[];
    onChange: (value: string) => void;
    disabled?: boolean;
    loading?: boolean;
    error?: boolean;
}) {
    const root = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const selected = options.find((option) => option.value === value);
    const locked = disabled || loading || error;

    function dismiss(focusTrigger = false) {
        setOpen(false);
        if (focusTrigger) trigger.current?.focus();
    }
    function choose(next: string) {
        onChange(next);
        setOpen(false);
        window.requestAnimationFrame(() => trigger.current?.focus());
    }
    function triggerKey(event: KeyboardEvent<HTMLDivElement>) {
        if (
            !event.nativeEvent.isTrusted ||
            open ||
            event.target !== trigger.current ||
            !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
        )
            return;
        event.preventDefault();
        setOpen(true);
    }
    useEffect(() => {
        if (!open) return;
        const menu = menuRef.current;
        if (!menu) return;
        const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="option"]')];
        const at = Math.max(
            0,
            options.findIndex((option) => option.value === value)
        );
        (items[at] ?? items[0])?.focus();
        const outside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) dismiss();
        };
        const handle = (event: Event) => {
            const key = event as globalThis.KeyboardEvent;
            if (!key.isTrusted && key.key !== 'Escape') return;
            if (key.key === 'Escape') {
                key.preventDefault();
                dismiss(true);
                return;
            }
            if (key.key === 'Tab') {
                setOpen(false);
                return;
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key.key)) {
                if (!items.length) return;
                key.preventDefault();
                key.stopPropagation();
                const current = items.findIndex((item) => item === document.activeElement);
                const backwards = key.key === 'ArrowUp';
                const index =
                    key.key === 'Home'
                        ? 0
                        : key.key === 'End'
                          ? items.length - 1
                          : (Math.max(0, current) + (backwards ? -1 : 1) + items.length) % items.length;
                items[index].focus();
                return;
            }
            if (key.key === 'Enter' || key.key === ' ') {
                const target = document.activeElement;
                if (target instanceof HTMLButtonElement && menu.contains(target)) {
                    key.preventDefault();
                    key.stopPropagation();
                    if (!key.repeat) target.click();
                }
            }
        };
        document.addEventListener('pointerdown', outside);
        menu.addEventListener('keydown', handle, true);
        return () => {
            document.removeEventListener('pointerdown', outside);
            menu.removeEventListener('keydown', handle, true);
        };
    }, [open, options, value]);
    return (
        <div className={styles.assistantPicker} ref={root} onKeyDown={triggerKey}>
            <button
                type="button"
                ref={trigger}
                className={styles.assistantTrigger}
                aria-label="评价助教"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls="report-assistant-options"
                disabled={locked}
                onClick={() => (open ? dismiss() : setOpen(true))}
            >
                <span>{selected?.label ?? (loading ? '正在读取助教…' : '暂不安排')}</span>
                <span className={styles.chevron} aria-hidden="true">
                    ⌄
                </span>
            </button>
            {open && (
                <div
                    id="report-assistant-options"
                    ref={menuRef}
                    className={styles.assistantPopover}
                    role="listbox"
                    aria-label="评价助教"
                >
                    {options.map((option) => (
                        <button
                            type="button"
                            role="option"
                            tabIndex={-1}
                            key={option.value || 'none'}
                            className={styles.assistantOption}
                            aria-selected={option.value === value}
                            onClick={() => choose(option.value)}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
