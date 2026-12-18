/** 学习进度列表和章节详情使用培养端统一导航。 */
import Today from '../today/Today';

export const metadata = { title: '学习进度 · 卓工协会' };

/** 兼容旧链接的 chapter 参数，缺少课程时由客户端检查章节是否唯一。 */
export default async function LearningPage({ searchParams }: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    const course = params.courseId ?? params.course;
    const chapter = params.chapter ?? params.chapterId;
    const level = params.level;
    const resume = params.resume;

    if ([course, chapter, level].some((value) => Array.isArray(value) || value === '')) {
        return <main>链接参数无效，请从学习进度重新进入。</main>;
    }

    return <Today section="learning" learningSelection={{ courseId: course as string | undefined,
        chapterId: chapter as string | undefined, levelId: level as string | undefined,
        resumeId: typeof resume === 'string' ? resume : undefined }} />;
}
