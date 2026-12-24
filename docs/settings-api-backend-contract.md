# 设置页后端接口契约

> 状态：**前端已调整并开始按本契约发请求；后端尚未实现。** 只改了 Web 前端和前端接口适配，未修改 API 仓库或数据库。下面 `/api/v1/...` 是后端需要实现的地址；浏览器实际请求同源 `${NEXT_PUBLIC_BASE_PATH}/api/v1/...`（本地为 `/servicesys/api/v1/...`），由 Next 路由转发并携带登录 Cookie。

## 1. 页面分区与数据来源

| 设置页区域 | 数据来源 | 前端行为 |
| --- | --- | --- |
| 外观（主题、内容宽度） | 浏览器本机偏好 | **不在本次后端化框选范围**，继续本机保存 |
| 通知 | 新增通知偏好接口 | 进入设置页读取并显示；每次切换保存到账号。四个标签始终显示，无数据时按钮为灰色禁用态“待连接”；原浏览器里的旧通知缓存不再读取 |
| 个人资料 | **已有** `GET /api/v1/me/profile` | 卡片姓名/身份和弹窗继续读取真实后端；打开弹窗另外读取已有学习进度。无新增接口 |
| 关于协会 | 新增协会资料接口 | 进入设置页读取；有内容时显示简介并可用“查看协会资料”打开弹窗 |
| 我的大模型 API | 新增模型 API 配置接口 | 读取摘要、测试、保存、删除均调用后端；Key 仅组件内存、输入后显式提交 |
| 隐私与数据 / 帮助与反馈 / 关于应用 | 静态导航/本机工具 | 保留上轮结果；不新增业务数据。清理本机缓存只清主题/宽度与旧版通知缓存，不触达服务端 |

设置页不向接口传 `accountId` 作为归属参数。后端只从当前登录会话识别账号；返回的 `accountId` 供前端核对是否还是当前账号。未取得身份时前端不发设置读取请求并保持加载占位；401 回登录页。

## 2. 请求总表

| 时机 | 请求 | 用途 | 状态 |
| --- | --- | --- | --- |
| 打开设置页 | `GET /api/v1/me/notification-preferences` | 读通知偏好 | 前端已调用，后端待实现 |
| 点击任一通知开关 | `PUT /api/v1/me/notification-preferences` | 保存四项完整通知偏好 | 前端已调用，后端待实现 |
| 打开设置页 | `GET /api/v1/me/association-profile` | 读“关于协会”资料 | 前端已调用，后端待实现 |
| 打开设置页 | `GET /api/v1/me/model-api-config` | 读 API 配置安全摘要 | 前端已调用，后端待实现 |
| 点击测试连接 | `POST /api/v1/me/model-api-config/test` | 用当前表单（可选新 Key）测试，不改已存配置 | 前端已调用，后端待实现 |
| 点击保存配置 | `PUT /api/v1/me/model-api-config` | 新建、更新或轮换密钥 | 前端已调用，后端待实现 |
| 确认删除配置 | `DELETE /api/v1/me/model-api-config` | 删除本人配置与密钥 | 前端已调用，后端待实现 |
| 打开设置页 | `GET /api/v1/me/profile` | 读个人资料摘要 | **已有**，不变 |
| 打开个人资料弹窗 | `GET /api/v1/me/profile`、`GET /api/v1/me/learning-progress` | 读资料字段与当前课程 | **已有**，不变；归属单位等待补字段见 `profile-affiliation-backend.md` |

模型 API 的完整字段、安全与验收要求见 [model-api-settings-backend-contract.md](model-api-settings-backend-contract.md)。

## 3. 通知偏好

### 3.1 读取

`GET /api/v1/me/notification-preferences`

**200**：当前账号没有保存过记录时，返回默认值（四项均 `true`，`updatedAt:null`）；有记录时返回已保存值。

```json
{
  "accountId": "authenticated-account-id",
  "master": true,
  "forum": true,
  "learning": true,
  "agent": true,
  "updatedAt": null
}
```

字段：`master` 总开关；`forum` 论坛消息；`learning` 学习消息；`agent` Agent消息，均为 boolean。`updatedAt` 为 ISO 8601 或 `null`。

### 3.2 保存

每次明确点击一个开关时发送 `PUT /api/v1/me/notification-preferences`，`Content-Type: application/json`。**请求体只含四项偏好，不含 `accountId`、`updatedAt`**：

```json
{ "master": true, "forum": false, "learning": true, "agent": true }
```

