# 卓工协会服务平台前端

React 19 + Next.js 16（App Router）+ TypeScript。

## 现状

| 项 | 值 |
| --- | --- |
| 本地运行 | Node 24，`npm ci && npm run dev`，`http://localhost:3000` |
| 线上运行 | `/opt/szumiee-service-web`，127.0.0.1:18767，systemd `szumiee-service-web`，子路径 `/servicesys` |
| 后端 | `szumiee-service-api`，本地 127.0.0.1:8002，线上 127.0.0.1:8011 |
| 已实现 | 登录页、学习进度页、章节详情页、按角色显示侧边栏 |
| 未实现 | 大作业、助教端页面、管理端页面、消息、论坛、待办、规划、等级、成就、设置、搜索、Agent 入口 |

## 页面

| 路由 | 类型 | 内容 |
| --- | --- | --- |
| `/login` | Next 页面 | 用户名密码登录，成功后进入学习进度页 |
| `/learning-progress.html` | 静态页 | 等级 / 课程 / 章节三栏；整章勾选；课程资料 |
| `/chapter.html?chapter=<id>` | 静态页 | 本章进度、任务名称与说明、单任务勾选、上一/下一章 |
| `/today`、`/ta/attention`、`/mgmt/students` | Next 页面 | 占位，未接入业务 |

## 本地复现

```bash
npm ci
SERVICE_API_URL=http://127.0.0.1:8002 npm run dev
```

后端先启动，并在数据库执行过 `0002` 迁移、创建过联调账号（见后端 README）。

登录账号：

| 用户名 | 密码 | 角色 | 侧边栏 |
| --- | --- | --- | --- |
| `xueyuan` | `xueyuan` | student | 无额外分组 |
| `zhujiao` | `zhujiao` | ta | 助教：需要关注 / 我负责的学员 / 大作业审核 / 大作业汇报 |
| `buzhang` | `buzhang` | mgmt | 管理：学生情况 / 汇报发布 / 等级认定 |

助教与管理的菜单项为占位，点击提示「功能待接入」。

## 接口

浏览器只访问同源地址，由 Route Handler 转发到 `SERVICE_API_URL`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | `{username,password}` → `{id,name,role}`，下发 `service_session` |
| GET | `/api/auth/me` | 当前身份；未登录 401 |
| POST | `/api/auth/logout` | 204 |
| GET | `/api/v1/me/learning-progress` | 进度快照 |
| PUT | `/api/v1/me/learning-progress/chapters/{id}/completion` | 整章，`{completed,expectedVersion}` |
| PUT | `/api/v1/me/learning-progress/chapters/{id}/tasks/{taskId}/completion` | 单任务 |

409 表示版本冲突，页面重读；401 表示未登录，跳 `/login`。

## 代码组织

| 路径 | 内容 |
| --- | --- |
| `public/learning-progress.html` | 学习进度页（原生 JS，数据来自接口） |
| `public/chapter.html` | 章节页 |
| `public/learning.css` | 两页共用样式与深色主题变量 |
| `src/app/login/` | 登录页、表单、角色跳转 |
| `src/app/api/auth/` | 认证代理 |
| `src/app/api/v1/[...path]/route.ts` | 进度接口代理 |
| `next.config.ts` | `output: 'standalone'`，`NEXT_BASE_PATH` 控制子路径 |

## 子路径约束

`basePath` 是编译期常量，构建时注入：`NEXT_BASE_PATH=/servicesys npm run build`。

页面内所有地址跟随当前路径：

```js
const BASE = location.pathname.indexOf('/servicesys') === 0 ? '/servicesys' : '';
fetch(BASE + '/api/v1/me/learning-progress');
```

页面中不得出现写死的 `/api/...`、`/login`、绝对路径样式表；静态资源用相对路径。写死会在子路径部署时返回 404 或 405。

## 部署

见 [DEPLOY.md](DEPLOY.md)。设计取舍见 [DESIGN.md](DESIGN.md)。

## 常见错误

| 现象 | 原因 |
| --- | --- |
| 页面 404 | 前端服务未启动，或产物缺 `public` |
| 样式丢失 | 产物缺 `.next/static` |
| 登录失败、接口返回 405 | 请求落到同机器的管理后台，nginx location 缺失 |
| 登录成功但刷新 401 | 后端 `COOKIE_PATH` 与部署路径不一致 |
