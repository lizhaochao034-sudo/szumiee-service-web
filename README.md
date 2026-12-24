# 培养服务平台前端

培养服务平台（学员 / 助教 / 部长）的 Web 前端，React 19 + Next.js 16 App Router + TypeScript。
**交接基线：2026-12-21 20:14（上海时间）**。与后端 [winwin52/szumiee-service-api](https://github.com/winwin52/szumiee-service-api) 配套；本仓库可独立启动构建，但真实业务数据来自 API，不内置真实课程/人员数据。

设计说明见 [DESIGN.md](DESIGN.md)，历史部署记录见 [DEPLOY.md](DEPLOY.md)。

## 当前状态

| 范围 | 当前状态 |
| --- | --- |
| 登录与角色 | 同源登录页；Cookie 会话、`menu_scopes` 决定学员/助教/部长菜单；按角色进入统一页面壳。 |
| 学员端 | 首页与阶段进度、学习进度/章节/任务、等级与申请、我的规划、待办、消息、档案、成就、历史聊天记录、设置。 |
| 助教端 | 需要关注工作台（三列汇总、**三列上方指标卡右下角筛选**，有数据才显示列表，一行一名成员）、我负责的学员（阶段/在学课程/当前章节/状态）、大作业审核、大作业汇报。 |
| 部长端 | 学生情况、汇报发布（大作业→学员→日期/时段→评价助教→预览/已发布）、等级认定。 |
| 视觉与全局布局 | 支持标准/宽屏、浅色/深色；页面主内容居中留白；**所有已登录页面底部都有对话栏**，展开层/底部栏与主内容同宽（不再把内部内容挤窄）。 |
| 对话栏 | 目前仅为**本地预览**：输入示例、收起即清除、不调用模型、不保存；这不是已接通的 Agent 产品功能。 |

### 已实现并在本地副本核对的主要行为

- **汇报时间统一**：发布/已发布安排/改期/学员学习与申请历史/助教详情统一展示日期 + 上午/下午，不显示具体时分；旧零点只显示日期。改期复用发布的上午/下午按钮，已经确认的时段保留锁定。实现位于 `src/app/report-period.ts`、`src/app/report-period.css`、`src/app/mgmt/publish/ReportPeriodPicker.tsx`。
- **原型化选择器**：`BatchPicker` 用按钮 + 浮层替代原生批次下拉，支持未选择、已保存批次、已发布历史、底部新建批次、保存项确认删除；缺编号旧批次用独立 key，**初始必须为“未选择”**。`AssistantPicker` 同样把“评价助教”的原生 select 替换为白底浮层，支持鼠标与键盘（方向键、Home/End、Enter/Space、Esc）。
- **助教关注页**：三张上方指标卡右下角各一个筛选（共用同一课程筛选、三处同步高亮）；负责人名单按总人数取齐、待审核自动分页取齐、待评价不再限 3 条；非空才渲染 `.metricBody`，行列高度随内容收紧。姓名/学时阶段/状态保持一行；刚完成且暂无在学课程的学员回退显示最近已完成课程。
- **我负责的学员**：阶段/在学课程/当前章节由 API 返回；没有在学课程时后端保留已完成课程的学习位置，不再整行显示横线。
- **等级认定**：不完整/虚拟数据不作为可办申请展示；没有「刷新队列」按钮；姓名可点选、支持批量确认；确认按钮紫色在普通/悬停/按下均保持紫底白字（模块样式覆盖全局 hover）。**页面只是界面，不会替用户自动提交或审批**。
- **全局对话栏**：文字精简（移除“本机预览”等提示小字、发送箭头、唤出技能占位、铺满图标）；右上为带边框的「收起」按钮。展开层外框居中与内容同宽，内部使用普通 24px 边距，不再用大块居中内边距压缩内容。
- **接口数据防护**：读回包做严格校验，不符合范围/结构/统计一致时不会被当成空数据；401/403 按会话处理；写操作保留幂等/回执，不把失败当成功。

### 已知限制与交接注意

- 最新代码在本地真实副本 + API 联调验证，**尚未部署到共享/生产环境**；部署与迁移审批由数据库/运维负责人另行确认。服务器记录见 [DEPLOY.md](DEPLOY.md)，以本 README 状态为准。
- 等级最终后台终审、证书签发仍不是本前端能独立完成的能力；申请提交后显示“待部长初审”，部长初审后显示“待后台终审”。
- 真实作业 PDF 正文与完整评分细则在本机数据中缺失，不能把名称/摘要当全文；界面不伪造。其它真实业务样例缺口见 API README。
- **个人资料页（2026-12-24）**：首页课程进度卡已移除旧等级 / 档案入口；档案已按两列字段卡重构。归属单位色块、协会状态、培训经历/座位所需的新字段目前未在 `/api/v1/me/profile` 响应中，前端显示中性的待核对状态，不按用户名推断。待后端补充的字段名、类型、来源线索与验收注意见 [个人资料后端协作请求](docs/profile-affiliation-backend.md)。
- **等级术语（2026-12-24）**：导航、页面标题、按钮与状态统一使用「工程师等级」和「认定」（如「初阶认定条件」「认定要求」「完成认定」「已认定」）；`/level` 路由、接口字段及鉴权技术用语不变。
- **章节进度精简（2026-12-24）**：工程师等级页的课程进度保留「章节进度 · 共 N 章」和每章一个内容自适应的浅色小色块（26px 高、6px 圆角、6px 间距，不铺满整行）；**色块本身就是该章的进度条**，整块按必做任务完成度填充，完成部分为浅紫底配强调色文字，未完成部分为浅灰底配次要文字，块内只显示「第一章」等章节序号。不显示详细章节名、百分比数字、勾选文字或额外的细进度条；无必做任务时保留空底轨。无障碍进度条语义仍逐章说明进度，完整章节信息留在学习进度页查看。
- **登录页（2026-12-24）**：品牌统一为「卓工协会 · 培养服务平台」，站点标题使用「培养服务平台」；标题区只保留标题与品牌，账号统一发放、忘记密码两条小字统一移到登录按钮下方，窄屏可换行。
- **模型 API 设置（2026-12-24）**：设置页保留 OpenAI、DeepSeek 和自定义 OpenAI-compatible 表单、API Key 显隐、按需显示的接口地址、状态与操作；服务商使用自定义白色圆角浮层。前端已按契约请求读取摘要、测试、保存、删除；加载后回填后端配置，密钥框为空并只显示脱敏占位，保存成功后清空；仅已保存且服务商/自定义地址未变时允许留空密钥复用，改目的地须重输。后端尚未实现，真实页面暂显示不可用；字段、错误与安全要求见 [模型 API 后端协作契约](docs/model-api-settings-backend-contract.md)。
- **设置内个人资料弹窗（2026-12-24）**：设置页「查看个人资料」改为在当前页面打开原生模态弹窗，复用现有只读资料字段与课程进度；可通过右上角关闭按钮、Esc 或点击遮罩关闭，关闭后仍停留在设置页，不再跳转到个人资料页。
- **设置页精简（2026-12-24）**：保留「隐私与数据」「帮助与反馈」「关于应用」三个折叠块，删除块内说明性小字（隐私保护说明、反馈途径说明与缓存清理说明）。「关于应用」保留版本展示、清理本机偏好缓存按钮与操作回执；外观、通知、个人资料、关于协会、我的大模型 API 与统一侧栏底部保留。
- **设置页数据后端化（2026-12-24）**：仅外观与内容宽度继续保存在本机；通知偏好改为 `GET/PUT /api/v1/me/notification-preferences`，协会资料改为 `GET /api/v1/me/association-profile`，个人资料与弹窗沿用已有 `/api/v1/me/profile`、`/api/v1/me/learning-progress`，模型 API 调用专用配置接口。通知的四个标签始终显示；加载中或读取失败无数据时，四个按钮保持原位、灰色禁用并显示“待连接”，有摘要后才显示“已开启/已关闭/总推送已关闭”。后端路由尚未实现，真实页面通知显示四行“待连接”及重新读取，协会/模型 API 显示“暂不可用”，不伪造默认值或“未配置”。接口表、字段、后端职责与验收见 [设置页后端接口契约](docs/settings-api-backend-contract.md)。
- **统一侧栏底部**：所有页面（含设置页）左下角固定显示同一组「设置」「退出登录」，尺寸和位置一致；设置页正文不再出现独立的红色退出按钮。
- **后端不可用时的前端骨架**：身份读取遇到网络失败或 5xx 时不再用整页错误替换内容。设置页仍渲染外观/内容宽度本机控件及各卡片，通知、个人资料、关于协会、模型 API 等账号数据保持“正在读取…”占位，不退回本机通知缓存、不伪造配置；规划、待办、消息、档案、成就等数据页按自身结构显示骨架与加载状态，侧栏个人资料显示“加载中…”，自动每 4 秒重试，服务恢复后自动回填；401 仍回到登录页。直接进入后端数据面板后的局部读取失败仍由该面板自行提示。
- 历史聊天记录接口可能因外部适配/旧数据不可用；底部 Agent 输入为纯本地预览，不保存、不外发。
- 本仓库不含数据库 dump、真实密钥、业务人员私人文件或自动化浏览器测试脚本的运行证据；本地 `.next*`、`node_modules`、截图等不入版本库。
- 旧 `DEPLOY.md` 和 `scripts/check_home.*` 包含早期隔离预览/端口记录，不能替代当前 `main` 状态或当作最新验收结果。

## 本地启动

要求 Node **24.x**（见 `package.json`）；`npm ci` 安装锁定依赖。

先启动对应 API（推荐本地地址 `http://127.0.0.1:8010`，完整配置见 API README）：

```bash
npm ci
export SERVICE_API_URL=http://127.0.0.1:8010
export NEXT_BASE_PATH=/servicesys
export NEXT_TELEMETRY_DISABLED=1
npm run build
npm run start -- -H 127.0.0.1 -p 3301
```

打开 <http://127.0.0.1:3301/servicesys/login>。Windows PowerShell 用 `$env:NAME='value'` 设置同名变量。`NEXT_BASE_PATH` 是 **构建期常量**；`SERVICE_API_URL` 是运行期上游。`npm run dev -- -p 3301` 可用于开发热更新，若要保留 `/servicesys` 子路径需同样在启动前设置 `NEXT_BASE_PATH`；本地不带子路径时可不设置它，并相应调整 API 的 `COOKIE_PATH`/`AUTH_ORIGINS`。

**仅本地预览演示账号**（由本地副本数据设置，不要用于公开/生产）：`xueyuan / xueyuan`（学员）、`zhujiao / zhujiao`（助教）、`buzhang / buzhang`（部长）。真实密码、令牌和数据库数据不在仓库中；API 重启/改密后旧会话可能失效，请重新登录。

## 配置

| 变量 | 生效时机 | 说明 |
| --- | --- | --- |
| `SERVICE_API_URL` | 运行期 | Next 同源代理的上游 API 地址，例如 `http://127.0.0.1:8010`。 |
| `NEXT_BASE_PATH` | 构建期 | 子路径部署前缀，例如 `/servicesys`；本地可为空。注入为 `NEXT_PUBLIC_BASE_PATH`。 |
| `NEXT_TELEMETRY_DISABLED` | 构建/运行 | 可选，本地可设为 `1`。 |

示例见 [.env.example](.env.example)。浏览器只访问同源 `/api/*`，由 `src/app/api/**/route.ts` 转发到 `SERVICE_API_URL`；无需浏览器直连 API/CORS。Cookie 的 `Path` 必须覆盖子路径，例如 API 用 `/servicesys/api`。

## 验证与契约

```bash
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
npm run build
npm run api:check -- ../szumiee-service-api/docs/learning.openapi.json
```

- 交接基线：TypeScript、Next 生产构建通过；API 单测 **309 项通过**（API 仓）。最新构建/验证针对本地副本，不是线上巡检。
- 契约快照为 `api/learning.openapi.json`；它应与 API 仓 `docs/learning.openapi.json` 一致。
- 更新契约：在 API 仓执行 `python -B -m scripts.export_openapi` → 复制到本仓 `api/learning.openapi.json` → `npm run api:generate` → `npm run api:check -- <API仓/docs/learning.openapi.json>`。**不要手改** `src/api/generated/`。
- 目前提交的自动化测试主要是后端单元/契约测试 + 前端类型/构建/SDK 一致性检查；交互与截图核对在本地浏览器进行，仓库不附带可保证复跑当前真实数据的 E2E 环境。后续协作者应补 Playwright 等端到端回归前先准备隔离数据。

## 代码地图

| 路径 | 作用 |
| --- | --- |
| `src/app/today/Today.tsx`、`today.module.css` | 统一页面壳、菜单、路由状态、底部对话入口；主题/宽屏由 `usePreferences` + `appearance.module.css` 提供 `--content`、色板。 |
| `src/app/history/ChatSheet.tsx`、`history.module.css` | 历史会话/本地预览的展开层与底部栏样式（同宽规则）。 |
| `src/app/learning/`、`src/app/level/`、`src/app/plan/`、`src/app/todos/`、`src/app/messages/`、`src/app/profile/`、`src/app/achievements/`、`src/app/settings/` | 学员与通用功能。 |
| `src/app/ta/students/StudentsPanel.tsx`、`students.module.css` | 负责学员六列、工作台三列/筛选、抽屉与提醒；助教工作台与名册读取严格校验。 |
| `src/app/ta/review/ReviewPanel.tsx`、`ScorePreview.tsx` | 助教大作业审核、汇报队列、材料/评分与现场汇报评价。 |
| `src/app/mgmt/publish/PublishForm.tsx`、`CandidatePanel.tsx`、`PublishedList.tsx`、`BatchPicker.tsx`、`AssistantPicker.tsx`、`ReportPeriodPicker.tsx`、`publish.module.css` | 部长汇报发布、改期、批次目录、评价助教选择、预览与已发布安排。 |
| `src/app/mgmt/cert/MinisterPanel.tsx`、`minister.module.css` | 部长等级认定队列与批量/单条确认。 |
| `src/app/mgmt/students/` | 部长学生概览、课程矩阵、汇报进展、只读学习详情。 |
| `src/app/report-period.ts`、`report-period.css` | 全站共用日期+时段显示与选择控件。 |
| `src/api/generated/` | 由 OpenAPI 生成的类型/SDK；禁止手工改。 `src/app/api/` 为同源认证/接口代理。 |
| `scripts/check-api.mjs` | 在临时目录重新生成 SDK 并比对当前生成产物。 |
| `scripts/check_home.*` | 历史隔离场景验证脚本，使用自建临时库/样本；不是当前真实副本的日常回归，可能需适配。 |
| `api/learning.openapi.json` | API 契约快照。 |

## 协作约定

1. 从 `main`（最新协作基线）拉短期分支；提交前运行类型检查/构建；改接口先同步 OpenAPI 并重新生成 SDK，不手改生成文件。
2. 业务口径变化（尤其课程完成、等级资格、汇报时间、审批权限）先确认再改代码，并同步 API 与页面。
3. 不提交 `.env*` 真实密钥、数据库转储、个人材料、构建产物或浏览器临时证据；模板只留占位符。
4. 不把“本地构建通过/本地真实副本联调”写成“已上线/已验收”；最终发证、写共享库、发布上线需单独授权和责任人确认。不要强推公共 `main`。
5. 允许的提交前缀：`feat|fix|docs(scope): ...`，一次提交一个主题；历史演练记录只追加更正，不覆盖原始证据。
