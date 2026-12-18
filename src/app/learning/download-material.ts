/**
 * 下载本人选择的本机文件或已核验的临时材料，不向存储端发送登录信息。
 * @param source 本机文件或当前轮次的临时下载地址。
 * @param fileName 保存时建议使用的原文件名。
 * @param signal 换号、退出或切换材料时取消下载。
 * @throws 临时链接失效、重定向或下载失败时由调用方提示重新读取材料。
 */
export async function downloadMaterial(source: File | string, fileName: string, signal: AbortSignal) {
    let content: Blob;
    if (typeof source === 'string') {
        const result = await fetch(source, { signal, credentials: 'omit', cache: 'no-store', redirect: 'error' });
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
