// 显示依赖后端数据的首页待办摘要与导航入口。
import styles from './pending-panel.module.css';

const labels: Record<string, string> = {
    plan: '我的规划',
    todos: '待办',
    messages: '消息',
    profile: '我的档案',
    achievements: '我的成就',
    level: '工程师等级',
    history: '历史聊天记录',
    review: '大作业审核',
    publish: '汇报发布',
    onsite: '大作业汇报',
    cert: '等级认定',
    students: '我负责的学员',
    attention: '需要关注',
    mgmtStudents: '学生情况',
};
const planTitles = ['本年', '本月', '本周', '今天'];

/** 在尚未取得账户身份时展示前端可知的页面轮廓，后端数据区保持加载占位。 */
export default function PendingPanel({ section }: { section: string }) {
    const label = labels[section] ?? '页面数据';

    if (section === 'plan') {
        return (
            <div className={styles.stack} aria-busy="true">
                <p className={styles.status} role="status">
                    <span className={styles.spinner} aria-hidden="true" />
                    正在加载{label}…
                </p>
                <div className={styles.planCards} aria-hidden="true">
                    {planTitles.map((title) => (
                        <section key={title} className={styles.planCard}>
                            <h2>
                                {title}
                                <span className={`${styles.bar} ${styles.count}`} />
                            </h2>
                            <div className={styles.planForm}>
                                <span className={`${styles.bar} ${styles.field}`} />
                                <span className={`${styles.bar} ${styles.date}`} />
                                <span className={`${styles.bar} ${styles.action}`} />
                            </div>
                        </section>
                    ))}
                </div>
            </div>
        );
    }

    if (section === 'profile') {
        return (
            <div className={styles.stack} aria-busy="true">
                <p className={styles.status} role="status">
                    <span className={styles.spinner} aria-hidden="true" />
                    正在加载{label}…
                </p>
                <div className={styles.profileFrame} aria-hidden="true">
                    <div className={styles.profileHeader}>
                        <span className={`${styles.bar} ${styles.avatar}`} />
                        <span className={`${styles.bar} ${styles.name}`} />
                        <span className={`${styles.bar} ${styles.unit}`} />
                    </div>
                    <div className={styles.profileCard}>
                        <div className={styles.profileFields}>
                            {Array.from({ length: 8 }, (_, index) => (
                                <div key={index} className={styles.profileCell}>
                                    <span className={`${styles.bar} ${styles.label}`} />
                                    <span
                                        className={`${styles.bar} ${index % 3 === 0 ? styles.valueLong : styles.value}`}
                                    />
                                </div>
                            ))}
                        </div>
                        <div className={styles.experience}>
                            <span className={`${styles.bar} ${styles.experienceTitle}`} />
                            <span className={`${styles.bar} ${styles.label}`} />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.stack} aria-busy="true">
            <p className={styles.status} role="status">
                <span className={styles.spinner} aria-hidden="true" />
                正在加载{label}…
            </p>
            <div className={styles.panels} aria-hidden="true">
                <div className={styles.panel}>
                    <div className={styles.panelHead}>
                        <span className={`${styles.bar} ${styles.title}`} />
                        <span className={`${styles.bar} ${styles.control}`} />
                    </div>
                    {Array.from({ length: 4 }, (_, index) => (
                        <div key={index} className={styles.row}>
                            <span className={`${styles.bar} ${styles.rowShort}`} />
                            <span className={`${styles.bar} ${styles.rowLong}`} />
                            <span className={`${styles.bar} ${styles.rowMedium}`} />
                            <span className={`${styles.bar} ${styles.pill}`} />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
