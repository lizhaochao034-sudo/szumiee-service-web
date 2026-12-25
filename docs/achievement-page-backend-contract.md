# 我的成就页：展示、现有接口与后端扩展说明

> 状态（2026-12-24）：**荣誉墙视觉、无数据状态识别与类型化接口适配只改 Web，API/数据库未改。** 页面使用已有 `GET /api/v1/me/achievements` 读取奖章与项目，并会以渐进增强方式请求下文的 `GET /api/v1/me/achievement-catalog`。后端尚未实现图鉴端点和日期/项目扩展字段；本地真实 API 对图鉴返回 404，前端忽略此失败且不显示图鉴区，不影响现有成就页。

## 1. 页面展示设计

采用「荣誉概览 + 徽章收藏墙 + 参与项目卡」：

1. 顶部“成就徽章”区域显示大号徽章视觉与真实已获得总数；有徽章时可有一句短文案，0 枚时不显示引导文案或学习进度入口。不显示未获得总数、稀有度或自行推导的完成进度。
2. “已获得徽章”卡根据真实颁发明细显示统一星章装饰、名称、原因、枚数；原因缺失显示“原因待补充”。统一星章只是装饰，并不暗示真实徽章图片/等级/稀有度。标题下不显示“徽章收藏”等副标签，没有徽章时只保留图标与“暂无已获得徽章”，不附加辅助小字。
3. “参与项目”卡独立于徽章，显示本人参与项目名称与状态；角色、简介、时间只有后端给出可靠字段时才显示。标题下不显示副标签；`projects:null` 或 `[]` 的空态只保留图标与标题，不附加辅助小字。图鉴标题也不使用“全部可获得”等副标签。

### 已有成就接口的四种状态

| 后端/前端状态 | 展示 |
|---|---|
| 未取得身份、请求中 | 页面三块壳常驻，动态值显示 `—` 和加载提示，不显示 0 或“暂无” |
| 已登录但成就接口返回 404 | 三块壳仍在，说明“成就接口尚未接入后端”并可重试，值仍为 `—` |
| 成就接口返回 503/网络失败 | 三块壳仍在，提示“成就服务暂不可用。重新读取”，值仍为 `—` |
| `200 badges:[] total:0` | 成功读取且确实空：顶部显示“成就徽章”与“0 枚已获得”，下方徽章墙只展示图标与“暂无已获得徽章”，不显示引导文案或跳转入口 |
| `200 badges` 非空 | 展示真实颁发明细和真实 `total` |

项目状态单独判断：`projects:null` 显示“项目数据待接入”；`projects:[]` 才显示“暂无参与项目”；非空显示真实项目卡。不以徽章空列表推断没有项目。

`src/app/achievements/achievement-api.ts` 保留现有 SDK 调用并扩展可选日期/项目字段类型；同时提供图鉴读取适配，`AchievementPanel` 在打开页面时尽力读取可选图鉴。仅当图鉴返回 `200`、账号匹配且 `available:true` 并包含合法目录时，才在底部显示「徽章图鉴」区；404/503/断网被静默忽略并隐藏该区，不阻断、也不替代实际颁发的「已获得徽章」。当前真实 API 还没有图鉴端点，所以页面展示以 `GET /api/v1/me/achievements` 为准。

## 2. 现有接口与字段（已实现）

浏览器请求同源 `/servicesys/api/v1/me/achievements`，Next.js 转发到后端 `/api/v1/me/achievements`，沿用登录 Cookie。不带 query/body，不传 `accountId`；后端由会话识别本人。

```http
GET /api/v1/me/achievements
Cookie: service_session=<当前会话>
```

```json
{
  "accountId": "current-account-id",
  "badges": [
    { "id": "award-001", "name": "学习进步奖", "reason": "持续完成阶段学习任务", "count": 1 }
  ],
  "projects": null,
  "total": 1
}
```

| 字段 | 类型 | 语义 |
|---|---|---|
| `accountId` | string | 仅供前端核对响应归属 |
| `badges` | `BadgeDetail[]` | 本人已颁发记录；成功但没有时为 `[]` |
| `badges[].id` | string | 稳定颁发记录 ID |
| `badges[].name` | string | 徽章名称 |
| `badges[].reason` | string/null | 获奖原因，缺失显示“原因待补充” |
| `badges[].count` | 正整数 | 此记录代表的枚数；现有后端每条有效颁发记录为 1 枚 |
| `total` | integer | 已获得枚数，必须等于明细 count 总和 |
| `projects` | `MemberProject[]` 或 `null` | null=项目源未接入/不能提供；[] = 已确认无项目 |
| `projects[].id/name/status` | string/string/enum | 项目标识、名称、`active|completed|unknown` |

API 当前还提供 `GET /api/v1/me/badges` 轻量接口，但页面不调用它。现有 `/me/achievements` 已实现奖章读取，当前真实项目来源尚未接入所以 `projects:null`；本轮**没有新增现有数据相同的第二个奖章读取接口**。

## 3. 可选扩展字段（加到现有 `/me/achievements` 响应，不增加 endpoint）

### 3.1 徽章获得时间

```json
{"id":"award-001","name":"学习进步奖","reason":"持续完成阶段学习任务","count":1,"awardedAt":"2026-12-20T10:30:00+08:00"}
```

- 建议 `awardedAt: string | null`，ISO 8601 且带时区；只返回权威颁发/生效日期。没有可信日期返回 null，前端不猜。
- Web 有日期才显示“获得于 …”，没有字段时旧接口响应仍兼容。

