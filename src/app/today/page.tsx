// 解析首页查询参数并进入登录后的公共页面框架。
import Today from './Today';

export const metadata = { title: '首页 · 卓工协会' };

/** 学员、助教和部长共用本人首页。 */
export default function TodayPage() {
    return <Today />;
}
