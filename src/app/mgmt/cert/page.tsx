import Today from '../../today/Today';

export const metadata = { title: '等级认定 · 卓工协会' };

/** 进入初审队列前核对当前部长身份。 */
export default function MinisterPage() { return <Today section="cert" />; }
