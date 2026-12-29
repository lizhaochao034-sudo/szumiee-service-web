// 根据作业材料审核与现场汇报结果确定展示阶段。
import type { Homework } from '../../api/generated';

/**
 * 为学习与等级页面提供一致的本人汇报状态，优先使用当次现场结论。
 * @param homework 当前课程的大作业快照。
 * @returns 步骤位置、说明、原型状态标记及退回标识，未知状态不推定已通过。
 */
export function reportStage(homework: Homework) {
    if (homework.reportRejection) {
        return { step: 1, label: '现场汇报未通过，请修改后重新汇报', badge: '未通过', rejected: true };
    }
    if (homework.reportPassed) return { step: 5, label: '现场汇报已通过', badge: '已通过', rejected: false };
    switch (homework.status.trim()) {
        case 'none':
        case '未提交':
        case 'draft':
        case '草稿':
            return { step: 1, label: '待提交材料', badge: '未提交', rejected: false };
        case 'review':
        case 'submitted':
        case '审核中':
        case '待审核':
            return { step: 2, label: '材料已提交，待助教审核', badge: '审核中', rejected: false };
        case 'approved':
        case 'reviewed':
        case '材料已通过':
            return { step: 3, label: '材料已通过，待排期', badge: '材料已通过', rejected: false };
        case 'scheduled':
        case '已排期':
            return { step: 4, label: '已排期，待现场汇报', badge: '已排期', rejected: false };
        case 'rejected':
        case '未通过':
            return { step: 1, label: '未通过，请重新提交材料', badge: '未通过', rejected: true };
        default:
            return { step: 0, label: '汇报进度待核对', badge: '待核对', rejected: false };
    }
}
