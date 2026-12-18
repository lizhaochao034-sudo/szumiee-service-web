# 卓工协会服务平台前端

React 19 + Next.js 16（App Router）+ TypeScript。

## 现状

| 项 | 值 |
| --- | --- |
| 本地运行 | Node 24，`npm ci && npm run dev`，`http://localhost:3000` |
| 线上运行 | `/opt/szumiee-service-web`，127.0.0.1:18767，systemd `szumiee-service-web`，子路径 `/servicesys` |
| 后端 | `szumiee-service-api`，本地 127.0.0.1:8002，线上 127.0.0.1:8011 |
| 已实现 | 登录、统一个人首页、职责菜单、助教与部长最小名单、React 学习进度及章节详情、本人草稿。直传、首次提交和助教审核限隔离样本 |
| 本机隔离 | 本人待办、我的规划、等级条件、申请、必做锁定、部长初审、终审与发证样本、重提和改期。正式映射待核实 |
| 未接入 | 正式消息适配、成就、完整档案、Agent、完整六列名单等。论坛仅预览，待办候选仅本地匹配 |

## 页面

| 路由 | 类型 | 内容 |
| --- | --- | --- |
| `/login` | Next 页面 | 用户名密码登录，成功后统一进入 `/today` |
| `/learning` | Next 页面 | 等级 / 课程 / 章节三栏；整章勾选；课程资料 |
| `/learning?courseId=<id>&chapter=<id>` | Next 页面 | 本章进度、任务名称与说明、单任务勾选、上一/下一章 |
| `/today` | Next 页面 | 本人阶段进度、更新我的进度、按职责叠加菜单与分范围读取名单 |
| `/achievements` | Next 页面 | 本人奖章总数、获得明细与项目；仅隔离样本，证书在我的等级 |
| `/settings` | Next 页面 | 公共侧栏外观、通知本机偏好、本人资料入口、帮助、清理与退出；不对接推送 |
| `/ta/attention` | Next 页面 | 助教关注名单与工作台；D008 统计按课程筛选，待检验／待评价各预览最多 3 份 |
| `/mgmt/students` | Next 页面 | 部长概览、阶段课程矩阵和当前汇报申请列表；仅本机合成名册适配 |
| `/ta/review` | Next 页面 | 负责范围内的待审队列、材料和审核意见 |
| `/ta/homework` | Next 页面 | 当场指派的汇报队列、材料及后台评分细则，暂不写入成绩 |
| `/mgmt/publish` | Next 页面 | 部长选择学员、预览通知、发布批次及指派或更换评审，写入限隔离样本 |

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

助教与管理已有本机隔离实现；剩余页面及正式数据接入范围以项目进度和各验收记录为准。当前未接共享数据库、真实消息或生产服务。

## 接口

浏览器只访问同源地址，由 Route Handler 转发到 `SERVICE_API_URL`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | `{username,password}` → `{id,name,role,menu_scopes}`，下发 `service_session` |
| GET | `/api/auth/me` | 当前身份；未登录 401 |
| POST | `/api/auth/logout` | 204 |
| GET | `/api/v1/me/learning-progress` | 进度快照 |
| POST | `/api/v1/me/uploads/ticket` | 申请本课作业的单文件直传地址；平台只收元数据 |
| GET、PUT | `/api/v1/me/courses/{courseId}/homework-draft` | 本人草稿与文件回读，仅隔离样本开启直传 |
| POST | `/api/v1/me/homework-submissions` | 按已保存草稿版本首次提交，提交后从学习进度回读审核状态 |
| GET | `/api/v1/mgmt/homework-assignments` | 部长读取已发布的作业选项与说明 |
| GET | `/api/v1/mgmt/homework-submissions` | 获取指定作业下已审核通过、尚未排期的申请 |
| GET、POST | `/api/v1/mgmt/report-batches` | 查看或发布批次，重试沿用原请求键和内容 |
| GET | `/api/v1/mgmt/report-assistants` | 部长查看可指派的在任助教 |
| PUT | `/api/v1/mgmt/report-batches/{id}/assistant` | 按原评审编号校验后变更一场的评审 |
| GET | `/api/v1/ta/homework-submissions` | 助教待审队列、课程筛选与去重人数 |
| GET | `/api/v1/ta/homework-submissions/{id}` | 当次待审材料摘要与通过条件 |
| GET | `/api/v1/ta/homework-submissions/{id}/materials/{kind}` | 重新核对权限后获取文件或仓库地址 |
| POST | `/api/v1/ta/homework-submissions/{id}/review` | 办理材料审核，结果不明时回读原申请 |
| GET | `/api/v1/me/learning-progress/staff/{scope}/roster` | `ta` 或 `department_head` 的 `items` 名单。403 时清除旧名单并重新读取本人职责 |
| GET | `/api/v1/mgmt/students/overview` | 部长阶段人数概览；Q8 未定时关注人数为 `null` |
| GET | `/api/v1/mgmt/students/matrix` | 部长阶段 × 课程状态矩阵 |
| GET | `/api/v1/mgmt/homework-status` | 部长当前汇报申请及四步状态；课程和状态由页面独立筛选 |
| PUT | `/api/v1/me/learning-progress/chapters/{id}/completion` | 整章，`{completed,expectedVersion}` |
| PUT | `/api/v1/me/learning-progress/chapters/{id}/tasks/{taskId}/completion` | 单任务 |

