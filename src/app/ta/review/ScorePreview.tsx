// 此组件校验评分输入并提交现场汇报结论。
import { useState } from 'react';
import type { Criterion, ScoreConfirmation } from '../../../api/generated';
import styles from './review.module.css';

/** 按实际小数位对齐后再比较或合计，不预设业务精度，也不以浮点误差改变分值。 */
function scoreUnits(values: string[]) {
    const parts = values.map((value) => value.split('.'));
    const scale = parts.reduce((size, [, fraction]) => Math.max(size, fraction?.length ?? 0), 0);
    const units = parts.map(([whole, fraction = '']) => BigInt(whole + fraction.padEnd(scale, '0')));
    return { scale, units };
}

/** 只对已校验的分数求和，合计不展示多余的小数末位零。 */
function sumScores(values: string[]) {
    const { scale, units } = scoreUnits(values);
    const sum = units.reduce((total, value) => total + value, BigInt(0));
    const digits = String(sum).padStart(scale + 1, '0');
    if (!scale) return digits;
    const fraction = digits.slice(-scale).replace(/0+$/, '');
    return digits.slice(0, -scale) + (fraction ? `.${fraction}` : '');
}

type ScoreProps = {
    criteria: Criterion[];
    canConfirm: boolean;
    busy: boolean;
    onConfirm: (scores: Pick<ScoreConfirmation, 'dimensions' | 'result' | 'comment'>) => void;
};

/** 按当前大项核对原值与步长。配置未就绪时仅供试填，确认前须再次核对不可更改的结论。 */
export default function ScorePreview({ criteria, canConfirm, busy, onConfirm }: ScoreProps) {
    const [values, setValues] = useState<string[]>([]);
    const [decision, setDecision] = useState<'pass' | 'reject' | null>(null);
    const [note, setNote] = useState('');
    const [confirming, setConfirming] = useState(false);
    const needsReason = decision === 'reject' && !note.trim();
    const limits = criteria.map((criterion) => criterion.maxScoreText);
    const decimal = /^\d+(?:\.\d+)?$/;
    if (!criteria.length || limits.some((value) => !decimal.test(value))) {
        return (
            <article>
                <h3>评分细则</h3>
                <p>{criteria.length ? '评分满分配置异常，请核对作业模板。' : '该课程暂无评分细则'}</p>
            </article>
        );
    }
    const rows = criteria.map((criterion, index) => {
        const score = values[index] ?? '';
        let invalidRange = !!score && !decimal.test(score);
        let invalidStep = false;
        if (score && !invalidRange) {
            const [points, maximum, step] = scoreUnits([score, limits[index], criterion.scoreStep ?? '0']).units;
            invalidRange = points > maximum;
            invalidStep = !invalidRange && step > BigInt(0) && points % step !== BigInt(0);
        }
        return { criterion, score, invalid: invalidRange || invalidStep, invalidStep };
    });
    const entered = rows.filter((row) => row.score && !row.invalid).map((row) => row.score);
    const subtotal = rows.some((row) => row.invalid) || !entered.length ? '—' : sumScores(entered);
    const isReadyToSubmit = entered.length === rows.length;

    function submit() {
        if (busy || !canConfirm || !isReadyToSubmit || !decision || needsReason) return;
        if (!confirming) return setConfirming(true);
        setConfirming(false);
        onConfirm({
            result: decision,
            comment: note.trim() || null,
            dimensions: rows.map(({ criterion, score }) => ({ key: criterion.id, score })),
        });
    }

    return (
        <article aria-label={canConfirm ? '现场评分' : '评分试填'}>
            <div className={styles.line}>
                <h3>评分细则</h3>
                <output>
                    合计 {subtotal} / 满分 {sumScores(limits)}
                </output>
            </div>
            <p>
                已填 {entered.length}/{rows.length} 项。
                {canConfirm
                    ? '确认前切换学员或刷新会清空本次填写。'
                    : '仅供试填，分数、记录和结论均不保存，切换学员或刷新后清空。'}
            </p>
            {rows.map(({ criterion, score, invalid, invalidStep }, index) => (
                <div key={criterion.id} className={styles.rubric}>
                    <label className={styles.line}>
                        <strong>{criterion.name}</strong>
                        <span>
                            <input
                                aria-label={`${criterion.name}分数`}
                                inputMode="decimal"
                                autoComplete="off"
                                disabled={busy}
                                aria-invalid={invalid}
                                value={score}
                                onChange={(event) => {
                                    const next = values.slice();
                                    next[index] = event.target.value;
                                    setValues(next);
                                    setDecision(null);
                                    setConfirming(false);
                                }}
                            />{' '}
                            / {limits[index]} 分
                        </span>
                    </label>
                    {invalidStep ? (
                        <p role="alert">请输入 {criterion.scoreStep} 的整数倍。</p>
                    ) : invalid ? (
                        <p role="alert">请输入 0 至 {limits[index]} 之间的分数。</p>
                    ) : (
                        criterion.scoreStep && <p>每次递增 {criterion.scoreStep} 分</p>
                    )}
                    <ul>
                        {criterion.items.map((text, position) => (
                            <li key={position}>{text}</li>
                        ))}
                    </ul>
                </div>
            ))}
            <h3>
                <label htmlFor="defense-note">答辩记录</label>
            </h3>
            <p id="defense-hint">通过时选填，不通过时请说明原因，方便学员修改后重报。</p>
            <textarea
                id="defense-note"
                rows={3}
                autoComplete="off"
                maxLength={1000}
                value={note}
                disabled={busy}
                onChange={(event) => {
                    setNote(event.target.value);
                    setConfirming(false);
                }}
                required={decision === 'reject'}
                aria-invalid={needsReason}
                aria-describedby={needsReason ? 'defense-error' : 'defense-hint'}
                placeholder="记录现场答辩情况，或填写不通过的原因"
            />
            {needsReason && (
                <p id="defense-error" role="alert">
                    请在答辩记录中说明不通过的原因。
                </p>
            )}
            <fieldset className={styles.decision} disabled={busy || !isReadyToSubmit} aria-describedby="decision-hint">
                <legend>{canConfirm ? '评审结论' : '评审结论（试选）'}</legend>
                <p id="decision-hint">
                    {isReadyToSubmit ? '合计仅供参考。请自主选择，改分后需重新选择。' : '请先填齐各项有效分数。'}
                </p>
                <label>
                    <input
                        type="radio"
                        name="decision"
                        checked={decision === 'pass'}
                        onChange={() => {
                            setDecision('pass');
                            setConfirming(false);
                        }}
                    />
                    通过
                </label>
                <label>
                    <input
                        type="radio"
                        name="decision"
                        checked={decision === 'reject'}
                        onChange={() => {
                            setDecision('reject');
                            setConfirming(false);
                        }}
                    />
                    不通过
                </label>
            </fieldset>
            {canConfirm && (
                <>
                    {confirming && (
                        <p role="status">
                            本次合计 {subtotal} 分，结论为{decision === 'pass' ? '通过' : '不通过'}。
                            确认后将通知学员，成绩和结论无法修改。
                        </p>
                    )}
                    <div className={styles.actions}>
                        {confirming && (
                            <button disabled={busy} onClick={() => setConfirming(false)}>
                                返回修改
                            </button>
                        )}
                        <button disabled={busy || !isReadyToSubmit || !decision || needsReason} onClick={submit}>
                            {confirming ? '确认并锁定' : '确认评分'}
                        </button>
                    </div>
                </>
            )}
        </article>
    );
}
