# 个人资料归属单位等展示字段：后端协作请求

日期：2026-12-24（上海时间）

前端仓库：`szumiee-service-web`；目标接口：`GET /api/v1/me/profile`（`MyProfile`）。

前端首页课程进度卡的「我的等级 / 我的档案」入口已删除；个人资料已改为两列字段卡，并按归属单位渲染“参训状态 / 协会状态、当前课程、工程师等级、培训经历”等信息。**以下展示字段目前不在 `/api/v1/me/profile` 的响应或 OpenAPI 中，需后端同事补充；前端没有修改 API 或数据库。**

## 需要的响应字段

保留现有字段及访问控制不变，只为本接口的本人资料响应增加下列只读字段：

```json
{
  "affiliation": "training_camp",
  "associationStatus": null,
  "campPeriods": [2026],
  "seatInfo": {
    "campYear": "2026 年卓工训练营",
    "classroom": "示例教室",
    "seatNumber": "A4"
  }
}
```

| 字段 | 类型/取值 | 前端用途与约定 |
| --- | --- | --- |
| `affiliation` | `"training_camp" \| "association" \| null` | **归属单位**。`training_camp` 显示蓝色色块「卓工训练营」，`association` 显示浅紫色块「深大协会」。未提供或返回 `null` 时显示灰色虚线块「归属单位待核对」，不按用户名、部门或培训状态推测。 |
| `associationStatus` | `in_association` / `withdrawn` / `graduated` / `non_association`，或其最终中文字符串；其他情况 `null` | 仅深大协会成员展示的「协会状态」。前端将四个代码显示为「在会 / 已退会 / 已毕业 / 非协会成员」，可接受中文字符串。缺失时显示「待核对」。 |
| `campPeriods` | `integer[]` | 「培训经历」来源，按年份显示 `2026 年卓工训练营`（示例）。**`[]` 表示已确认无培训经历，显示「暂无记录」；缺失、`null` 或非法数组显示「待核对」。** 不要求后端拼中文。 |
| `seatInfo` | `{ campYear: string\|null, classroom: string\|null, seatNumber: string\|null } \| null`，可选 | 仅用于卓工训练营的「座位信息」三列（所属训练营年度 / 教室 / 座位号）。返回有效内容才展示该块；未分配可返回 `null`。若本期不要求个人页显示座位，可暂不实现。 |

### 本地结构线索（仅供后端核对，不是自动推导规则）

- `training_camp` 与 `association` 的**权威来源、优先级和互斥/兼任口径需后端/数据负责人确认**；前端只消费最终 `affiliation`。
- 本地 `zg.account.camp_periods` 是 `integer[]`，例如 `xueyuan`、`zhujiao`、`buzhang` 当前为 `[2026]`；可作为 `campPeriods` 或训练营归属的依据之一。
- 本地 `zg.admin_association_membership` 列为 `account_id, status, updated_by, updated_at`，`status` 允许 `in_association / withdrawn / graduated / non_association`；本地副本此表为空。若它是协会归属/状态的权威来源，请据此返回 `affiliation` 与 `associationStatus`，不要以空表推断所有人都不在会。
- `seatInfo` 可能涉及 `zg.account.classroom`、`zg.classroom.name`、`zg.seat_assignment` 等；本地副本这些分配为空。请按实际业务来源取值，缺失字段返回 `null`，不要写死示例值。

## 现有字段的数据补齐

- **`department`**：接口已有，但本地 `xueyuan` 当前返回 `null`（页面显示「待补充」）。若业务上要显示参考图的「2026 年训练营 / 系统部」，需要后端从对应权威来源填入这个已有字段；字段名不用改。
- **`trainingStatus`**：接口已有，前端原样显示返回的数据库值。当前本地返回「训练中」，不会自行改写为「在训中 / 正在培训」；如要统一显示词，应由后端给最终展示文案。
- **`current course`（当前课程）**：不需要后端在档案里重复返回。前端读取已有的 `GET /api/v1/me/learning-progress`，按未锁定 levels 的课程名展示；当前真实 `xueyuan` 显示「C 语言」，无课程显示「暂无记录」。
- `name / school / major / grade / identity / engineerLevels` 继续使用现有接口字段，不增改。

## 实现与验收注意

1. 仅本人登录会话可读，沿用 `/api/v1/me/profile` 现有鉴权、只读快照与 401/422/503 语义；不接受查询参数，不返回其他账号资料、密码哈希、登录凭据或内部审计字段。
2. 模块 `/api/v1/me/profile` 的 Pydantic/OpenAPI 模型需补齐字段，导出 `docs/learning.openapi.json`；Web 再同步 `api/learning.openapi.json`、重新生成 SDK。目前 Web 通过过渡类型读取这些可选字段，未伪造契约快照。
3. 后端未返回前，真实页面仍显示「归属单位待核对」、培训经历「待核对」；这是数据缺失状态，不是最终验收。两种单位的外观已用浏览器临时模拟响应验证，没有写数据库。
4. 管理员端的「分配座位 / 编辑资料 / 查看学习详情 / 查看座位」是后台操作按钮，本次个人只读页不照搬，也不新增可点击但不工作的控件。

## 给后端的最小验收样例

```jsonc
// 卓工训练营：参训状态来自 trainingStatus，显示培训经历，按需显示座位
{"affiliation":"training_camp","department":"2026 年训练营","trainingStatus":"在训中","campPeriods":[2026],"seatInfo":{"campYear":"2026 年卓工训练营","classroom":"A4 教室","seatNumber":"A4"}}

// 深大协会：协会状态映射为「在会」，培训经历已确认无记录
{"affiliation":"association","department":"系统部","trainingStatus":"正在培训","associationStatus":"in_association","campPeriods":[]}
```

来源异常或无法判定归属时返回 `affiliation: null`，不要默认归到任一方。
