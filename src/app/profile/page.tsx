import Today from '../today/Today';

export const metadata = { title: '我的档案 · 卓工协会' };

/** 本人档案沿用登录身份与导航，不依赖课程分配。 */
export default function ProfilePage() { return <Today section="profile" />; }
