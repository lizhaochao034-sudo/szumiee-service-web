/**
 * 下载本机文件或本人、评审当前获准读取的服务端材料。
 *
 * 同源材料交给浏览器下载管理器流式保存，外部旧地址仍使用带来源隔离的请求。
 *
 * @param source 本机文件、同源下载路由或兼容的外部存储地址。
 * @param fileName 浏览器保存时建议使用的原文件名。
 * @param signal 下载尚未启动时用于取消本次操作的信号。
 * @throws 外部存储请求失败时抛出异常，由调用方提示重试。
 */
export async function downloadMaterial(source: File | string, fileName: string, signal: AbortSignal) {
    let content: Blob;
    if (typeof source === 'string') {
        const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');
        const requestUrl = source.startsWith('/') ? `${basePath}${source}` : source;
        const target = new URL(requestUrl, window.location.origin);
        if (target.origin === window.location.origin) {
            if (signal.aborted) return;
            const link = document.createElement('a');
            link.href = target.href;
            link.download = fileName;
            link.click();
            return;
        }
        const result = await fetch(target, {
            signal,
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
        });
        if (!result.ok) throw new Error('材料暂不可用');
        content = await result.blob();
    } else {
        content = source;
    }
    if (signal.aborted) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(content);

    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
