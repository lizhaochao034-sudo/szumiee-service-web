// 此页面提供学员和工作人员登录入口。
import type { Metadata } from 'next';
import LoginForm from './LoginForm';
import styles from './login.module.css';

export const metadata: Metadata = { title: '登录 · 培养服务平台' };

/** 渲染服务平台的居中登录卡片。 */
export default function LoginPage() {
    return (
        <main className={styles.page}>
            <section className={styles.card} aria-labelledby="login-title">
                <header>
                    <h1 id="login-title">登录</h1>
                    <p className={styles.brand}>卓工协会 · 培养服务平台</p>
                </header>
                <LoginForm />
                <p className={styles.hint}>
                    <span>账号由协会统一发放</span>
                    <span>忘记密码请联系培训部管理员。</span>
                </p>
            </section>
        </main>
    );
}
