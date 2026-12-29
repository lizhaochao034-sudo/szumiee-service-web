/** 同一部署下的标签页只广播身份变化，不传账号、凭据或表单内容。 */
const channelName = `training:session:${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}`;
const eventName = 'training:session-changed';

/** 登录或退出成功后提醒当前页面和其他页面重新读取当前身份。 */
export function notifySessionChange() {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName));
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(channelName);
    channel.postMessage('changed');
    channel.close();
}

/**
 * 订阅登录状态变化，仅以服务端回读结果确定当前用户。
 *
 * @param refresh 清理上一账号的数据并重读当前页面。
 * @returns 组件卸载时解除订阅的函数。
 */
export function watchSessionChange(refresh: () => void) {
    const onLocalChange = () => refresh();
    if (typeof window !== 'undefined') window.addEventListener(eventName, onLocalChange);
    let channel: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(channelName);
        channel.onmessage = event => {
            if (event.data === 'changed') refresh();
        };
    }
    return () => {
        if (typeof window !== 'undefined') window.removeEventListener(eventName, onLocalChange);
        channel?.close();
    };
}
