import Today from '../../today/Today';

export const metadata = { title: '大作业汇报 · 卓工协会' };

/** 进入现场汇报页，仅展示当前助教受指派的场次。 */
export default function HomeworkPage() { return <Today section="onsite" />; }
