# 卓工协会服务平台前端

本仓库是卓工协会服务平台的独立前端工程，采用 React、Next.js App Router 和 TypeScript。

## 页面与路由

| 路由 | 说明 |
| --- | --- |
| `/login` | 用户名密码登录；成功后按角色进入学习进度页 |
| `/learning-progress.html` | 学习进度：等级 / 课程 / 章节三栏 |
| `/chapter.html?chapter=<章节ID>` | 章节详情：本章进度、任务与说明、单任务勾选 |
| `/today`、`/ta/attention`、`/mgmt/students` | 早期占位页，未接入业务 |

静态页放在 `public/`，其余页面路由在 `src/app/`；接口同源代理在 `src/app/api/`。

## 本地开发

在 Ubuntu（WSL）中使用 Node.js 24 和 npm。使用 nvm 时，可运行 `nvm install` 和 `nvm use` 切换到项目记录的版本。

```bash
npm ci
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。若端口占用，以终端显示的地址为准。

本地默认把 `/api/*` 代理到 `http://127.0.0.1:8002`（后端默认端口）。需要指向其他地址时设置：

```bash
SERVICE_API_URL=http://127.0.0.1:8011 npm run dev
```

## 与后端的约定

浏览器只访问本服务的同源接口，由 Next 的 Route Handler 转发到 `SERVICE_API_URL`，会话 Cookie 因此可以同源携带。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/auth/login` | `{username,password}` → `{id,name,role}`，下发 `service_session` Cookie |
| `GET` | `/api/auth/me` | 当前登录身份；未登录 401 |
| `POST` | `/api/auth/logout` | 撤销会话，204 |
| `GET` | `/api/v1/me/learning-progress` | 学习进度快照 |
| `PUT` | `/api/v1/me/learning-progress/chapters/{id}/completion` | 整章勾选 |
| `PUT` | `/api/v1/me/learning-progress/chapters/{id}/tasks/{taskId}/completion` | 单任务勾选 |

- 写接口需要带 `{completed, expectedVersion}`；版本不一致返回 **409**，页面应重新读取。
- 未登录（401）时页面跳回 `/login`。
- Cookie 路径由后端 `COOKIE_PATH` 决定；子路径部署时必须与之匹配。

## 角色与入口

登录成功后统一进入 `/learning-progress.html`，左侧栏按 `role` 补充分组：

| 角色 | 侧边栏追加 |
| --- | --- |
| `student`（学员） | 无 |
| `ta`（助教） | 需要关注 / 我负责的学员 / 大作业审核 / 大作业汇报 |
| `mgmt`（服务平台管理员） | 学生情况 / 汇报发布 / 等级认定 |

这些条目目前是占位，点击提示「功能待接入」。

## 子路径部署

线上部署在 `/servicesys` 子路径下，构建时通过环境变量注入：

```bash
NEXT_BASE_PATH=/servicesys npm run build
```

`next.config.ts` 会启用 `output: 'standalone'` 与 `basePath`。构建产物需要把 `.next/static` 与 `public` 复制进 `.next/standalone` 后再上传。

页面内的接口、样式与跳转都按 `location.pathname` 前缀自动拼接，**不要在页面里写死 `/api/...` 或 `/login`**，否则子路径部署会 404/405。

nginx 侧只需一段反代（与 `/adminsys` 共用 18765 端口时，追加而非整份改写）：

```nginx
location /servicesys/ {
    proxy_cache off;
    proxy_pass http://127.0.0.1:18767;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto https;
}
```

## 检查与构建

```bash
npm run lint
npm run build
npm run start
```

`npm run start` 用于在本地运行构建后的版本。

## 尚未接入

- 大作业提交、审核、排期、评分与等级认定
- 消息、论坛、待办、我的规划、我的等级、我的成就、设置
- 全局搜索与 Agent 对话入口

## 注释规范

本项目采用 **Google 风格中文注释**。主要页面组件、导出的业务函数和自定义 Hook 使用中文 JSDoc，并按需说明参数、返回值和异常。规则和示例见 [AGENTS.md](./AGENTS.md#google-风格中文注释)。
