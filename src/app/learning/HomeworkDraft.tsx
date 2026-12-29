'use client';

/** 编辑本人作业草稿，文件直传成功后再关联，正式提交只引用已保存的版本。 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
    issueHomeworkUpload,
    readHomeworkDraft,
    readResubmission,
    resubmitHomework,
    saveHomeworkDraft,
    saveResubmission,
    submitHomework,
    type Attachment,
    type Course,
    type Draft,
} from '../../api/generated';
import { downloadMaterial } from './download-material';
import styles from './learning.module.css';

type Props = { course: Course; assignment: NonNullable<Course['homework']>; draftScope: string };

type MaterialKind = 'ppt' | 'video';
type MaterialProps = {
    kind: MaterialKind;
    disabled: boolean;
    stored?: Attachment | null;
    file?: File;
    invalid?: boolean;
    onChange: (file?: File, invalid?: boolean) => void;
};

/** 选择汇报文件或不受类型限制的演示视频，并显示下载反馈。 */
function MaterialPicker({ kind, disabled, stored, file, invalid, onChange }: MaterialProps) {
    const slides = kind === 'ppt';
    const label = slides ? '汇报 PPT' : '演示视频';
    const picker = useRef<HTMLInputElement>(null);
    const [error, setError] = useState('');
    const [downloading, setDownloading] = useState(false);
    const downloadRequest = useRef<AbortController | null>(null);

    useEffect(() => () => downloadRequest.current?.abort(), []);

    function select(next?: File) {
        if (!next) return;
        const matches = slides ? /\.(pptx?|pdf)$/i.test(next.name) : true;

        if (!matches || !next.size) {
            onChange(undefined, true);
            setError(!next.size ? '文件为空，请重新选择。' : '请选择 PPT、PPTX 或 PDF。');
            return;
        }
        onChange(next);
        setError('');
    }

    async function download() {
        const controller = new AbortController();
        downloadRequest.current = controller;
        setDownloading(true);
        setError('');
        try {
            const source = file ?? stored?.downloadUrl;
            if (source) await downloadMaterial(source, file?.name ?? stored?.fileName ?? label, controller.signal);
        } catch {
            if (!controller.signal.aborted) setError('文件暂不可下载，请重新打开草稿后再试。');
        } finally {
            if (!controller.signal.aborted) setDownloading(false);
        }
    }

    return (
        <div className={styles.material}>
            <strong>
                {slides ? '①' : '③'} {label}
            </strong>
            <div className={styles.fileRow}>
                <input
                    hidden
                    ref={picker}
                    type="file"
                    accept={slides ? '.ppt,.pptx,.pdf' : undefined}
                    disabled={disabled}
                    aria-label={label}
                    onChange={(event) => {
                        select(event.currentTarget.files?.[0]);
                        event.currentTarget.value = '';
                    }}
                />
                <button
                    type="button"
                    disabled={disabled || downloading}
                    aria-label={`选择${label}`}
                    onClick={() => picker.current?.click()}
                >
                    选择文件
                </button>
                <span aria-live="polite">
                    {file?.name ?? stored?.fileName ?? (slides ? 'PPT、PPTX 或 PDF' : '未选择视频')}
                </span>
                <button
                    type="button"
                    disabled={disabled || invalid || downloading || (!file && !stored?.downloadUrl)}
                    aria-label={`下载${label}`}
                    onClick={download}
                >
                    {downloading ? '下载中…' : '下载'}
                </button>
            </div>
            {(file || invalid) && (
                <button
                    type="button"
                    disabled={disabled || downloading}
                    onClick={() => {
                        setError('');
                        onChange(undefined);
                    }}
                >
                    {stored ? '撤销替换' : '取消选择'}
                </button>
            )}
            {!file && stored && !stored.downloadUrl && <p role="alert">文件暂不可下载，请稍后重开草稿。</p>}
            {error && <p role="alert">{error}</p>}
        </div>
    );
}

/** 每次打开读取本人草稿，上传原件后保存材料版本并按该版本送审。
 *
 * @param props 当前课程、作业分区和本次页面对应的登录账号。
 * @returns 本人可操作的大作业草稿对话框。
 */
