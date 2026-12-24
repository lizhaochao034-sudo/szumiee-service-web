# 我的模型 API 设置：后端协作契约（前端请求）

> 状态：**前端需求草案，后端尚未实现或联调**。本前端本次仅增加设置页交互原型，不保存密钥、不向模型供应商发请求、不声称已配置成功。

## 1. 目标和边界

学员为自己的账号配置模型服务商、模型名称和 API Key；选择自定义兼容接口时填写基础 URL。保存后，前端可读取安全摘要、测试本人配置、替换密钥或删除本人配置。后续模型功能必须由服务端代为调用，浏览器不得拿到保存过的完整密钥。

首版服务商选择：

| 前端值 | 展示名 | 地址策略 |
| --- | --- | --- |
| `openai` | OpenAI | 后端维护官方固定地址；客户端不得提交任意地址覆盖 |
| `deepseek` | DeepSeek | 后端维护官方固定地址；客户端不得提交任意地址覆盖 |
| `openai_compatible` | 自定义兼容接口（OpenAI-compatible） | 用户填写基础 URL；后端作 SSRF 防护和协议白名单校验 |

上述供应商/地址策略为建议清单；正式供应商标识和官方地址由后端配置并与前端确认后再联调。不要把密钥放到 query string、浏览器 localStorage/sessionStorage、遥测、错误回执或日志中。

## 2. 推荐端点

所有端点均基于现有同源 Cookie 会话，账号从会话身份取得，**禁止客户端传 `accountId` 作为配置归属依据**。目前 API 没有这些端点，以下路径为建议契约，不代表已实现：

### 2.1 读取配置摘要

`GET /api/v1/me/model-api-config`

已配置：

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

未配置：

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

- **不得**返回可还原、加密后或完整的 API Key，也不要回传用来执行上游调用的凭据。
- `baseUrl` 只对自定义兼容接口返回；官方服务商返回 `null`，防止前端误以为可任意修改官方地址。
- `accountId` 供前端遵循现有本人读取校验模式；服务端仍必须忽略客户端传来的归属账号参数，并从会话身份取值。
- 初始加载、不可用、已配置等状态由服务端真实摘要决定；不能把接口失败映射为“未配置”。

### 2.2 保存或替换

`PUT /api/v1/me/model-api-config`

```json
{
  "provider": "openai_compatible",
  "model": "my-chat-model",
  "baseUrl": "https://llm.example.com/v1",
  "apiKey": "用户本次新输入的密钥"
}
```

官方服务商示例：`provider` 为 `openai` 或 `deepseek`，`baseUrl` 必须省略或为 `null`；服务端拒绝非官方地址覆盖。自定义服务只接受后端确认的 OpenAI-compatible API 协议。

- 写操作整项更新配置。若未输入新密钥，不应被默认为清空；更推荐新增 `PATCH`/独立密钥轮换语义，或在 `PUT` schema 中用“字段缺失=保留、显式重置端点=删除”清楚区分。
- 推荐将 `apiKey` 设计为可选更新字段：新建配置时必填；更新已有配置时缺失表示保留旧密钥，显式提供非空值表示轮换。不要把空字符串解释为保留或输出到存储；删除整个配置使用 2.4 端点。
- 成功返回只包含第 2.1 节同结构的安全摘要，绝不回传输入的 `apiKey`。
- 密钥不得回显。前端保存成功后立即清空密钥输入框。

### 2.3 测试连接

`POST /api/v1/me/model-api-config/test`

```json
{
  "provider": "deepseek",
  "model": "deepseek-chat",
  "baseUrl": null,
  "apiKey": "用户本次输入的密钥"
}
```

如果服务端已保存密钥且用户未要求更换，允许请求省略 `apiKey` 并由服务端读取该账号密文；若既无保存配置也无本次密钥则返回安全的 `422` 分类。验证过程应短超时、限制响应体大小、不把上游响应原文或凭据返回浏览器。建议响应：

```json
{ "ok": true, "status": "tested", "message": "连接测试成功" }
```

失败返回用户可理解且脱敏的分类结果，例如 `invalid_key`、`model_not_found`、`timeout`、`provider_unavailable`。不要返回上游 header、请求详情、堆栈、响应体或 API Key。

### 2.4 删除

`DELETE /api/v1/me/model-api-config`

成功返回 `{ "deleted": true }` 或删除后未配置的安全摘要。只删除当前会话账号的模型配置及其密钥，不影响其他个人数据。

## 3. 状态码和读取语义