409 表示版本冲突，页面重读；401 表示未登录，跳 `/login`。

## 代码组织

| 路径 | 内容 |
| --- | --- |
| `src/app/learning/` | React 学习进度页和章节详情；旧静态页仅作迁移对照 |
| `src/app/level/` | 按当前版本核对本人资格、申请状态与证书 |
| `src/app/plan/` | 本人四层规划、目标日期与冲突回读 |
| `src/app/todos/` | 本人待办筛选、增改、删除撤销、计划完成度及双向勾选。本地候选确认后逐条保存，不调用模型 |
| `src/app/messages/` | 本人消息列表、未读角标、详情、全部已读与移除个人副本。仅本机隔离数据 |
| `src/app/learning/ReportSteps.tsx` | 学员和助教共用的四步汇报条 |
| `src/app/ta/review/` | 助教审核页面、申请切换、材料核对和意见提交 |
| `src/app/learning/HomeworkDraft.tsx` | HW-02 保存时核对分区与版本。文件服务启用后按本课必做和材料条件开放 HW-03，结果不明时先刷新核对 |
| `src/app/session-change.ts` | 登录和退出后提醒同部署的首页及学习页重读本人数据，不广播身份或草稿 |
| `src/app/today/` | 首页、职责菜单、名单与原型导航图标 |
| `scripts/check_home.py`、`scripts/check_home.mjs` | 在 T1/T2 入口执行，使用同目录试点工具和外部六组样本验证生产构建 |

同视口视觉对照可用 `HOME_CASES=student`、`HOME_VISUAL=1` 运行首页脚本，配合 `SCREENSHOT_DIR` 将四门课、十四章合成样本的双视口截图和几何写到独立目录。默认六种身份回归仍用原样本；两种模式均只使用脚本自建的临时 PostgreSQL。
| `public/learning.css` | 旧静态页面样式，旧链接临时跳转 `/learning` 并保留查询参数 |
| `src/app/login/` | 登录页、表单、角色跳转 |
| `src/app/api/auth/` | 认证代理 |
| `src/app/api/v1/[...path]/route.ts` | 进度接口代理 |
| `src/api/generated/` | 从后端学习进度、大作业历史与等级 OpenAPI 生成的 TypeScript SDK |
| `next.config.ts` | `output: 'standalone'`，`NEXT_BASE_PATH` 控制子路径 |
| `scripts/check-api.mjs` | 在临时文件夹重新生成并与本仓 SDK 比对，可传入另一仓的快照路径 |

同步契约时先在 API 工作树运行 `python -m scripts.export_openapi`，将 `docs/learning.openapi.json` 更新到本仓的 `api/learning.openapi.json`，再运行 `npm run api:generate` 和 `npm run api:check -- <后端快照路径>`。业务规则先维护接口原稿。生成目录不手改。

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