export default function HomeworkDraft({ course, assignment, draftScope }: Props) {
    const router = useRouter();
    const previous = assignment.resubmitFrom;
    const modal = useRef<HTMLDialogElement>(null);
    const request = useRef<AbortController | null>(null);
    const [phase, setPhase] = useState<'closed' | 'loading' | 'failed' | 'editing' | 'saving' | 'verify'>('closed');
    const [address, setAddress] = useState('');
    const [notice, setNotice] = useState('');
    const [saved, setSaved] = useState(false);
    const [stored, setStored] = useState<Draft | null>(null);
    const [uploadsEnabled, setUploadsEnabled] = useState(false);
    const [files, setFiles] = useState<Partial<Record<MaterialKind, File>>>({});
    const [invalidFiles, setInvalidFiles] = useState<Partial<Record<MaterialKind, boolean>>>({});
    const [uploading, setUploading] = useState('');
    const uploaded = useRef(new WeakMap<File, string>());
    const showMaterials = phase === 'editing' || phase === 'saving';
    const options = {
        baseUrl: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
        cache: 'no-store',
        path: { courseId: course.id },
    } as const;
    const missing = course.chapters.reduce(
        (count, chapter) => count + chapter.totalRequiredTasks - chapter.completedRequiredTasks,
        0
    );
    const hasRequired = course.chapters.some((chapter) => chapter.totalRequiredTasks > 0);
    const missingMaterials = [
        (invalidFiles.ppt || (!files.ppt && !stored?.ppt?.downloadUrl)) && '汇报文件',
        !address.trim() && '仓库链接',
        (invalidFiles.video || (!files.video && !stored?.video?.downloadUrl)) && '演示视频',
    ].filter(Boolean);
    const canSubmit = phase === 'editing' && uploadsEnabled && hasRequired && !missing && !missingMaterials.length;
    const canSave = phase === 'editing' && !invalidFiles.ppt && !invalidFiles.video;

    function selectMaterial(kind: MaterialKind, file?: File, invalid = false) {
        setFiles((current) => ({ ...current, [kind]: file }));
        setInvalidFiles((current) => ({ ...current, [kind]: invalid }));
        setNotice('');
    }

    function clearMaterials() {
        setStored(null);
        setFiles({});
        setInvalidFiles({});
        setUploading('');
        uploaded.current = new WeakMap();
    }

    useEffect(() => {
        const hide = () => {
            request.current?.abort();
            clearMaterials();
            modal.current?.close();
            setPhase('closed');
            setAddress('');
            setSaved(false);
        };
        window.addEventListener('pagehide', hide);
        return () => {
            request.current?.abort();
            window.removeEventListener('pagehide', hide);
        };
    }, []);

    function discard(expired: boolean) {
        request.current?.abort();
        clearMaterials();
        modal.current?.close();
        setAddress('');
        setSaved(false);
        if (expired) router.replace('/login');
        else window.location.reload();
    }

    async function open() {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        clearMaterials();
        setAddress('');
        setNotice('');
        setSaved(false);
        setPhase('loading');
        if (!modal.current?.open) modal.current?.showModal();
        const result = previous
            ? await readResubmission({
                  ...options,
                  signal: controller.signal,
                  path: { id: previous },
                  query: { courseId: course.id, assignmentId: assignment.assignmentId },
              })
            : await readHomeworkDraft({
                  ...options,
                  signal: controller.signal,
                  query: { assignmentId: assignment.assignmentId },
              });

        if (controller.signal.aborted) return;
        if (result.response?.status === 401) return discard(true);
        if (!result.data) {
            setPhase('failed');
            setNotice(result.response?.status === 409 ? '材料状态已变化，请刷新学习进度。' : '暂时无法读取草稿。');
            return;
        }
        if (
            result.data.draftScope !== draftScope ||
            (previous &&
                (!result.data.draft ||
                    result.data.draft.assignmentId !== assignment.assignmentId ||
                    result.data.draft.courseId !== course.id))
        ) {
            return discard(false);
        }
        setStored(result.data.draft);
        setUploadsEnabled(result.data.uploadsEnabled);
        setAddress(result.data.draft?.repoUrl ?? '');
        setPhase('editing');
    }

    function repositoryUrl() {
        const value = address.trim();
        const url = URL.parse(value);

        if (!url || !/^https?:\/\/\S+$/i.test(value) || url.username || url.password) {
            setNotice('请填写有效的 HTTP / HTTPS 仓库链接，不能包含账号和密码。');
            return;
        }
        setNotice('');
        return url.href;
    }

    function openRepository() {
        const url = repositoryUrl();
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }

    async function upload(kind: MaterialKind, file: File, signal: AbortSignal) {
        const existing = uploaded.current.get(file);
        if (existing) return existing;
        const label = kind === 'ppt' ? '汇报 PPT' : '演示视频';
        setUploading(`正在上传${label}…`);
        const result = await issueHomeworkUpload({
            baseUrl: options.baseUrl,
            cache: 'no-store',
            signal,
            body: {
                purpose: 'homework-material',
                courseId: course.id,
                assignmentId: assignment.assignmentId,
                draftScope,
                ...(previous && { previousId: previous }),
                fileType: kind,
                fileName: file.name,
                ...(file.type ? { contentType: file.type } : {}),
                size: file.size,
            },
        });
        if (signal.aborted) return;
        const ticket = result.data;
        if (!ticket) {
            const status = result.response?.status;
            if (status === 401) return discard(true);
            if (status === 409 || status === 404) return discard(false);
            setNotice(
                status === 400 || status === 422
                    ? `请核对${label}的名称和文件类型后重新选择。`
                    : `${label}暂不能上传。请重试，或取消选择后保存其他内容。`
            );
            return;
        }
        try {
            const uploadUrl = `${options.baseUrl}${ticket.uploadUrl}`;
            const transfer = await fetch(uploadUrl, {
                method: ticket.method,
                body: file,
                headers: ticket.headers,
                signal,
                credentials: 'same-origin',
                redirect: 'error',
            });
            if (!transfer.ok) throw new Error();
            if (signal.aborted) return;
            uploaded.current.set(file, ticket.objectKey);
            return ticket.objectKey;
        } catch {
            if (!signal.aborted) setNotice(`${label}上传失败，草稿未保存。请重试或取消选择。`);
        }
    }

    async function submit(draft: Draft, signal: AbortSignal) {
        setUploading('正在提交审核…');
        const common = {
            courseId: course.id,
            assignmentId: assignment.assignmentId,
            draftScope,
            expectedUpdatedAt: draft.updatedAt,
        };
        if (previous && (!draft.ppt || !draft.video || !draft.repoUrl)) {
            setPhase('verify');
            setUploading('');
            setNotice('请刷新学习进度，重新核对三项材料。');
            return;
        }
        const result = previous
            ? await resubmitHomework({
                  ...options,
                  signal,
                  path: { id: previous },
                  body: {
                      ...common,
                      requestKey: crypto.randomUUID(),
                      pptKey: draft.ppt!.objectKey,
                      videoKey: draft.video!.objectKey,
                      repoUrl: draft.repoUrl!,
                  },
              })
            : await submitHomework({ baseUrl: options.baseUrl, cache: 'no-store', signal, body: common });
        if (signal.aborted) return;
        if (result.response?.status === 401) return discard(true);
        if (result.data) return window.location.reload();
        const detail = result.error?.detail;
        clearMaterials();
        setAddress('');
        setPhase('verify');
        setNotice(
            result.response?.status === 409 && typeof detail === 'string'
                ? detail
                : '未能确认提交结果，请刷新学习进度核对。材料已保存。'
        );
    }

    async function save(forReview = false) {
        const controller = request.current;
        if (!canSave || !controller || controller.signal.aborted) return;
        if (forReview && !canSubmit) return;
        if (address.trim() && !repositoryUrl()) return;
        setPhase('saving');
        setNotice('');
        if (forReview && stored && !files.ppt && !files.video && address.trim() === stored.repoUrl) {
            return submit(stored, controller.signal);
        }
        const keys: { pptKey?: string; videoKey?: string } = {};
        if (uploadsEnabled) {
            for (const kind of ['ppt', 'video'] as const) {
                const file = files[kind];
                if (!file) continue;
                const key = await upload(kind, file, controller.signal);
                if (controller.signal.aborted) return;
                if (!key) {
                    setUploading('');
                    setPhase('editing');
                    return;
                }
                keys[`${kind}Key`] = key;
            }
        }
        setUploading('');
        const materials = {
            assignmentId: assignment.assignmentId,
            draftScope,
            repoUrl: address.trim() || null,
            ...keys,
        };
        const result = previous
            ? await saveResubmission({
                  ...options,
                  signal: controller.signal,
                  path: { id: previous },
                  query: { courseId: course.id },
                  body: { ...materials, expectedUpdatedAt: stored!.updatedAt },
              })
            : await saveHomeworkDraft({
                  ...options,
                  signal: controller.signal,
                  body: { ...materials, expectedUpdatedAt: stored?.updatedAt ?? null },
              });
        if (controller.signal.aborted) return;
        const status = result.response?.status;
        if (status === 401) return discard(true);
        if (result.data && result.data.draftScope !== draftScope) return discard(false);
        if (result.data?.draft) {
            if (forReview) return submit(result.data.draft, controller.signal);
            setSaved(true);
            modal.current?.close();
            return;
        }
        if (status === 404 || status === 409) setAddress('');
        setPhase(status === 404 || status === 409 ? 'failed' : 'editing');
        setNotice(
            status === 422
                ? '请填写不含账号和密码的 HTTP 或 HTTPS 仓库链接。'
                : status === 404 || status === 409
                  ? '作业状态已变化，请刷新学习进度。'
                  : '未能确认保存结果，请重新打开核对。'
        );
    }

    return (
        <>
            <button className={styles.reportButton} onClick={open}>
                {previous ? '重新汇报' : '我要汇报'}
            </button>
            {saved && <small role="status">{uploadsEnabled ? '草稿已保存' : '仓库链接草稿已保存'}</small>}
            <dialog
                className={styles.draft}
                ref={modal}
                aria-labelledby="draft-heading"
                onCancel={(event) => {
                    if (phase === 'saving') event.preventDefault();
                }}
                onClose={() => {
                    if (modal.current?.open) return;
                    request.current?.abort();
                    clearMaterials();
                    setPhase('closed');
                    setAddress('');
                }}
            >
                <div className={styles.draftTitle}>
                    <strong id="draft-heading">{course.name} 汇报申请</strong>
                    <small>{assignment.name}</small>
                    <button
                        type="button"
                        aria-label="关闭"
                        disabled={phase === 'saving'}
                        onClick={() => modal.current?.close()}
                    >
                        ×
                    </button>
                </div>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        void save();
                    }}
                >
                    <div className={styles.draftBody}>
                        {previous && <p>可沿用上轮材料或单独替换。提交后将重新审核和排期，上轮记录保留。</p>}
                        {missing > 0 && (
                            <div className={styles.draftWarning}>
                                本课还有 {missing} 项必做任务未完成， 当前进度 {course.progressPercent}
                                %。可以先保存草稿。
                            </div>
                        )}
                        {!hasRequired && (
                            <div className={styles.draftWarning}>暂无法确认本课必做任务。可以先保存草稿。</div>
                        )}
                        {showMaterials && (
                            <p>
                                {uploadsEnabled
                                    ? '保存草稿时上传所选文件。可以分次补充材料，只有点击“提交”才会送交助教审核。'
                                    : '草稿只保存仓库链接。文件仅供本次选择和下载，未上传，关闭后需重选。'}
                            </p>
                        )}
                        {showMaterials && (
                            <MaterialPicker
                                kind="ppt"
                                disabled={phase === 'saving'}
                                stored={stored?.ppt}
                                file={files.ppt}
                                invalid={invalidFiles.ppt}
                                onChange={(file, invalid) => selectMaterial('ppt', file, invalid)}
                            />
                        )}
                        {phase !== 'verify' && (
                            <div className={styles.material}>
                                <label htmlFor="draft-repo">② 代码仓库</label>
                                <input
                                    id="draft-repo"
                                    value={address}
                                    autoComplete="off"
                                    inputMode="url"
                                    placeholder="https://github.com/用户名/仓库"
                                    disabled={phase !== 'editing'}
                                    onChange={(event) => {
                                        setAddress(event.target.value);
                                        setNotice('');
                                    }}
                                />
                                <button type="button" disabled={phase !== 'editing'} onClick={openRepository}>
                                    打开仓库 ↗
                                </button>
                            </div>
                        )}
                        {showMaterials && (
                            <MaterialPicker
                                kind="video"
                                disabled={phase === 'saving'}
                                stored={stored?.video}
                                file={files.video}
                                invalid={invalidFiles.video}
                                onChange={(file, invalid) => selectMaterial('video', file, invalid)}
                            />
                        )}
                        {phase === 'editing' && uploadsEnabled && missingMaterials.length > 0 && (
                            <p aria-live="polite">提交前请补齐：{missingMaterials.join('、')}。</p>
                        )}
                        {uploading && <p role="status">{uploading}</p>}
                        {phase === 'loading' && <p role="status">正在读取草稿…</p>}
                        {notice && <p role="alert">{notice}</p>}
                    </div>
                    <footer>
                        <button type="button" disabled={phase === 'saving'} onClick={() => modal.current?.close()}>
                            取消
                        </button>
                        {phase === 'verify' ? (
                            <button type="button" onClick={() => window.location.reload()}>
                                刷新学习进度
                            </button>
                        ) : phase === 'failed' ? (
                            <button type="button" onClick={open}>
                                重新读取
                            </button>
                        ) : (
                            <>
                                <button disabled={!canSave}>{phase === 'saving' ? '保存中…' : '保存草稿'}</button>
                                {uploadsEnabled && (
                                    <button
                                        type="button"
                                        className={styles.reportButton}
                                        disabled={!canSubmit}
                                        onClick={() => void save(true)}
                                    >
                                        提交
                                    </button>
                                )}
                            </>
                        )}
                    </footer>
                </form>
            </dialog>
        </>
    );
}
