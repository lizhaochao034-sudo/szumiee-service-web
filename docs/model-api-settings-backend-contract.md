# 我的大模型 API 设置：前后端接口契约

> 状态：**前端已按本契约接入请求；后端尚未实现，本地真实页面会显示“暂不可用”，不是已联调。** Web 仅新增类型化 API 适配与界面状态，API 仓库、数据库均未改。以下路径和字段是前端当前使用的约定，后端确认并导出 OpenAPI 后再以生成的 SDK 替换手写适配。

## 1. 目标与边界

账号所有者配置模型服务商、模型名称和 API Key；选择自定义兼容接口时填写基础 URL。保存后可读取安全摘要、测试连接、用新输入更新或轮换密钥、删除整份配置。后端负责实际保存与安全地代为调用，浏览器永远不会从服务端取回已保存的完整密钥。

首版 `provider` 值：

| 请求值 | 页面展示 | 地址策略 |
| --- | --- | --- |
| `openai` | OpenAI | 后端维护官方固定地址；客户端必须传 `baseUrl: null`，不能用任意地址覆盖 |
| `deepseek` | DeepSeek | 后端维护官方固定地址；客户端必须传 `baseUrl: null` |
| `openai_compatible` | 自定义兼容接口（OpenAI-compatible） | 用户填写基础 URL；后端规范化并做 SSRF 与协议白名单校验 |

## 2. 前端实际调用的端点

浏览器请求先到同源 `${NEXT_PUBLIC_BASE_PATH}/api/v1/me/...`（本地为 `/servicesys/api/v1/me/...`），由 Web 的 Next Route Handler 原样转发方法、JSON 与登录 Cookie 到 `SERVICE_API_URL` 的 `/api/v1/me/...`。所有归属都由会话身份决定，**请求体和查询参数都不传 `accountId`**。响应中的 `accountId` 仅用于前端核对回包是否属于当前账号。

### 2.1 读取配置摘要

`GET /api/v1/me/model-api-config`

已配置的 `200`：

```json
{
  "accountId": "authenticated-account-id",
  "available": true,
  "configured": true,
  "provider": "deepseek",
  "model": "deepseek-chat",
  "baseUrl": null,
  "apiKeyConfigured": true,
  "apiKeyMasked": "••••••••9x3a",
  "status": "configured",
  "updatedAt": "2026-12-24T08:00:00Z"
}
```

未配置的 `200`：

```json
{
  "accountId": "authenticated-account-id",
  "available": true,
  "configured": false,
  "provider": null,
  "model": null,
  "baseUrl": null,
  "apiKeyConfigured": false,
  "apiKeyMasked": null,
  "status": "not_configured",
  "updatedAt": null
}
```

- 成功时 `available` 为 `true`，`status` 与 `configured` 一致；`available:false`（即使 HTTP 200）或任何非 2xx 都被前端当作“暂不可用”，不会显示成“未配置”。
- **不得返回完整 API Key、可还原的密钥或密文。** `apiKeyMasked` 只允许脱敏尾段（例如 `••••••••9x3a`）或 `null`，不能返回足够还原原密钥的片段。
- `baseUrl` 只对 `openai_compatible` 返回；官方服务商返回 `null`，其真实地址只存在后端映射中。
- `accountId` 必须等于当前会话账号；缺失、格式不符或不匹配的 200 响应会被前端视为读取失败。

### 2.2 保存或替换

`PUT /api/v1/me/model-api-config`，`Content-Type: application/json`

```json
{
  "provider": "openai_compatible",
  "model": "my-chat-model",
  "baseUrl": "https://llm.example.com/v1",
  "apiKey": "用户本次新输入的密钥"
}
```

- `provider`、`model` 必填；官方服务商的 `baseUrl` 必须是 `null`。自定义服务 `baseUrl` 必填。
- 新建配置时 `apiKey` 必填。更新已保存的同一服务商、同一自定义地址时，可以省略 `apiKey` 保留旧密钥；提供非空值则轮换。空字符串不表示保留或删除，后端应拒绝。
- **更改服务商或自定义接口地址时，`apiKey` 必须重新输入。** 后端必须自行校验，不能把旧密钥自动带到新的目标地址；缺少时返回 422，且不得调用新地址。这样可防止改 URL 后泄露旧密钥。
- 更新是一次原子替换；校验、加密或写入失败时保留原配置。严禁把原密钥回显到日志或错误信息。
- 成功 `200` 返回与 2.1 同结构、`configured:true` 的安全摘要。前端以此回填表单并立即清空密钥输入框、切回密码式显示。

### 2.3 测试连接

`POST /api/v1/me/model-api-config/test`，`Content-Type: application/json`

请求体与保存相同，但**只测试，不修改已保存配置**：

```json
{
  "provider": "deepseek",
  "model": "deepseek-chat",
  "baseUrl": null,
  "apiKey": "用户本次输入的密钥"
}
```