- 后端把四项作为完整、不可为空的 boolean 集合校验并**整组 upsert 到当前会话账号**，返回同 3.1 的完整 `200` 摘要（以数据库最终值为准）。
- 与页面现有逻辑一致：`master:false` 只使分类开关不可操作并保留原分类选择；重新打开总开关后恢复之前各分类的值。前端禁用只是交互，后端也必须保存四个独立值，不能把分类一并清成 false。
- 前端请求期间禁用开关，成功后才采用后端回包更新界面；失败保留旧界面值并显示安全回执，不伪报成功。
- **无数据展示（前端已实现）**：通知区域始终渲染「总推送开关 / 论坛消息 / 学习消息 / Agent消息」四行。在读取中或 GET 失败、因此还没有任何可用摘要时，四个按钮保持原位、中性灰禁用并显示「待连接」，不能显示“已开启/已关闭”或紫色选中态；这不表示四项后端值为 false，也不会发送 PUT。可用数据到达后才显示真实状态（总开关关闭时分类仍为“总推送已关闭”）。读取失败时四行下面仍提供“通知偏好暂不可用。重新读取”入口；重试成功后按后端真实摘要更新。`待连接` 只是前端无数据占位，不需要后端新增字段或请求。
- 建议每账号一条记录，`account_id` 唯一外键并级联/清理策略明确；数据库默认值与接口默认值一致。未保存时不必预先插行。

### 3.3 后端真正要做什么

1. 提供会话鉴权的 GET/PUT 接口，新增偏好存储与迁移，返回稳定字段。后端需导出自有 OpenAPI。
2. 接好实际通知发送路径：如果系统提供站外推送/主动通知，发送前必须检查当前账号的 `master` 和对应分类；不能只存开关却从不使用。站内历史消息、业务待办和审批记录不得因关闭推送被删除或修改。
3. 当前系统尚无这些新接口；如果实际没有站外推送通道，应由后端/产品说明现状，前端界面的“已保存”只表示偏好已保存，不等于已发送外部推送。

常用错误：未登录 `401`；字段缺失/类型错/含未知字段 `422`；存储服务不可用 `503`。这些错误的前端响应分别是回登录、显示检查提示、显示稍后重试，不把读取失败当默认已开启。

## 4. 关于协会

### 4.1 读取

`GET /api/v1/me/association-profile`。对任何已登录账号都是同一份公开给登录用户的协会资料；不接收账号参数。

已配置内容：

```json
{
  "accountId": "authenticated-account-id",
  "configured": true,
  "name": "深圳大学…协会",
  "summary": "卡片上展示的简要介绍",
  "description": "弹窗内展示的详细介绍，纯文本，可包含换行",
  "contact": "联系方式或咨询渠道",
  "updatedAt": "2026-12-24T11:00:00Z"
}
```

未发布内容时**仍返回 200**：

```json
{
  "accountId": "authenticated-account-id",
  "configured": false,
  "name": null,
  "summary": null,
  "description": null,
  "contact": null,
  "updatedAt": null
}
```

- `name`、`summary`、`description`、`contact` 都是字符串或 `null`。`configured:true` 时至少应有 `name`/`summary`/`description` 之一；前端用它们显示卡片和弹窗，三者全空会按未发布处理。
- 卡片显示 `name`、`summary`；点击“查看协会资料”后在设置页内原生弹窗显示 `name`、`summary`、`description` 和可选 `contact`，可用关闭键、Esc 或遮罩关闭。
- 前端只按 React 文本节点渲染，不执行 HTML。保留换行用纯文本换行；后端不得把用户/管理员输入的未净化 HTML 直接作为页面内容。
- `configured:false` 表示“读取成功但管理员还没发布资料”，页面显示“协会资料暂未发布。”；HTTP 错误/断网才是“暂不可用”并可重试。**不存在的路由/404 不能被前端当作未发布。**
- 后端需要提供权威内容的维护来源：当前本地/API 仓库没有协会介绍数据或表。由后端决定用后台配置表、单例内容表还是已有配置源；无论采用哪种，应保存/校验最终纯文本、更新时间和维护者，管理员发布更新后下一次 GET 即可读到。前端不硬编码协会名或介绍。后台维护方式/权限如另做界面由产品另行确认。

### 4.2 错误

未登录 `401`；服务/内容源不可用 `503`；均为安全短提示。若后端决定新增管理端维护接口，其鉴权和字段属于另一项后台接口，不应开放写权限给本设置页。

