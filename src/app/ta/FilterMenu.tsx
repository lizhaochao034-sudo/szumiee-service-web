'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './filter-menu.module.css';

type Option = { value: string; label: string };

/** 用按钮展开统一弹层选项，供课程筛选和表单选择复用；点击外部或 Escape 收起。 */
export default function FilterMenu({
    options,
    value,
    onChange,
    label,
    triggerLabel,
    disabled = false,
    wide = false,
}: {
    options: Option[];
    value: string;
    onChange: (value: string) => void;
    label: string;
    triggerLabel?: string;
    disabled?: boolean;
    /** 表单里的长选项使用整行触发器、左对齐弹层和自动换行。 */
    wide?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const current = options.find((option) => option.value === value);

    useEffect(() => {
        if (!open) return;
        const closeOutside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        const closeByKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeByKey);
        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeByKey);
        };
    }, [open]);

    return (
        <div className={`${styles.wrap} ${wide ? styles.wide : ''}`} ref={root}>
            <button
                type="button"
                className={styles.trigger}
                data-active={!!value}
                disabled={disabled}
                title={triggerLabel && current ? `${label}：${current.label}` : undefined}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen((visible) => !visible)}
            >
                {triggerLabel ?? `筛选${value && current ? `  ${current.label}` : ''}`}
            </button>
            {open && (
                <div className={styles.pop} role="listbox" aria-label={label}>
                    {options.map((option) => (
                        <button
                            type="button"
                            role="option"
                            key={option.value}
                            aria-selected={option.value === value}
                            className={styles.option}
                            onClick={() => {
                                onChange(option.value);
                                setOpen(false);
                            }}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