- 与保存相同的密钥规则：没有本次输入的密钥时，仅允许在已保存配置且服务商、自定义地址未变的条件下省略 `apiKey`，由后端使用该账号的已存密钥（可测试修改后的模型名）。新建、改服务商或改自定义地址且无新密钥时返回 422，不发起上游请求。
- 测试成功 `200`：

```json
{ "ok": true, "status": "tested", "message": "连接测试成功" }
```

- 上游拒绝但测试流程已正常完成时也使用 `200`，以 `ok:false` 和脱敏分类告知失败，例如：

```json
{ "ok": false, "status": "invalid_key", "message": "API Key 无效，请重新输入。" }
```

  `status` 建议使用 `invalid_key`、`model_not_found`、`timeout`、`provider_unavailable`、`rate_limited`、`invalid_config` 等稳定枚举；`message` 是可直接展示的安全中文短句，不得包含上游原始响应、请求头、堆栈或任何密钥片段。
- 请求限流可返回 `429` 与安全提示；会话失效为 `401`；服务不可用为 `503`。前端优先展示测试回包中的 `message`（截断到 200 字符），无可用回包时按 HTTP 状态显示通用文案。

### 2.4 删除

`DELETE /api/v1/me/model-api-config`

- 无请求体。只删除当前会话账号的配置和密文，不影响资料、通知等其他数据；无配置时幂等成功。
- 成功 `200` 返回 `{ "deleted": true }`。前端收到后回到“未配置”、清空输入与密钥并显示“配置已删除。”。

## 3. 状态码和前端处理

| 场景 | 后端响应 | 前端行为 |
| --- | --- | --- |
| GET 成功 | `200` 安全摘要 | 已配置回填服务商/模型/自定义地址，密钥框始终为空并只显示脱敏占位 |
| GET 未配置 | `200 configured:false` | 显示“未配置”，允许新建 |
| GET 失败/未实现 | `404`、`503` 或网络失败 | 仍显示完整表单与“待连接”，字段/选择器/按钮灰显禁用、不回填假值；显示“模型 API 配置暂不可用”和“重新读取”，不伪装未配置 |
| 写操作成功 | `200` 安全摘要/删除回执/测试回包 | 按回包更新状态并显示短回执 |
| 会话失效 | `401` | 回登录页 |
| 字段无效/需要新密钥 | `422` 安全提示 | 保持输入，显示通用校验失败提示 |
| 频繁测试 | `429` | 显示稍后重试 |
| 服务不可用 | `503` 或断网 | 保留当前状态并显示失败回执 |

## 4. 后端安全与持久化要求

1. **账号隔离**：读取、保存、测试、删除都在登录会话账号的授权事务内执行；忽略客户端传入的任何归属账号。禁止越权读写或删除他人配置。
2. **密钥加密**：API Key 用服务端管理的部署密钥加密后静态保存（如 KMS/envelope encryption，有轮换策略）。加密密钥不入库、不入 Git、不来自前端。只有密文也要限制数据库访问权限。
3. **最小回传**：GET/PUT 只返回脱敏摘要，绝不返回明文、可解密数据、密文或上游授权头；测试回包同样不得回显密钥。
4. **日志/遥测脱敏**：过滤 `apiKey`、Cookie、Authorization、密文及上游响应；异常与审计记录只保留操作类型、账号、时间、安全分类。
5. **SSRF/DNS**：自定义地址仅允许 HTTPS 公网目标，规范化后拒绝 userinfo、危险端口、loopback/private/link-local/multicast/保留地址、云 metadata、内部域名；校验 DNS 全部 A/AAAA 并防 rebinding，禁用重定向或逐跳复验。网络层也应限制出站，客户端不能提供任意 Header、代理或路径。
6. **控制资源消耗**：限制模型名/URL 长度、超时、响应体大小、测试 token、并发和账号/IP 频率；测试不能成为开放代理或产生无上限费用。
7. **不自动外发业务数据**：只有用户明确点击“测试连接”才访问对应模型服务；测试仅发送探测请求，不发送学习记录/个人资料等业务内容。后续真正使用模型前另行明确授权、发送范围与第三方条款。
8. **写校验**：`provider` 枚举、`model` 非空长度、`baseUrl` 规则、`apiKey` 非空且长度受限；官方服务商忽略或拒绝非空 `baseUrl`；错误信息不回显密钥。

## 5. 数据模型建议

后端自定表名；每账号最多一条配置：

- `account_id`：唯一外键，来自现有账号会话，删除账号时级联策略明确。
- `provider`：受限枚举 `openai | deepseek | openai_compatible`。
- `model`：非空、长度受限。
- `base_url`：仅自定义服务；规范化后经 SSRF 校验。
- `api_key_ciphertext`、`key_version`/nonce/tag：只存密文及加密元数据，绝不出现在任何响应模型。
- `created_at`、`updated_at`；可选 `last_tested_at`、`last_test_status`（仅分类状态）。

