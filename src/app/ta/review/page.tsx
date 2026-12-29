// 接入公共页面框架并提供助教作业审核页面路由。
import Today from '../../today/Today';

export const metadata = { title: '大作业审核 · 卓工协会' };

/** 进入大作业审核时重新核对当前助教职责。 */
export default function ReviewPage() {
    return <Today section="review" />;
}