### 3.2 项目卡增强信息

```json
{
  "id":"project-001", "name":"项目名称", "status":"active",
  "role":"固件开发", "summary":"项目简介",
  "startedAt":"2026-05-01T00:00:00+08:00", "completedAt":null
}
```

- 可选 `role/summary/startedAt/completedAt` 均可为 null；只有有可靠真实值时显示。
- `status` 保持 `active|completed|unknown`；未知状态显示“待核对”，不要按时间戳自行推断项目完成。
- 后端需确认项目权威来源、本人参与关联口径和维护者。`projects:null` 仍是未接入/无法提供，`[]` 才是确认无项目。
- 这些字段需 API Pydantic/OpenAPI 增加、导出，Web `pnpm api:generate` 后接生成类型；当前 Web 的 `achievement-api.ts` 是兼容适配，给可选字段做了临时扩展类型。缺字段不影响现有 name/reason/count/status 渲染。

## 4. 可选“徽章图鉴”接口（前端已预留调用，后端待实现）

现有 API 只返回已颁发奖章，没有“未获得徽章全集/达成进度/下一步条件”的数据，**前端不会自己编造图鉴**。为方便后端后续提供，前端已预留并会尽力调用以下可选只读接口；仅在后端实现并确认业务规则后，图鉴区才会出现：

```http
GET /api/v1/me/achievement-catalog
Cookie: service_session=<当前会话>
```

建议 `200` 回包结构：

```json
{
  "accountId":"current-account-id",
  "available":true,
  "items":[
    {
      "id":"catalog-001",
      "name":"学习进步奖",
      "description":"完成规定的阶段学习要求。",
      "status":"earned",
      "awardedCount":1,
      "iconKey":"learning-progress",
      "rarity":null,
      "progress":null
    },
    {
      "id":"catalog-002",
      "name":"项目实践奖",
      "description":"参与并完成项目实践。",
      "status":"in_progress",
      "awardedCount":0,
      "iconKey":"project-practice",
      "rarity":null,
      "progress":{"current":1,"required":2,"label":"完成 1/2 项项目实践"}
    }
  ],
  "total":2,
  "earned":1
}
```

建议字段：

| 字段 | 类型 | 后端负责的含义 |
|---|---|---|
| `accountId` | string | 当前会话账号，仅用于前端回包核对 |
| `available` | boolean | 图鉴功能是否已上线且目录已配置；false 与目录空数组要区分 |
| `items` | `AchievementCatalogItem[]` | 该账号适用且已发布的图鉴目录；完整目录由产品/后端确认，不由 Web 硬编码 |
| `items[].id/name/description` | string | 稳定图鉴 ID、公开名称与解释 |
| `items[].status` | `earned|in_progress|not_started|unknown` | 后端按真实颁发/进度规则计算；unknown 时 UI 显示“待核对” |
| `items[].awardedCount` | integer ≥0 | 已颁发枚数；应与现有 `badges` 聚合口径可核对 |
| `items[].iconKey` | string/null | 经产品审核的前端图标键（白名单映射），不应回传可执行 SVG/任意外链 |
| `items[].rarity` | 已确认枚举/null | 只有产品定义稀有度且数据真实时提供；未定义必须 null，前端不自行赋稀有度 |
| `items[].progress` | object/null | 仅当规则可公开量化时提供：current、required 与用户可读 label；不适用/无可靠来源为 null |
| `total` / `earned` | integer | 该账号适用图鉴总数与已获得种类数；必须分别与 `items.length` / earned 状态数一致 |

### 图鉴实施前必须由后端/产品确定

1. 图鉴目录全集、适用范围与下线规则；不要把尚不存在于系统的目标画出来。
2. 每枚徽章的获得条件、重发/多次颁发规则、来源证据和“已获得/进行中/未开始”判定。仅 `badge_award` 可证明已颁发；不能因学习进度或 project 状态推断颁奖，除非业务确有规则且后端明确计算。
3. 进度可否对本人公开；不可量化或数据不完整时返回 `progress:null`/`unknown`，不要输出 0/总数造成假缺口。
4. 角色、账号隔离、权限、图标白名单、缓存与变更一致性；若 `available:false` 表示该能力未配置，前端维持“图鉴功能待接入”，不能误显示“无可获得成就”。

**后端实现该接口前应先确认上述业务规则；此契约是给后端的字段约定，当前本地后端返回 404 时前端静默忽略。**

## 5. 错误和交付边界

- `401` 按全站会话失效回登录；`422` 请求不合规，不是空状态；`503` 显示成就暂不可用并重试，不能改造成 `badges:[]/total:0`。
- Web 已调用 `GET /api/v1/me/achievements`（无分页参数）；它继续是已获得徽章与项目区的唯一数据源。若后端扩展 awardedAt/project 字段，更新现有 schema/OpenAPI 和 SDK，不用另建重复 endpoint。
- `GET /api/v1/me/achievement-catalog` 是**后端尚未实现的可选扩展接口**，前端已预留调用；是否实现由产品先确认图鉴业务。若做，需 API 隔离账号并真实计算目录/状态/进度，然后导出 OpenAPI 与 Web 联调；本地 404 不会显示或伪造图鉴。
- 验收需覆盖真实有徽章、成功空数组、项目 `null`、项目 `[]`、多项目、字段扩展缺失、401、503、账号 A/B 隔离；任何示例/mock 截图须标明接口模拟，不冒充真实发奖/项目。
