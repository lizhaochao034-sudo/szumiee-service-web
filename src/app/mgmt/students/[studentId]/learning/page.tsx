// 此页面展示指定学员的只读学习进度。
import Today from '../../../../today/Today';

export const metadata = { title: '学员学习进度 · 卓工协会' };

/** 在部长导航壳层中呈现指定学员的只读学习页。 */
export default async function ManagementStudentLearningPage({ params }: { params: Promise<{ studentId: string }> }) {
    const { studentId } = await params;
    return <Today section="mgmtStudents" managementStudentId={studentId} />;
}
