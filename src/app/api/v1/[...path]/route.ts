// 代理培养业务 API 并保护文件上传、下载与设置请求。
import { type NextRequest } from 'next/server';

const backendUrl = process.env.SERVICE_API_URL ?? 'http://127.0.0.1:8002';

/** 转发培养业务请求；大作业文件沿用请求和响应流，避免代理整包缓冲。 */
async function forward(request: NextRequest, path: string[], method: 'GET' | 'PUT' | 'POST' | 'DELETE') {
    const target = `${backendUrl}/api/v1/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
    const headers = new Headers();
    const cookie = request.headers.get('cookie');
    const origin = request.headers.get('origin');
    if (cookie) headers.set('cookie', cookie);
    if (origin) headers.set('origin', origin);
    const hasBody = method === 'PUT' || method === 'POST';
    const materialUpload = method === 'PUT' && path.length === 3 && path[0] === 'me' && path[1] === 'uploads';
    if (hasBody) headers.set('content-type', request.headers.get('content-type') ?? 'application/json');
    if (materialUpload) {
        const length = request.headers.get('content-length');
        if (length) headers.set('content-length', length);
    }
    const options: RequestInit & { duplex?: 'half' } = {
        method,
        headers,
        body: !hasBody ? undefined : materialUpload ? request.body : await request.text(),
        cache: 'no-store',
        redirect: 'error',
    };
    if (materialUpload) options.duplex = 'half';
    const response = await fetch(target, options);
    const resultHeaders = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = response.headers.get('content-type');
    if (contentType) resultHeaders.set('content-type', contentType);
    const materialDownload =
        method === 'GET' &&
        response.ok &&
        ((path.length === 3 && path[0] === 'me' && path[1] === 'homework-materials') ||
            (path.length === 4 && path[0] === 'me' && path[1] === 'learning-materials' && path[3] === 'content') ||
            (path.length === 6 &&
                path[0] === 'ta' &&
                path[1] === 'homework-submissions' &&
                path[3] === 'materials' &&
                path[5] === 'content'));
    if (materialDownload) {
        for (const name of ['content-disposition', 'content-length', 'x-content-type-options']) {
            const value = response.headers.get(name);
            if (value) resultHeaders.set(name, value);
        }
    }
    if (method === 'GET' && response.ok && path.join('/') === 'ta/students/export') {
        const owner = response.headers.get('x-roster-owner');
        if (owner) resultHeaders.set('X-Roster-Owner', owner);
        resultHeaders.set('Content-Disposition', 'attachment; filename="students.csv"');
    }
    return new Response(response.body, { status: response.status, headers: resultHeaders });
}

type Context = { params: Promise<{ path: string[] }> };

function isPersonalItem(path: string[]) {
    return (
        path.length === 3 &&
        path[0] === 'me' &&
        ['plans', 'todos', 'messages'].includes(path[1]) &&
        !!path[2] &&
        !/[\\/]/.test(path[2]) &&
        !['.', '..'].includes(path[2])
    );
}

/** 仅转发本人单条删除，保留查询串中的版本或消息页面账号。 */
export async function DELETE(request: NextRequest, context: Context) {
    const { path } = await context.params;
    const batchCatalog =
        path.length === 4 &&
        path.slice(0, 3).join('/') === 'mgmt/report-batches/catalog' &&
        !!path[3] &&
        !/[\\/]/.test(path[3]) &&
        !['.', '..'].includes(path[3]);
    const modelApiConfig = path.join('/') === 'me/model-api-config';
    if (!isPersonalItem(path) && !batchCatalog && !modelApiConfig) return new Response(null, { status: 405 });
    try {
        return await forward(request, path, 'DELETE');
    } catch {
        return Response.json(
            {
                detail: modelApiConfig
                    ? '模型 API 配置服务暂不可用'
                    : batchCatalog
                      ? '汇报批次服务暂不可用'
                      : path[1] === 'messages'
                        ? '消息服务暂不可用'
                        : '个人安排服务暂不可用',
            },
            { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}

/** 转发本人 AI 对话、作业、等级申请、待办、消息已读、助教审核与提醒和部长发布，文件内容不经该代理。 */
export async function POST(request: NextRequest, context: Context) {
    const { path } = await context.params;
    const submission =
        path.length === 4 &&
        path[1] === 'homework-submissions' &&
        !/[\\/]/.test(path[2]) &&
        !['.', '..'].includes(path[2]) &&
        ((path[0] === 'ta' && ['review', 'score', 'evaluation'].includes(path[3])) ||
            (path[0] === 'me' && path[3] === 'resubmit'));
    const publish = path.length === 2 && path[0] === 'mgmt' && path[1] === 'report-batches';
    const batchCatalog = path.length === 3 && path.join('/') === 'mgmt/report-batches/catalog';
    const certification = path.length === 3 && path.join('/') === 'me/certification/applications';
    const confirm =
        path.length === 5 &&
        path.slice(0, 3).join('/') === 'mgmt/certification/applications' &&
        !/[\\/]/.test(path[3]) &&
        !['.', '..'].includes(path[3]) &&
        path[4] === 'confirm';
    const todo =
        path[1] === 'todos' &&
        ((path.length === 2 && path[0] === 'me') ||
            (path.length === 4 && isPersonalItem(path.slice(0, 3)) && ['completion', 'restore'].includes(path[3])));
    const message =
        path[1] === 'messages' &&
        ((isPersonalItem(path) && path[2] === 'read-all') ||
            (path.length === 4 && isPersonalItem(path.slice(0, 3)) && path[3] === 'read'));
    const reminder =
        path.length === 4 &&
        path[0] === 'ta' &&
        path[1] === 'students' &&
        path[3] === 'reminders' &&
        !!path[2] &&
        !/[\\/]/.test(path[2]) &&
        !['.', '..'].includes(path[2]);
    const managementReminder =
        path.length === 4 &&
        path[0] === 'mgmt' &&
        path[1] === 'students' &&
        path[3] === 'reminders' &&
        !!path[2] &&
        !/[\\/]/.test(path[2]) &&
        !['.', '..'].includes(path[2]);
    const modelApiTest = path.join('/') === 'me/model-api-config/test';
    const chatCompletion = path.join('/') === 'me/chat/completions';
    if (
        !submission &&
        !publish &&
        !batchCatalog &&
        !certification &&
        !confirm &&
        !todo &&
        !message &&
        !reminder &&
        !managementReminder &&
        !modelApiTest &&
        !chatCompletion &&
        !['me/uploads/ticket', 'me/homework-submissions', 'me/plans'].includes(path.join('/'))
    ) {
        return new Response(null, { status: 405 });
    }
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        return Response.json({ detail: '只接收 JSON 参数' }, { status: 415 });
    }
    try {
        return await forward(request, path, 'POST');
    } catch {
        return Response.json(
            {
                detail: chatCompletion
                    ? 'AI 对话服务暂不可用'
                    : modelApiTest
                      ? '模型 API 测试服务暂不可用'
                      : message || reminder || managementReminder
                        ? '消息服务暂不可用'
                        : todo
                          ? '待办服务暂不可用'
                          : publish || batchCatalog
                            ? '汇报服务暂不可用'
                            : '作业服务暂不可用',
            },
            { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}

/** 读取本人会话、成就、档案、学习进度、消息、待办、作业及当前职责允许访问的材料。 */
export async function GET(request: NextRequest, context: Context) {
    const { path } = await context.params;
    try {
        return await forward(request, path, 'GET');
    } catch {
        if (path[0] === 'ta' && (path[1] === 'students' || path[1] === 'attention')) {
            return Response.json(
                { detail: '学员名单暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path[0] === 'me' && path[1] === 'learning-progress' && path[2] === 'staff') {
            return Response.json({ detail: '服务暂不可用' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }
        if (path[0] === 'me' && path[1] === 'chat-sessions') {
            return Response.json(
                { detail: '历史会话暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path[0] === 'me' && ['achievements', 'badges'].includes(path[1])) {
            return Response.json({ detail: '成就暂不可用' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }
        if (path.join('/') === 'me/profile') {
            return Response.json(
                { detail: '个人资料暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path.join('/') === 'me/association-profile') {
            return Response.json(
                { detail: '协会资料暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path.join('/') === 'me/notification-preferences') {
            return Response.json(
                { detail: '通知偏好服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path.join('/') === 'me/model-api-config') {
            return Response.json(
                { detail: '模型 API 配置服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path[0] === 'me' && path[1] === 'messages') {
            return Response.json(
                { detail: '消息服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path.join('/') === 'me/todos') {
            return Response.json(
                { detail: '待办服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        return Response.json({ code: 'LEARNING_UNAVAILABLE' }, { status: 503 });
    }
}

/** 更新个人安排和进度、保存草稿或为已发布的批次改期、安排评审。 */
export async function PUT(request: NextRequest, context: Context) {
    const { path } = await context.params;
    const materialUpload =
        path.length === 3 &&
        path[0] === 'me' &&
        path[1] === 'uploads' &&
        !!path[2] &&
        !/[\\/]/.test(path[2]) &&
        !['.', '..'].includes(path[2]);
    if (path[0] === 'me' && path[1] === 'uploads' && !materialUpload) return new Response(null, { status: 405 });
    if (materialUpload && !request.headers.get('content-type')) {
        return Response.json({ detail: '缺少文件媒体类型' }, { status: 415 });
    }
    const settingsPreference = ['me/notification-preferences', 'me/model-api-config'].includes(path.join('/'));
    if (path[0] === 'me' && ['plans', 'todos'].includes(path[1])) {
        if (!isPersonalItem(path)) return new Response(null, { status: 405 });
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
            return Response.json({ detail: '只接收 JSON 参数' }, { status: 415 });
        }
    }
    if (settingsPreference && request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        return Response.json({ detail: '只接收 JSON 参数' }, { status: 415 });
    }
    if (path[0] === 'mgmt') {
        if (
            path.length !== 4 ||
            path[1] !== 'report-batches' ||
            !['assistant', 'date'].includes(path[3]) ||
            /[\\/]/.test(path[2]) ||
            ['.', '..'].includes(path[2])
        )
            return new Response(null, { status: 405 });
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
            return Response.json({ detail: '只接收 JSON 参数' }, { status: 415 });
        }
    }
    try {
        return await forward(request, path, 'PUT');
    } catch {
        if (settingsPreference) {
            return Response.json(
                { detail: path[1] === 'model-api-config' ? '模型 API 配置服务暂不可用' : '通知偏好服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        if (path[1] === 'todos') {
            return Response.json(
                { detail: '待办服务暂不可用' },
                { status: 503, headers: { 'Cache-Control': 'no-store' } }
            );
        }
        return Response.json({ code: 'LEARNING_UNAVAILABLE' }, { status: 503 });
    }
}