- `200`：GET / 更新 / 测试 / 删除成功（删除无配置按幂等成功处理）。
- `401`：会话失效，按现有规则返回登录页。
- `403`：账号无权访问配置；不能让用户改读别人的配置。
- `422`：字段校验失败，使用安全、可展示的字段错误，不含密钥片段。
- `429`：测试频率受限，提供 `Retry-After` 或明确稍后重试提示。
- `503`：模型配置服务/加密密钥不可用。`GET` 应使前端展示“暂不可用”，不要伪报“未配置”。
- 上游超时/认证失败等模型错误由测试端点转成脱敏分类，不透传原始响应。

## 4. 后端安全和持久化要求

1. 账号隔离：数据库记录以服务端 session 账号为唯一归属，读取、更新、测试、删除全在授权事务中校验当前账号。
2. 密钥加密：API Key 必须在服务端通过独立部署密钥（例如 KMS/云密钥管理服务或有轮换策略的应用层 envelope encryption）加密后静态保存；部署密钥通过环境/密钥管理注入，不入库、不入 Git、不由设置页用户输入。只有密文也需限制访问权限。
3. 返回脱敏：API 不提供读取密钥/密文的业务路径。`apiKeyMasked` 仅在产品确需时可显示尾部少量字符；更安全的通用 UI 是只显示“已配置”。
4. 禁止日志泄漏：过滤请求体 `apiKey`、授权 header、密文和上游响应；异常监控也须脱敏。不得将凭据写审计详情或浏览器日志。
5. 更新/删除：密钥轮换原子写入；失败不覆盖旧密钥；删除应删除密文并审计操作者与时间但不记录密钥。
6. SSRF：自定义地址只允许 `https`（本地开发/明示环境例外需运维批准），拒绝 userinfo、非标准危险端口、loopback/private/link-local/multicast/保留 IP、云 metadata 地址、内部域名；解析 DNS 后校验所有 A/AAAA 结果并防 DNS rebinding，禁重定向或逐跳重复校验；出站网络还应做网络级限制。禁止客户端提供代理、Header 或任意请求路径。
7. 消耗控制：限制模型名/URL 长度、连接/读取超时、响应大小、测试请求 token 上限和并发；测试接口做账号/IP 限流与成本预算，不能被用作开放代理。
8. 接入范围：只有用户主动在平台功能中启用该配置后，服务端功能才使用本人配置；不要自动把学生记录/课程内容发送给供应商。正式接入须明确发送哪些数据、保留/训练策略、地区及第三方条款。

## 5. 数据模型建议

独立服务端表（名称由后端决定），每账号唯一配置：

- `account_id`：外键，唯一，来自现有账号系统。
- `provider`：受限枚举 `openai | deepseek | openai_compatible`。
- `model`：非空、长度受限。
- `base_url`：仅兼容自定义服务可有，先规范化、再通过 SSRF 校验。
- `api_key_ciphertext`、`key_version`/nonce/tag：服务端密文及轮换元数据，**只存密文**。
- `created_at`、`updated_at`；可选 `last_tested_at`、`last_test_status`，仅存分类状态。

迁移需可重复部署、可回滚、外键与删除策略明确。不要把 Key 放进现有 profile/本机偏好表或任何向前端原样输出的 JSON。

## 6. 联调验收

- 未配置 GET 返回 `configured:false`；设置页加载失败与未配置可区分。
- 以账号 A 创建/更新配置后，GET 只能返回安全摘要；账号 B 不可读取、测试、覆盖或删除 A 的配置。
- 捕获所有 Web 响应、代理请求、日志和异常；保存后任意读取均找不到完整 Key 或密文。
- 替换密钥失败不覆盖旧配置；删除成功后摘要未配置、后续测试失败关闭。
- 官方 provider 不可通过任意 base URL 改写；自定义地址的 localhost/private IP、DNS rebinding、metadata、重定向和不安全协议测试均拒绝。
- 上游错误分类、超时、限流、不可用状态均在 UI 显示；失败不报成功、不向模型接口发业务内容。
- 浏览器刷新恢复配置摘要，但密钥框为空；无本地持久化。明示用户主动测试后才访问外部模型服务。

## 7. 前端当前状态

设置页已加 OpenAI、DeepSeek、自定义 OpenAI-compatible 三选项，模型名输入、条件自定义 URL、密码式 API Key 及显隐、测试/保存/删除按钮和提示状态。**当前按钮不会调用后端或第三方，删除按钮禁用，页面离开输入会清空**。待后端按上述字段与安全语义实现后，再由前端接入真实 GET/PUT/测试/DELETE 与 masked status；generated SDK 需从后端 OpenAPI 生成，不能在本前端猜造契约。
