# 服务平台前端编码规范

## 全站规范检查范围

适用范围：`src/` 下自维护 TS/TSX/CSS、`scripts/` 下 JS/MJS 和根目录 Next/ESLint 配置；排除 `src/api/generated/`、依赖、构建产物及锁文件。自维护 JavaScript、TypeScript 和 CSS 使用 Prettier 3.7.4，参数为 `tabWidth=4`、`singleQuote=true`、`printWidth=120`、`trailingComma=es5`、`arrowParens=always`。CSS 同样按该配置格式化，但 TypeScript 长行统计只检查 `.ts/.tsx/.js/.mjs`，不混计 CSS。

## 代码排版与命名

- 团队规范 `js-python-code-style` v1.2.0 适用于自维护代码。只整理本次改动范围，排除自动生成的 SDK、依赖和构建产物。
- JS/TS 用 4 空格缩进，每行不超过 120 个 Unicode 字符，语句以分号结束，普通字符串用单引号。按处理步骤分块，文件末尾保留单个换行。
- 除依赖、生成文件和构建产物外，提交前逐行按 Unicode 字符复查 TypeScript 长度；CSS 不混入 TypeScript 行宽统计，长 CSS 声明需人工拆分。
- 业务函数用动词加对象的小驼峰，布尔状态变量用 `is`、`has`、`can` 等前缀，模块固定常量用大写下划线。组件和 Hook 保留 React 命名。
- 业务记录字段用 `record['userId']` 读取。框架约定、方法调用、CSS Modules、React ref 和构建期环境变量沿用已有写法。
- 自维护源码文件头用简体中文说明职责，保留框架的 `use client` 等指令；文件头说明可放在指令前或后，但不能改变指令在文件首部的要求。实现说明用简体中文 `//`，公开组件、Hook 和业务函数用 JSDoc。

## 业务状态命名范围

- 自有布尔状态按语义命名为 `isX`、`hasX`、`canX`；仅对本次触及的状态名做明确重命名，并复查全部读写点。
- 后端响应、HTTP 字段、契约 DTO 和数据库投影遵从既定字段名，不能为了前端代码风格随意改 key；读取时可在边界转成本地语义变量。
- CSS 类和属性、React Hook 约定、第三方/Next 配置字段均按其协议原名保留，不做机械中括号替换。

## Google 风格中文注释

本规范适用于本仓库新增和修改的 TypeScript、React 和样式代码，也适用于由 AI 辅助编写的代码。

- 注释正文使用简体中文。标识符、接口字段和 JSDoc 标签沿用代码中的英文拼写。
- 为新增或修改的主要页面组件、导出的业务函数和自定义 Hook 编写 JSDoc。首句概括职责，必要时补充调用约束、副作用或业务规则。
- TypeScript 中以类型声明为准。用 @param 说明参数的业务含义，用 @returns 说明有业务意义的返回值，用 @throws 说明调用方需要处理的异常。根据实际情况选用标签。
- 用行内注释说明复杂判断、异步状态处理和布局断点的设计原因。清晰的 JSX 结构、赋值和样板代码可以通过命名和结构表达。
- 更改逻辑时同步更新相关注释。示例使用占位值，避免在注释中写入真实凭据或内部地址。

## TypeScript 示例

```typescript
/**
 * 生成服务平台登录表单的提交参数。
 *
 * 账号首尾空白会被移除。密码原样保留，因为空格可能是密码的一部分。
 *
 * @param values 从登录表单读取的服务平台账号和密码。
 * @returns 供登录提交处理使用的字段对象。
 */
function buildLoginPayload(values: { account: string; password: string }) {
    return { account: values['account'].trim(), password: values['password'] };
}
```

## 全站表达规则（吴颖确认，后续默认遵守）

动手前读 `docs/frontend-design-rules.md`。必须遵守：一屏一个主标题，不再重复显示同一对象或把状态拼进标题；本页只讲本页对象，不把课程总览的内容复制进章节详情。同名同级标题字号字重一致，固定界面标签与数据库数据用不同视觉层级。全站可见信息不用 `·`、`•`、`｜` 连接，改用留白、层级和分组；数据库旧文本在展示边界统一。纯文本链接只改鼠标指针，不在 hover 改字体、字色、下划线；整块入口可用色块反馈，只读进度条无 hover、无拖动动效。时间筛选统一复用 `TimeScopeFilter`，顺序“全部、今天、本周、自定义时间范围”，真实功能及离线原型一起更新；不存在的能力明确未提供，不伪造数据。登录页只保留居中的 24px／700「登录」标题、表单、简洁的「记住本机登录」和必要的账号帮助；品牌副标题、期限括号、通用提示及原型评审说明不加。改动设计前先读这些规则，不把本轮范围扩成无关页面重做。

