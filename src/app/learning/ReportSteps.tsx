// 展示学员提交、助教审核、排期和汇报状态步骤。
import { Fragment } from 'react';
import styles from './learning.module.css';

const reportSteps = ['提交材料', '助教审核', '确定汇报时间', '汇报通过'];

/**
 * 学员和助教共用的当轮汇报步骤，按原型显示完成、当前、退回和未开始状态。
 * @param step 当前步骤位置；大于四表示四步均已完成，未取得数据时省略并保持中性编号。
 * @param rejected 当前步骤是否未通过；只将当前步骤标为退回。
 */
export default function ReportSteps({ step, rejected = false }: { step?: number; rejected?: boolean }) {
    return (
        <ol className={styles.flow} aria-label="汇报步骤">
            {reportSteps.map((name, index) => {
                const position = index + 1;
                const known = step !== undefined;
                const allDone = known && step > 4;
                const done = known && (allDone || position < step);
                const state = !known
                    ? 'pending'
                    : done
                      ? 'done'
                      : position === step
                        ? rejected
                            ? 'error'
                            : 'active'
                        : 'pending';

                return (
                    <Fragment key={name}>
                        <li
                            className={styles.flowStep}
                            data-state={state}
                            data-done={done}
                            aria-current={known && position === step ? 'step' : undefined}
                        >
                            <span className={styles.flowDot} aria-hidden="true">
                                {done ? '✓' : state === 'error' ? '!' : position}
                            </span>
                            <span className={styles.flowLabel}>
                                {name}
                                {done && <span className={styles.srOnly}>已完成</span>}
                            </span>
                        </li>
                        {index < reportSteps.length - 1 && (
                            <li className={styles.flowLine} data-done={done} aria-hidden="true" />
                        )}
                    </Fragment>
                );
            })}
        </ol>
    );
}