## 5. 个人资料（已有接口）

- 卡片继续读 `GET /api/v1/me/profile`，显示 `name · identity`。点击“查看个人资料”打开弹窗，再按当前账号读取同一接口及 `GET /api/v1/me/learning-progress` 用于课程名；这是既有前后端联调，不是本轮新增模拟数据。
- 当前设置卡片已经是后端数据；无新增 profile 请求。个人资料弹窗的归属单位、协会状态、培训经历、座位等缺失展示字段仍按 `docs/profile-affiliation-backend.md` 等后端补齐，不由前端猜测。
- 若资料接口失败：卡片/弹窗显示重新读取入口；401 回登录。不要用写死的姓名/身份兜底。

## 6. 模型 API 配置（摘要）

| 指令 | 请求体 | 成功回包 |
| --- | --- | --- |
| `GET /api/v1/me/model-api-config` | 无 | 2.1 型安全摘要（不得含 Key/密文） |
| `PUT /api/v1/me/model-api-config` | `{provider, model, baseUrl, apiKey?}` | 更新后的安全摘要 |
| `POST /api/v1/me/model-api-config/test` | `{provider, model, baseUrl, apiKey?}` | `{ok, status, message?}`，不修改已存配置 |
| `DELETE /api/v1/me/model-api-config` | 无 | `{deleted:true}` |

前端现在从 GET 回填已保存配置；仅当已保存且服务商/自定义地址未变时，留空密钥可复用已存 Key，否则需要重新输入。API Key 初始为空、密码式显隐，不写浏览器存储；保存成功后清空，页面卸载丢弃未保存输入。只有用户点击测试/保存才会通过同源后端发送输入；不会由前端直接访问模型供应商，也不在输入时自动发请求。

后端必须实现每账号隔离、服务端加密保存、脱敏返回、日志过滤、SSRF/DNS rebinding 防护、限流与超时；不能把旧 Key 自动用于新的服务商或 URL。完整字段与验收见 [model-api-settings-backend-contract.md](model-api-settings-backend-contract.md)。

## 7. 通用响应与错误约定

- 成功均返回 JSON（`200`）并带当前 `accountId`；写请求/响应不含未要求的内部审计字段。认证继续复用现有会话 Cookie，不新增浏览器存储 token。
- `401`：会话失效，前端回登录页。`403`：无权，安全提示。`422`：字段/状态校验失败，安全短提示，不含秘密。`429`：操作频繁，提示稍后。`503`：服务暂不可用，可重试。
- 所有新 GET 在未实现时后端返回 404：通知仍固定显示四个标签与灰色禁用按钮“待连接”，其下显示“通知偏好暂不可用。重新读取”；协会/模型卡片显示“暂不可用”+“重新读取”。**不会把失败显示为全开通知/资料已发布/模型未配置**，也不会把“待连接”当成关闭写回。
- Next 代理已在前端补充：允许 `PUT /me/notification-preferences`、`PUT /me/model-api-config`、`POST /me/model-api-config/test`、`DELETE /me/model-api-config`，对设置写请求要求 `application/json`，断连返回 503 安全提示；GET 仍沿用统一代理。
- 当前前端 `src/app/settings/settings-api.ts` 是等待后端 OpenAPI 的手写类型化适配，未改生成 SDK。后端按本约定实现并导出 OpenAPI 后，应重新生成 SDK 替换适配层，再做真实联调验收。

## 8. 建议后端实施顺序与验收

1. 新增通知偏好路由/模型/存储/迁移并导出 OpenAPI；用账号 A/B 验证默认值、整组保存、总关保留分类、隔离、失败不回写。前端无数据只展示禁用“待连接”，不能用该占位判断账号偏好。
2. 新增协会资料只读源与配置数据；验证有内容/未发布/内容更新/不可用四种情况。若需后台编辑，后台写入权限不得复用学生设置写接口。
3. 按模型 API 专文实现配置存储、加密与测试；特别验证密钥不回传、换目标地址需新 Key、失败不覆盖旧配置、SSRF/限流。
4. 用真实 Web 和真实后端完成勾选场景：打开设置页的四类数据均能跟随后端变化；网络失败不伪装成功；401 回登录；浏览器刷新保持后端值而密钥框为空。
5. 改 OpenAPI 后更新生成 SDK 与契约快照。当前本地页面因后端路由缺失显示的不可用状态不是交付完成，本地 Playwright route mock 只是前端行为验证。