## 6. 后端需要交付的内容

1. 新增受现有会话认证保护的读写路由与 Pydantic 请求/响应模型，按上述名称和语义导出 OpenAPI；Web 的 Next 代理已允许 PUT/POST 测试/DELETE。
2. 数据库迁移及存储层：每账号唯一、默认未配置、原子 upsert/删除；密钥加解密由后端服务完成。
3. 服务商适配层：官方地址固定映射、密钥更新/复用规则、测试调用、超时、限流、脱敏错误分类与 SSRF 防护。
4. 自动化测试至少覆盖：账号 A/B 隔离、响应不含密钥/密文、首次保存、仅更新模型复用旧密钥、改服务商/改 URL 无新密钥被拒、轮换失败不覆盖旧配置、删除幂等、429/503/422、SSRF 样本与日志脱敏。
5. **联调验收**：真实账号 GET “未配置”→填写→测试→保存→刷新恢复摘要且密钥框为空→仅改模型测试/保存不重输密钥→改服务商或地址必须重输→删除后回到未配置。本文档以下第 8 节的本地路由 mock 不是该验收。

## 7. 联调验收样例

- 未配置 GET 为 `configured:false`；读取失败与未配置在 UI 上必须可区分。
- 任意 GET/PUT/测试/DELETE 响应、Next 代理响应、日志、异常与浏览器存储均不能找到完整 Key 或密文。
- 以账号 A 创建配置后，账号 B 不可读取、测试、覆盖或删除 A 的配置。
- 仅修改模型名称并留空密钥时可以保存/测试；更改服务商或自定义 URL 而留空密钥时前端禁用按钮，直接构造请求后端也必须 422。
- 测试失败不能显示成功；`invalid_key`、模型不存在、超时、上游不可用、429 均有安全提示；保存失败不丢旧配置。
- 刷新后重新 GET 恢复服务商/模型/自定义地址与“已配置”，Key 框为空且仅显示脱敏信息；本地存储不存在 Key。

## 8. 前端当前状态（2026-12-24）

- **已接入请求**：`ModelApiSettings` 打开且有当前账号时调用 `GET /api/v1/me/model-api-config`；用户明确点击才 `POST .../test` 或 `PUT .../model-api-config`，删除确认后 `DELETE .../model-api-config`。加载中/不可用/未配置/已配置分别显示；失败保留当前状态，401 回登录。加载中或不可用时状态“待连接”，服务商/模型/API Key 字段、显隐和三操作按钮仍常驻，但全部灰态禁用且无请求；仅有效摘要才回填/启用，不把未连接当未配置。
- **表单行为**：加载后回填已保存的服务商（`openai`、`deepseek`、`openai_compatible`）、模型名与自定义地址；密钥输入始终初始为空，密码式显示并提供显隐。保存成功后清空密钥。切换服务商会清空模型、地址和未保存的密钥。
- **密钥复用保护**：只有已配置、`apiKeyConfigured` 且服务商和自定义地址与已保存值相同，才允许留空密钥调用测试/保存；改目的地必须重新输入。此规则同时需后端强制，见 2.2/2.3。
- **存储边界**：API Key 只在组件状态中，不写 localStorage/sessionStorage、不写日志；页面卸载即丢失未保存输入。只向本平台后端请求，不直接访问模型供应商。未点击保存/测试不会因输入而发送。
- **实现位置**：`src/app/settings/settings-api.ts` 是当前手写的类型化契约适配，未改生成的 OpenAPI SDK（后端尚未提供这些端点）。请求经 `src/app/api/v1/[...path]/route.ts` 同源代理，新增路径/方法已放行。后端导出 OpenAPI 后应运行 `pnpm api:generate` 并以生成的调用替换适配层。
- **验证边界**：类型检查、ESLint、生产构建通过；使用 Playwright `page.route` 模拟回包验证了加载、编辑、显隐、测试、保存、密钥复用、删除和失败状态。**本地真实 API 尚无这些端点，页面当前显示“暂不可用”，不能称为已和真实后端联调。**

## 9. 与 AI 对话的衔接（2026-12-25）

- 底部 `ChatSheet` 复用上述 `GET /api/v1/me/model-api-config` 安全摘要判断可聊状态，并通过新的 `POST /api/v1/me/chat/completions` 发送 `messages`。聊天请求不接收/不提交 provider、model、baseUrl、apiKey；服务端必须读取本契约保存的当前账号配置，用同一服务商适配层调用上游模型，并保证设置页修改后下一条聊天消息即刻使用最新保存值。
- Key 仅在服务端解密使用，绝不下发给浏览器/聊天前端，也不进入聊天响应。未配置返回明确状态让前端引导去设置；模型配置存储未实现时 AI 对话也无法工作。
- 对话请求/响应、上下文限制、错误语义、脱敏与后端验收清单见 [ai-chat-backend-contract.md](ai-chat-backend-contract.md)。
