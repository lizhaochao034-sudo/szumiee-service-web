'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './model-provider.module.css';

export type ModelProvider = 'openai' | 'deepseek' | 'openai_compatible';

const options: { value: ModelProvider; label: string }[] = [
    { value: 'openai', label: 'OpenAI' },
    { value: 'deepseek', label: 'DeepSeek' },
    { value: 'openai_compatible', label: '自定义兼容接口（OpenAI-compatible）' },
];

/**
 * 用与筛选器一致的自定义浮层选择模型服务商，支持键盘、点击外部和 Escape 收起。
 * @param value 当前选择的服务商；空字符串表示尚未选择。
 * @param onChange 用户明确选中某一项时回调。
 * @param disabled 请求处理中禁止更改。
 */
/**
 * 选择模型服务商，并支持键盘和点击外部区域关闭菜单。
 * @param props 当前选项、变更回调和交互禁用状态。
 */
export default function ModelProviderPicker({
    value,
    onChange,
    disabled = false,
}: {
    value: ModelProvider | '';
    onChange: (value: ModelProvider) => void;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const choices = useRef<Array<HTMLButtonElement | null>>([]);
    const current = options.find((option) => option.value === value);

    useEffect(() => {
        if (!open) return;
        const initial = Math.max(
            0,
            options.findIndex((option) => option.value === value)
        );
        choices.current[initial]?.focus();
        const closeOutside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        const closeByKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            trigger.current?.focus();
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeByKey);
        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeByKey);
        };
    }, [open, value, disabled]);

    function moveTo(index: number) {
        choices.current[(index + options.length) % options.length]?.focus();
    }

    function choose(option: ModelProvider) {
        onChange(option);
        setOpen(false);
        trigger.current?.focus();
    }

    return (
        <div
            className={styles.picker}
            ref={root}
            onBlur={(event) => {
                if (!root.current?.contains(event.relatedTarget as Node)) setOpen(false);
            }}
        >
            <button
                type="button"
                ref={trigger}
                className={styles.trigger}
                data-placeholder={!value}
                aria-labelledby="model-provider-label model-provider-value"
                aria-haspopup="listbox"
                aria-expanded={open && !disabled}
                aria-controls="model-provider-options"
                disabled={disabled}
                onClick={() => {
                    if (!disabled) setOpen((visible) => !visible);
                }}
                onKeyDown={(event) => {
                    if (disabled) return;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        setOpen(true);
                    }
                }}
            >
                <span id="model-provider-value">{current?.label ?? '请选择服务商'}</span>
            </button>
            {open && !disabled && (
                <div
                    className={styles.menu}
                    id="model-provider-options"
                    role="listbox"
                    aria-labelledby="model-provider-label"
                >
                    {options.map((option, index) => (
                        <button
                            type="button"
                            role="option"
                            key={option.value}
                            ref={(element) => {
                                choices.current[index] = element;
                            }}
                            aria-selected={option.value === value}
                            disabled={disabled}
                            className={styles.option}
                            onClick={() => choose(option.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'ArrowDown') {
                                    event.preventDefault();
                                    moveTo(index + 1);
                                } else if (event.key === 'ArrowUp') {
                                    event.preventDefault();
                                    moveTo(index - 1);
                                } else if (event.key === 'Home') {
                                    event.preventDefault();
                                    moveTo(0);
                                } else if (event.key === 'End') {
                                    event.preventDefault();
                                    moveTo(options.length - 1);
                                }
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