2026-12-30 补充：学习总览和章节详情共用一套字号——页面标题 24px／700，内容块和任务标题 15px／600，正文 13px，计数与标签 12px；不因进入下一层突然变大。章节整行已有浅底交互时不再加装饰箭头，勾选框用 `var(--accent)` 不用浏览器默认蓝。章节上下章导航只占右侧任务栏宽度并固定在右栏底部，不能伸到左侧简介／资料。固定标签如“助教／讲师”用弱化小字，数据库姓名用同模板的 13px／600 中性色块；勿把数据做成按钮或链接的样子。待办默认「全部」，每个时间范围都显示同款完成度轨道。按钮必须明显像按钮：添加用主题实心，编辑／改期和删除用描边、删除低饱和危险色；不用省略号藏操作。待办不重复学习页的「前往学习」也不重复全局助手的「AI 帮我处理待办」。改 UI 后必须重采真实弹窗模板再构建离线 HTML，不能套用过时弹窗。

补充二：全站自维护页面不得使用原生 `<select>`；复用 `src/app/ta/FilterMenu.tsx` 的圆角、细边、轻投影浮层，表单场景传 `wide`（铺满触发器、左对齐限高滚动、长标签换行、选中淡底），包括待办添加的类型/任务选择和发布页指派助教。选项文案不用 `·` 连接。离线 HTML 必须是真实我的前端与真实账号数据的快照：禁止模拟老师、联系人、锁定状态、徽章、待办等；每个角色用各自真实状态。弹窗需挂载到学习页最近的主题容器以继承资料卡变量（`--flow-*`），并重新采集最新真实 DOM 模板，不沿用旧模板。若原型为了演示实现部分交互，其初始页面必须与真实完全对应，不得用示例值覆盖真实状态。

补充三：2026-12-30 第三组标注确认——区分散点：H1 24／700，绿色区块及栏目名 15／600，黄色从属内容（任务名等）13／600，正文13／400，辅助12；不能同级同字号或上下级同字号。申请弹窗时间只留日期与时分，不逐处写「（上海时间）」。学习总览不要「清空本章」这个额外动作。数据只在旧本地 zhuogong_dev 添加三门课程（C语言+Python+Web）做多课程展示，Python/Web各有3章、多必做/选做任务、独立章节参考资料；这些是本地虚拟示范数据，不涉及同事Docker库。

补充四：首页只展示已开始的课程——任一任务（必做或选做）已有确认完成，`completedTasks > 0`；无完成记录不展示。全部必做完成但汇报未成功继续展示，`course.homework.reportPassed === true` 后隐藏。每门单独一行显示自己的 `course.progressPercent` 和一条进度条，不再显示等级总进度数值或总进度条。下一步只取一门仍在首页范围且有未完成必做的课程，定位其首个未完成必做章节；没有可继续的必做任务显示已完成提示，不回末章假装下一步；没有已开始课程显示空状态。

补充五：学习总览右侧固定先显示「课程简介」小标题，再显示数据库 `course.description`；C 语言简介已补到旧库，不能再写成暂无。待办行只保留「学习任务待办／个人待办」，不显示必做锁定说明标签；真实锁定校验不动。课程资料和章节资料不再展示 `materialNotes`、`memo` 解释小字，只留名称/链接/提取码/来源/文件信息与操作。离线 HTML 的每门课程总览都是独立快照，带 resume 的返回链接按 courseId 找对应总览，不能回退到首门课程。

补充六：待办页标题自行渲染「待办 + N 项未完成 共 M 项」摘要，与消息标题同层级。我的规划页改为标题计数、五档范围筛选（全部/今天/本周/本月/本年，按 scope 不按日期）、顶部统一新增表单（内容、范围弹层、目标完成日期日历）、精简列表；四张大卡片和各卡独立表单已删除。等级页已有现场结论的课程必须显示与申请弹窗同口径的「现场评审：评审助教/评审时间/评审结论」，数据通过本人提交详情获取；未出结论保留真实阶段。离线原型运行时必须同步这些结构，不能仍沿用旧规划四卡片或旧提示。

补充七：规划新增表单默认收起，列表头「共N项 + 添加规划」按钮可见；点按钮才展开顶部表单，取消/保存后收起。点击添加时默认`规划时间范围`跟当前筛选（今天/本周/本月/本年）一致，`全部`时默认今天，仍可手动改选；编辑展开时有值且范围锁住。离线运行时需同时切hidden、按钮/筛选禁用、默认范围和空态提示，保存后按所选范围筛选。

## 提交前自查

- 主要组件和业务函数的注释是否用中文说明了职责及适用约束。
- 注释中的参数、返回值和行为是否与实际实现一致。
- 函数自有的布尔状态使用 `is/has/can` 前缀；API 响应、DTO 和外部协议字段保留契约原名。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
