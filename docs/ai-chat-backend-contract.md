# AI 对话：前端实现与后端接口契约

> 状态（2026-12-25）：**前端已完成，API/数据库尚未修改。** 当前 API 仓库没有模型配置存储端点，也没有本文的对话端点；本地真实点击底部对话框会读取配置失败并显示“AI 对话服务尚未接入后端”，输入与发送禁用，不会返回假回复。下面是要让真实模型对话跑通，后端需要实现/确认的契约。

## 1. 前端行为与数据边界

1. 点击任意已登录页面底部“跟 Agent 说点什么…”或侧栏“新建对话”，打开 `ChatSheet`（`src/app/history/ChatSheet.tsx`）。原“选择 Agent / 预留位置”占位已替换为直接可用的 AI 对话层。
2. 打开时先调用设置页已有的 `GET /api/v1/me/model-api-config` 读取安全摘要。摘要只用于显示是否可用与“当前模型：服务商 · 模型名称”；不读取 localStorage，不需要在对话里再次填写 Key。
3. 配置可用时，输入框启用。按 Enter 或“发送”后，前端调用本文的 `POST /api/v1/me/chat/completions`。关闭层/刷新后本次新对话内容丢弃；不写入浏览器存储，不写旧历史记录。
4. 从历史列表打开已有会话仍走已有只读 `GET /api/v1/me/chat-sessions/{id}` 与到期规则；可见历史会作为后续新请求的上下文发送，但不会回写旧历史。
5. **浏览器不发送也不接收** `provider`、`model`、`baseUrl`、`apiKey`。模型、网址、Key 必须全部由后端用当前登录账号在设置页保存的配置决定。这样既不把密钥暴露到前端，也保证改了设置后下一条消息使用最新保存值。
6. 当前协议是非流式 JSON：等待期间显示用户消息与“正在等待模型回答…”，可点“停止生成”中止请求（也会中止 fetch）；返回后一次显示完整回复。失败时输入内容放回输入框并显示安全错误，可修改/重试；超时 120 秒兜底。未实现 SSE、不显示伪打字机结果。
7. 前端每次最多发送最近 40 条消息、每条最多 16000 字符、总计最多 32000 字符；新输入最多 4000 字符。超出时只截取最近连续上下文并提示；最后一条必为本次用户消息，首条不保留孤立的 assistant。

## 2. 前置条件：设置页模型配置必须先真正落库

聊天不另存 Key。后端须先按 [model-api-settings-backend-contract.md](model-api-settings-backend-contract.md) 与 [设置页契约](settings-api-backend-contract.md) 实现：

- `GET /api/v1/me/model-api-config`：返回当前账号安全摘要；`available/configured/provider/model/baseUrl/apiKeyConfigured/...` 语义按既有契约。未配置为 `200 configured:false`，不能是 404。
- `PUT /api/v1/me/model-api-config`：校验并把 `provider/model/baseUrl` 与服务端加密后的 Key 持久化到当前账号；失败不覆盖旧配置。
- `POST /api/v1/me/model-api-config/test`、`DELETE`：分别用于设置页测试和删除本人配置；删除后下一条聊天请求必须按未配置拒绝。

当前本地 API 尚未实现上述路由。模型配置的 `baseUrl` 只对 `openai_compatible` 使用；OpenAI、DeepSeek 的供应商地址必须由后端白名单/固定配置，不信任浏览器传来的 URL。

## 3. 新增对话接口

### 3.1 请求

```http
POST /api/v1/me/chat/completions
Content-Type: application/json
Cookie: service_session=<当前登录会话>
```

