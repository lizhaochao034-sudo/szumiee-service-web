import { type NextRequest } from 'next/server'

const backendUrl = process.env.SERVICE_API_URL ?? 'http://127.0.0.1:8002'

/** 把学习进度请求转发到服务平台 API，保留会话 Cookie 与 Origin。 */
async function forward(request: NextRequest, path: string[], method: 'GET' | 'PUT') {
  const target = `${backendUrl}/api/v1/${path.join('/')}`
  const headers = new Headers()
  const cookie = request.headers.get('cookie')
  const origin = request.headers.get('origin')
  if (cookie) headers.set('cookie', cookie)
  if (origin) headers.set('origin', origin)
  if (method === 'PUT') headers.set('content-type', request.headers.get('content-type') ?? 'application/json')
  const response = await fetch(target, {
    method,
    headers,
    body: method === 'PUT' ? await request.text() : undefined,
    cache: 'no-store',
    redirect: 'error',
  })
  const resultHeaders = new Headers({ 'Cache-Control': 'no-store' })
  const contentType = response.headers.get('content-type')
  if (contentType) resultHeaders.set('content-type', contentType)
  return new Response(response.body, { status: response.status, headers: resultHeaders })
}

type Context = { params: Promise<{ path: string[] }> }

/** 读取学习进度快照。 */
export async function GET(request: NextRequest, context: Context) {
  const { path } = await context.params
  try {
    return await forward(request, path, 'GET')
  } catch {
    return Response.json({ code: 'LEARNING_UNAVAILABLE' }, { status: 503 })
  }
}

/** 勾选或撤销任务/整章。 */
export async function PUT(request: NextRequest, context: Context) {
  const { path } = await context.params
  try {
    return await forward(request, path, 'PUT')
  } catch {
    return Response.json({ code: 'LEARNING_UNAVAILABLE' }, { status: 503 })
  }
}
