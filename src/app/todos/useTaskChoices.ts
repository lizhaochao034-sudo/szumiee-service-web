'use client';

/** 只从本人课程目录生成手动添加与本地匹配共用的任务选项。 */
import { useEffect, useState } from 'react';
import { readProgress, type TaskReference } from '../../api/generated';

export type Choice = { label: string; task: TaskReference };

/**
 * 核对目录归属，旧账号请求中止后不得填充新账号选项。
 * @param accountId 由本人待办面板核对，换号时面板重新挂载。
 * @returns 加载中为 undefined，服务不可用为 null，空数组表示本人没有任务。
 */
export function useTaskChoices(accountId: string | undefined) {
    const [choices, setChoices] = useState<Choice[] | null>();
    useEffect(() => {
        if (!accountId) return;
        const controller = new AbortController();
        void readProgress({
            baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
            cache: 'no-store',
            signal: controller.signal,
        })
            .then(({ data }) => {
                if (controller.signal.aborted) return;
                if (!data || data.draftScope !== accountId) throw new Error();
                setChoices(
                    data.levels.flatMap((level) =>
                        level.courses.flatMap((course) =>
                            course.chapters.flatMap((chapter) =>
                                chapter.sections.flatMap((section) =>
                                    section.tasks.map((task) => ({
                                        label: [
                                            course.name,
                                            chapter.name,
                                            section.name !== chapter.name && section.name,
                                            task.name,
                                        ]
                                            .filter(Boolean)
                                            .join(' · '),
                                        task: { courseId: course.id, chapterId: chapter.id, taskId: task.id },
                                    }))
                                )
                            )
                        )
                    )
                );
            })
            .catch(() => {
                if (!controller.signal.aborted) setChoices(null);
            });
        return () => controller.abort();
    }, [accountId]);
    return choices;
}