```json
{
  "messages": [
    { "role": "user", "content": "请用三句话解释什么是嵌入式系统。" },
    { "role": "assistant", "content": "嵌入式系统是……" },
    { "role": "user", "content": "再举一个生活例子。" }
  ]
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `messages` | array，1–40 条 | 可见对话上下文，按时间顺序。只允许 `user`、`assistant` 两种 role；不接收 system/tool 消息。 |
| `messages[].role` | `user | assistant` | 最后一条必须为 `user`；每条 `content.trim()` 非空。 |
| `messages[].content` | string | 纯文本。新用户输入前端限 4000 字符；单条上限 16000 字符，整组总字符数上限 32000。 |

后端应拒绝或忽略请求中额外的 `provider/model/baseUrl/apiKey/url/accountId` 等字段，绝不能使用客户端传入这些值；账号只从登录 Cookie 识别。请求体需为合法 JSON（Next 代理已要求 `application/json`）。

### 3.2 成功响应

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

```json
{
  "accountId": "current-account-id",
  "message": {
    "role": "assistant",
    "content": "生活里的电饭煲、空调和汽车 ECU 都是嵌入式系统的例子。"
  }
}
```

- `accountId` 必须等于当前会话账号，前端会核对；不一致按失败处理。
- `message.role` 必须为 `assistant`，`content` 为非空纯文本。前端按文本渲染，不执行 HTML。
- 额外元数据可按统一约定添加，但不要回传上游的原始报错、请求头、Usage 内部对象或任何密钥片段。
- 这是非流式接口。SSE/分片字段不在当前前端处理范围；以后要增量显示需另补前端适配。

## 4. 后端处理步骤（按顺序）

1. **鉴权和请求校验**：复用现有 `me` 会话依赖；只处理本人。用严格 Pydantic/JSON schema 校验 `messages`（数量、role、非空、长度、最后 user、未知字段）；非法返回 422，别返回空回复或默认问候。
2. **读取当前账号已保存配置**：通过和设置页相同的存储读取 `provider`、`model`、`baseUrl`（仅自定义）、密文/Key 引用和更新状态。确认 `available:true`、`configured:true`、Key 可解密、模型非空；无配置返回 `409`，配置存储/解密不可用返回 `503`，不能借用示例 Key 或其他账号配置。
3. **在服务端选择供应商请求**：按保存的 `provider` 选择后端适配器；OpenAI/DeepSeek 使用官方固定地址，`openai_compatible` 只使用已保存并通过 HTTPS/SSRF 校验的 `baseUrl`；`model` 使用保存的模型名。构造 OpenAI-compatible 的 chat completions 请求：`model=已保存模型`、`messages=客户端消息按契约映射`、`stream=false`。不要在日志/报错中输出 Key；上游的 `Authorization` 只由后端临时解密后使用。
4. **调用外部模型**：连接/总超时建议 ≤90 秒（前端 120 秒兜底）；响应体大小设上限，按账号限流。对可能计费的生成调用，不要因网络抖动自动重试；向客户端返回规范化结果。允许后端追加自己的安全 system prompt，但不把它回传或接受客户端注入。
5. **规范化回包/错误**：成功只取首个有效 assistant 文本，返回 3.2 的 JSON。上游 401/403（Key 无效）、404 模型不存在、429、超时、断网、非 JSON/无有效内容分别映射为安全错误；不返回上游原始响应体、URL查询凭证、堆栈。`detail` 应是不含密钥的简短中文，`code` 可选。
6. **日志、隐私和审计**：不记录完整 Key、Authorization、带凭据的 URL；提示词/回答可能含个人信息，日志应最小化/脱敏，按账号隔离。若需要保存新对话记录，应另定持久化与删除接口；当前契约不要求聊天落库。

### 建议的供应商映射

| 保存的 provider | 上游地址选择 | 模型/Key |
| --- | --- | --- |
| `openai` | 后端固定的 OpenAI 官方 Base URL + chat completions 路径 | `model`、解密后的本人 Key |
| `deepseek` | 后端固定的 DeepSeek 官方 Base URL + chat completions 路径 | `model`、解密后的本人 Key |
| `openai_compatible` | 已保存的 `baseUrl`（按后端适配器规范化 `/chat/completions`） | `model`、解密后的本人 Key |

设置页的“测试连接”和聊天的供应商选择/地址拼接应由同一套服务端配置逻辑负责，避免测试成功但聊天打错地址。具体官方地址由后端依供应商文档固定，不在前端硬编码。

## 5. 错误语义与前端反馈

错误可为统一 JSON `{"code":"...","detail":"安全中文提示"}`。404/409/504 及 401 前端使用固定中文状态文案，其余状态优先显示后端的安全短 `detail`，没有则按状态码回退。

| HTTP/结果 | 建议 `code` | 后端含义 | 前端行为 |
| --- | --- | --- | --- |
| 401 | `unauthorized` | 未登录/会话失效 | 回登录页 |
| 404 | `chat_not_implemented` | 当前后端未实现此端点 | 提示尚未接入，不伪造回复 |
| 409 | `model_not_configured` | 本人无可用保存配置 | 恢复输入，重新读取配置摘要并显示“前往设置” |
| 422 | `invalid_messages` | 消息为空/超限/role 非法/最后不是 user 等 | 在对话层显示安全提示，保留原文 |
| 429 | `rate_limited` | 本平台账号/IP 调用过频 | 提示稍后重试，保留原文 |
| 502 | `model_auth_failed` 等 | 上游 Key/模型错误或供应商不可用 | 显示安全错误（如“模型服务鉴权失败，请检查设置页保存的 Key/模型配置”），保留原文 |
| 503 | `model_config_unavailable` | 配置存储/解密不可用或服务未接入 | 显示暂不可用，可重试；不当作未配置写回 |
| 504 | `model_upstream_timeout` | 上游超过超时 | 提示超时，保留原文 |

前端现阶段按状态码映射（401 登录、404 未接入、409 未配置、422/413 输入有误、429 频繁、502/503 服务不可用、504 超时；network/abort 另处理）。`detail` 必须短、可显示给用户、绝不含秘密。当前 Next 代理在连接不到后端时返回 503 “AI 对话服务暂不可用”。

## 6. 验收清单

1. 未登录 POST 返回 401；账号 A/B 分别读各自配置，A 的对话只能使用 A 的 Key/URL/model，不能读/用 B 配置。
2. 无配置 → 409；删除配置后下一次聊天立即 409；重新保存新 model/URL/Key 后下一条消息使用新保存值。请求中夹带 `model/provider/baseUrl/apiKey` 不得覆盖保存配置。
3. 用可控 mock upstream/本地 fake provider 验证：服务端取到了正确 URL/model/Key 和解密后 Authorization（测试日志不得记录 Key 明文）；返回首个 assistant 文本正确规范化。测试不可访问真实计费模型。
4. 多轮：第二轮请求含第一轮 user+assistant 与新 user；不发送 system/tool/空内容/超限列表；超长上下文按 422 或后端定义的更宽限制安全处理。当前前端会先裁到契约范围。
5. 上游超时、错误 Key、模型不存在、429、无效 JSON、空 content 都返回可展示且不泄密的安全错误；失败后前端输入不丢，可重试；停止/关闭时请求会中止。
6. 配置 GET 404/503 时对话层仍显示标题/输入区和重试，不崩溃不伪造回答；真实本地当前两者均未实现，只能验证禁用/未接入状态。
7. 在本机页面点击底部对话框、发送、等待、收到回复、再发第二轮均通过真实后端验证后，才能称为已接通；仅 Playwright route mock 只证明前端。

## 7. 前端文件

- `src/app/history/ChatSheet.tsx`：打开/关闭、模型摘要状态、聊天消息、上下文、停止、错误提示。
- `src/app/history/chat-api.ts`：`POST /api/v1/me/chat/completions` 类型、响应校验、错误分类、上下文边界。
- `src/app/history/history.module.css`：对话层、模型状态、消息、等待/错误状态样式。
- `src/app/api/v1/[...path]/route.ts`：Next 同源代理新增放行 `POST /me/chat/completions`（JSON）及断连 503。
- 设置页已有 `src/app/settings/settings-api.ts` 的 `readModelApiConfig` 被复用于摘要读取；未改生成 SDK/OpenAPI（后端尚未提供新端点）。
