// 解析学习进度链接，交给公共导航显示课程或章节。
import Today from '../today/Today';

export const metadata = { title: '学习进度 · 卓工协会' };

/**
 * 兼容新旧链接参数，章节归属由取得课程数据后的客户端核对。
 *
 * @param props Next.js 提供的异步查询参数。
 * @returns 携带定位信息的学习页，或无效链接提示。
 */
export default async function LearningPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    const course = params['courseId'] ?? params['course'];
    const chapter = params['chapter'] ?? params['chapterId'];
    const level = params['level'];
    const resume = params['resume'];

    if ([course, chapter, level].some((value) => Array.isArray(value) || value === '')) {
        return <main>链接参数无效，请从学习进度重新进入。</main>;
    }

    return (
        <Today
            section="learning"
            learningSelection={{
                courseId: course as string | undefined,
                chapterId: chapter as string | undefined,
                levelId: level as string | undefined,
                resumeId: typeof resume === 'string' ? resume : undefined,
            }}
        />
    );
}
