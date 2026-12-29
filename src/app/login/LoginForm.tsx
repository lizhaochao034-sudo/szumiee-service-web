'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getRoleDestination } from './login-contract';
import { notifySessionChange } from '../session-change';
import styles from './login.module.css';

const REMEMBER_DEVICE_KEY = 'training:remember-device';
const REMEMBERED_USERNAME_KEY = 'training:last-login-username';
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const EMPTY_ERRORS = { username: '', password: '', form: '' };

/** 渲染登录表单，已有有效会话时自动进入首页，并支持本机长期登录。 */
export default function LoginForm() {
    const router = useRouter();
    const submitting = useRef(false);
    const formRef = useRef<HTMLFormElement>(null);
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [pending, setPending] = useState(false);
    const [sessionChecked, setSessionChecked] = useState(false);
    const [rememberSupported, setRememberSupported] = useState(true);
    const [errors, setErrors] = useState(EMPTY_ERRORS);

    // 只用本机存储回填账号和选项，密码与登录令牌不进入 Web Storage。
    useEffect(() => {
        try {
            const shouldRemember = localStorage.getItem(REMEMBER_DEVICE_KEY) === 'true';
            const rememberedUsername = localStorage.getItem(REMEMBERED_USERNAME_KEY);
            const fields = formRef.current?.elements;
            const checkbox = fields?.namedItem('rememberDevice');
            const usernameInput = fields?.namedItem('username');

            if (!shouldRemember) localStorage.removeItem(REMEMBERED_USERNAME_KEY);
            if (checkbox instanceof HTMLInputElement) checkbox.checked = shouldRemember;
            if (usernameInput instanceof HTMLInputElement) {
                usernameInput.value = shouldRemember && rememberedUsername?.trim() ? rememberedUsername.trim() : '';
            }
        } catch {
            // 浏览器禁用本地存储时仅影响下次回填，本次登录仍可使用。
        }
    }, []);

    // 新个人服务没有 rememberDevice，登录 Cookie 固定为30分钟；旧 API 才提供30天。
    useEffect(() => {
        if (sessionChecked && !rememberSupported) {
            const checkbox = formRef.current?.elements.namedItem('rememberDevice');
            if (checkbox instanceof HTMLInputElement) checkbox.checked = false;
        }
    }, [rememberSupported, sessionChecked]);

    // 回到登录地址时先回读服务端会话；有效时视作已登录，否则才显示可提交的表单。
    useEffect(() => {
        let active = true;

        void fetch(`${base}/api/auth/me`, { credentials: 'same-origin', cache: 'no-store' })
            .then(async (response) => {
                if (!response.ok) {
                    const probe = await fetch(`${base}/api/v1/me/appearance`, {
                        credentials: 'same-origin',
                        cache: 'no-store',
                    }).catch(() => null);
                    if (active) setRememberSupported(probe?.status === 404);
                    return null;
                }
                const identity: unknown = await response.json().catch(() => null);

                return getRoleDestination(identity);
            })
            .then((destination) => {
                if (!active) return;
                if (destination) router.replace(destination);
                else setSessionChecked(true);
            })
            .catch(() => {
                // 会话服务暂不可用时仍允许提交登录请求，由登录接口返回可见错误。
                if (active) setSessionChecked(true);
            });

        return () => {
            active = false;
        };
    }, [router]);

    function handleRememberPreference(event: ChangeEvent<HTMLInputElement>) {
        try {
            localStorage.setItem(REMEMBER_DEVICE_KEY, event.currentTarget.checked ? 'true' : 'false');
            if (!event.currentTarget.checked) localStorage.removeItem(REMEMBERED_USERNAME_KEY);
        } catch {
            // 浏览器禁用本地存储时仅影响下次回填，本次登录仍由服务端 Cookie 控制。
        }
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting.current || !sessionChecked) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const loginName = String(data.get('username') ?? '').trim();
        const password = String(data.get('password') ?? '');
        const rememberDevice = rememberSupported && data.get('rememberDevice') === 'on';
        const validation = {
            username: loginName ? '' : '请输入用户名',
            password: password ? '' : '请输入密码',
            form: loginName && password ? '' : '请填写用户名和密码',
        };

        setErrors(validation);
        if (validation.username || validation.password) {
            form.querySelector<HTMLInputElement>(validation.username ? '#username' : '#password')?.focus();
            return;
        }
        submitting.current = true;
        setPending(true);
        let navigating = false;

        try {
            const response = await fetch(`${base}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ username: loginName, password, rememberDevice }),
            });

            if (!response.ok) {
                const formError =
                    response.status === 401
                        ? '用户名或密码不正确'
                        : response.status === 503
                          ? '登录服务暂不可用，请稍后重试。'
                          : '登录失败，请稍后重试。';

                setErrors({ ...validation, form: formError });
                return;
            }
            // 登录响应只负责建立会话；回读服务端当前身份，使用最新 menu_scopes / role_label。
            const identityResponse = await fetch(`${base}/api/auth/me`, {
                credentials: 'same-origin',
                cache: 'no-store',
            });
            if (!identityResponse.ok) {
                setErrors({ ...validation, form: '暂时无法确认登录身份，请联系培训部管理员。' });
                return;
            }
            notifySessionChange();
            try {
                localStorage.setItem(REMEMBER_DEVICE_KEY, rememberDevice ? 'true' : 'false');
                if (rememberDevice) localStorage.setItem(REMEMBERED_USERNAME_KEY, loginName);
                else localStorage.removeItem(REMEMBERED_USERNAME_KEY);
            } catch {
                // 本地存储仅用于回填用户名；服务端 Cookie 不依赖本地存储。
            }
            const destination = getRoleDestination(await identityResponse.json().catch(() => null));

            if (!destination) {
                setErrors({ ...validation, form: '暂时无法确认登录身份，请联系培训部管理员。' });
                return;
            }
            router.replace(destination);
            navigating = true;
        } catch {
            setErrors({ ...validation, form: '登录请求失败，请检查网络后重试。' });
        } finally {
            if (!navigating) {
                submitting.current = false;
                setPending(false);
            }
        }
    }

    const isWaiting = pending || !sessionChecked;

    return (
        <form
            ref={formRef}
            method="post"
            action={`${base}/api/auth/login`}
            noValidate
            onSubmit={handleSubmit}
            aria-busy={isWaiting}
        >
            <div className={styles.field}>
                <label htmlFor="username">用户名</label>
                <input
                    id="username"
                    name="username"
                    autoComplete="username"
                    placeholder="请输入用户名"
                    required
                    readOnly={isWaiting}
                    aria-invalid={!!errors.username}
                    aria-describedby={errors.username ? 'username-error' : undefined}
                    onChange={() => setErrors((value) => ({ ...value, username: '', form: '' }))}
                />
                {errors.username && (
                    <p id="username-error" className={styles.error}>
                        {errors.username}
                    </p>
                )}
            </div>
            <div className={styles.field}>
                <label htmlFor="password">密码</label>
                <div className={styles.password}>
                    <input
                        id="password"
                        name="password"
                        type={passwordVisible ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="请输入密码"
                        required
                        readOnly={isWaiting}
                        aria-invalid={!!errors.password}
                        aria-describedby={errors.password ? 'password-error' : undefined}
                        onChange={() => setErrors((value) => ({ ...value, password: '', form: '' }))}
                    />
                    <button
                        type="button"
                        className={styles.toggle}
                        aria-controls="password"
                        aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
                        onClick={() => setPasswordVisible(!passwordVisible)}
                    >
                        <span
                            aria-hidden="true"
                            className={passwordVisible ? styles.eye : [styles.eye, styles.eyeClosed].join(' ')}
                        />
                    </button>
                </div>
                {errors.password && (
                    <p id="password-error" className={styles.error}>
                        {errors.password}
                    </p>
                )}
            </div>
            <label className={styles.rememberDevice}>
                <input
                    type="checkbox"
                    name="rememberDevice"
                    defaultChecked={false}
                    disabled={isWaiting || !rememberSupported}
                    onChange={handleRememberPreference}
                />
                <span>
                    <strong>
                        {rememberSupported ? '记住本机登录（30天）' : '记住本机登录（当前后端未启用）'}
                    </strong>
                    <span className={styles.rememberNote}>
                        {rememberSupported
                            ? '仅建议在个人设备启用；退出登录后会立即失效。'
                            : '当前后端只提供会话级登录（30分钟），本次仍可正常登录。'}
                    </span>
                </span>
            </label>
            <p className={[styles.error, styles.formError].join(' ')} role="alert">
                {errors.form}
            </p>
            <button type="submit" className={styles.submit} disabled={isWaiting}>
                {pending ? '登录中…' : '登录'}
            </button>
        </form>
    );
}
