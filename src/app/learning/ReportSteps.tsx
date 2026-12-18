import styles from './learning.module.css';

const reportSteps = ['提交材料', '助教审核', '确定汇报时间', '汇报通过'];

/** 学员和助教共用的当轮汇报步骤。第五步表示四步都已办理。 */
export default function ReportSteps({ step }: { step: number }) {
    return <ol className={styles.flow} aria-label="汇报步骤">
        {reportSteps.map((name, index) => {
            const position = index + 1;
            const done = position < step;

            return <li key={name} aria-current={position === step ? 'step' : undefined} data-done={done}>
                <span aria-hidden="true">{done ? '✓' : position}</span>
                <span>{name}{done && <span className={styles.srOnly}>已完成</span>}</span>
            </li>;
        })}
    </ol>;
}
