# Changelog

本项目的所有重要变更都记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

暂无。

## [2.5.0] - 2026-12-28

### 变更

- **适配 DSH 0.4：项目级技能根改经工作区环境解析。** DSH 0.4 把 `workspace` 存储域升到
  版本 3，工作区改为拥有一个环境而非一个目录，`Workspace.path` 被移除；项目根现在按
  `defaultEnvironmentId` 从注册表的 environments 表读取。环境解析不了的工作区直接跳过，
  不会让整份列表失败。`engines.dsh` 相应收紧为 `^0.4.0-rc.1`，0.3.x 及更早版本在激活阶段
  即被拒绝（README 的「DSH 版本要求」同步更新了两次破坏性变更的说明）。
- **README 添加「powered by dsh」官方徽章。**

### 说明

- 新增回归测试：旧 `path` 形状的工作区与环境不可解析的工作区都被跳过，只有环境可解析的
  项目根进入列表。全量 142 条测试通过。

## [2.4.5] - 2026-12-19

### 变更

- **README 换用新的界面截图，并写明两个入口的布局差异。** 设置页固定为上下布局（列表在上、详情在下）；左侧栏主面板宽屏左右分栏、变窄后自动堆叠。补充「复制路径」、移动/复制弹窗入口，以及链接型技能除「复制路径」外全部置灰的说明；安装指定版本的示例更新到 `v2.4.4`。

### 说明

- `screenshots.json` 收录两张截图：`docs/owned-skills-settings.png`（新版设置页）与 `docs/owned-skills-main.png`（左侧栏主面板）。
- 本次只有文档与截图更新，未改插件行为。全量 141 条测试通过。

## [2.4.4] - 2026-12-19

### 修复

- **设置页的技能管理固定采用堆叠布局。** 设置对话框中不再随窗口变宽切回旧双栏：技能列表占满可用宽度并限制高度，详情在列表下方展开，由设置对话框承担整页滚动；搜索与刷新按钮在宽窗口下也能完整显示。侧边栏主面板仍保留宽屏双栏、窄屏堆叠的自适应布局。

### 说明

- 设置页与主面板使用不同的布局标识，容器查询只作用于主面板；新增设置页固定堆叠与主面板自适应回归测试。全量 141 条测试通过。

## [2.4.3] - 2026-12-19

### 修复

- **空状态提示在右侧详情区内居中显示。** 技能页与回收站未选中条目时，提示不再贴在左侧列表边缘，也不会因内边距超出面板高度而略偏下；在窄屏堆叠布局下仍占满详情区宽度。空状态容器改为撑满剩余空间并采用 `border-box` 盒模型。

### 说明

- 新增空状态样式回归测试，覆盖撑满详情区、盒模型与水平/垂直居中声明。全量 140 条测试通过。

## [2.4.2] - 2026-12-16

### 变更

- **README 新增「更新」一节。** 写明在插件市场更新、用命令行先移除再安装取默认分支最新版，
  以及按版本 tag 安装的方式；同时注明市场卡片不显示版本与下载量的原因，并给出 DSH 0.2.x
  可回退安装的最后一个版本 v2.3.0。
- README 开发一节不再列出发布辅助脚本的语法检查：该脚本的仓库副本已删除，现在只由项目
  skill `release-dsh-owned-skills` 维护；`npm run check` 同步去掉这一项。

### 说明

- 本次只有文档与发布脚本归属调整，未改插件行为。全量 139 条测试通过。

## [2.4.1] - 2026-12-15

### 修复

- **同盘移动失败不再删除源技能。** 同盘移动改为直接重命名到目标位置；只在 `EXDEV`
  时走「复制到暂存目录 → 校验文件数与字节数 → 改名到位 → 删除源目录」。第二次改名
  失败时只清理暂存副本，源技能保持原样。
- **已删除的项目目录不再被移动/复制重新创建。** 宿主在移动/复制前检查目标项目根是否
  存在，缺失时返回 404 `target-missing`；传输弹窗同时禁用不可用的目标项目，并默认选中
  第一个可用目标。
- **路径越界校验改用真实路径。** `isInside` 与新增的 `owningRoot` 使用
  `realpathSync.native` 解析链接，不存在的新路径沿最近存在的祖先解析；穿越中间
  junction / 符号链接的路径不再被当作在管理根内，管理根目录本身也不再被当成技能目录。
- **归档技能改调用方式失败时不再半启用。** 先在 `SKILL.md.disabled` 上完成 frontmatter
  改写，成功后才重命名启用；frontmatter 解析失败时技能保持归档状态。
- **界面细节**：范围筛选不再出现「仅项目「项目「…」」」的重复前缀；移动成功后详情页
  跟随新路径；复制路径先等待剪贴板写入结果再提示成功或失败。
- **错误码映射补全**：`method-not-allowed` → 405，`bad-mode` / `no-frontmatter` /
  `bad-json` → 400，`body-too-large` → 413。超限请求体继续排空后返回 413，不再先销毁
  连接导致响应丢失。
- **传输弹窗键盘支持**：打开时焦点移入、关闭时还原，`Esc` 关闭，`Tab` 在弹窗内循环；
  操作类型字段不再重复弹窗标题。

### 变更

- **列表不再递归统计目录大小。** `GET /api/owned-skills/list` 的 `size` / `fileCount`
  改为 `null`；改由 `GET /api/owned-skills/document` 为当前详情页的技能计算并返回
  `size` / `fileCount`。列表的链接判断复用 `dirent`，不再为每个技能重读父目录；
  `/list` 复用已解析的管理根。
- 技能目录内嵌套的 junction 不再被大小统计跟随，避免越界遍历或递归环路。
- README 同步 DSH 0.3 的声明式准入、实测版本与开发命令说明；补充
  `realpathSync.native` 的 Windows 链接注意事项。
- 新增发布辅助脚本 `scripts/make-release.mjs`，从 CHANGELOG 自动生成 GitHub Release
  的 name 与 body，并纳入 `npm run check`。

### 说明

- 新增测试覆盖同盘 rename 失败、跨盘 `EXDEV` 成功与失败、失效项目目标、中间链接
  越界、嵌套链接统计、归档技能 frontmatter 不可用时不半启用、`bad-json`、405、413
  以及列表跳过大小的行为。全量 139 条测试通过。

## [2.4.0] - 2026-12-14

- **移动与复制技能到别的范围。** 把一份技能迁到全局（`$DSH_HOME/skills`）或某个已登记
  的项目根，也可以反向迁回。列表每行的「⋯」和右侧详情页都提供这两个入口，同一个弹窗里
  可以切换动作。
  - 移动：源目录整个迁走，原位置不再保留。
  - 复制：源目录保留，目标位置得到一份独立副本。
  - 两种动作都带上 `SKILL.md`、配套资源、子目录，以及已经设好的调用方式与归档态
    （`SKILL.md.disabled` 到目标位置仍然是关闭状态）。
- 新增 `POST /api/owned-skills/move { path, target }` 与
  `POST /api/owned-skills/copy { path, target }`；`target` 只接受
  `{ scope: 'user' }` 或 `{ scope: 'project', workspaceId }`，不接受任意目录。
- **按范围查看。** 列表头的下拉可以只看全局、或只看某一个项目。纯界面过滤，不持久化。
- `GET /list` 的 `roots` 每一项新增 `title`、`projectRoot`、`workspaceId`、`exists`，
  界面因此能显示项目名而不是一条路径，也能把复制目标显示成真实项目根。
- 列表行新增「全局」/「项目」标记；详情页的元信息行改用项目名。

### 变更

- **项目根按 DSH 的规则解析。** 从工作区目录向上找最近的含 `.git` 的祖先，找不到就用
  该目录本身。之前直接拼 `<工作区>/.dsh/skills`，工作区是仓库子目录时会落到 DSH 根本
  不扫描的位置——移动或复制到那里等于白做。同一仓库下的多个工作区现在会合并成一个根。
- 详情页的文件名标签跟随路径分隔符，不再写死反斜杠。

### 安全

- 目标位置已有同名技能时**一律拒绝**（409 `target-exists`，`detail` 带挡路路径），不
  覆盖、不合并，也不做内容比较来判断能否覆盖。弹窗里把挡路的那份做成可点入口，由用户
  去删除后再操作。
- 链接型技能不能移动也不能复制（界面置灰 + 宿主 403 双重拒绝），链接目标不会被读写。
- 传输期间的暂存目录 `<name>.moving-*` / `<name>.copying-*` 不参与列表；宿主启动时
  清理上一次的残骸。清理不用 `rmSync(recursive)`，改为逐层遍历、遇链接只解除链接，避免
  顺着 junction 删掉别的工具的目录。
- 跨盘移动先复制到暂存目录、核对文件数与总字节数一致后才改名，源目录最后才删除；中途
  失败只清暂存目录，源技能完好。

### 修复

- **适配 DSH 0.3 的准入 API。** 0.3 移除了
  `connection.requestRejection(headers)`，改为路由注册时声明 `auth`、由 WebServer 经
  `webserver/authorize` 在分发前统一判定。旧写法在新版上会让**每一个请求都返回 403**，
  界面显示「读取失败: forbidden」，而插件仍报告 `active`、路由也确实注册成功，很难从
  现象反推原因。
  - 改为在路由上声明 `auth: 'required'`，并从 handler 第三个参数取已准入的 Peer；没有
    Peer 一律拒绝，不回退到来源地址判断。
  - 保留 loopback 检查作为纵深防御：来源检查已由 Connection 完成，二者不一致说明请求
    被转发过。
  - 新增 `engines.dsh: ^0.3.0-rc.1` 与导出常量 `ROUTE_AUTH`；0.2.x 会在激活阶段被拒绝，
    不会再出现「装上了但全是 403」。

## [2.3.0] - 2026-12-13

### 新增

- **界面里直接改技能的调用方式。** 每个技能一个四选一：**关闭**、**仅手动调用**、
  **仅自动调用**、**手动和自动**。选择器放在右侧详情页，旁边跟着当前选择的说明；
  列表行保留原来的开关做快速启用/关闭。之前只有「启用/禁用」两态，想做到「模型能自动
  调用、但 / 菜单里不出现」得自己去改 frontmatter。
- DSH 的两个 frontmatter 键映射到这一个选择上：

  | 选择 | `disable-model-invocation` | `user-invocable` | 含义 |
  |---|---|---|---|
  | 手动和自动 | `false` | `true` | 模型会自动调用，`/` 菜单也能调 |
  | 仅自动调用 | `false` | `false` | 模型会自动调用，`/` 菜单里不显示 |
  | 仅手动调用 | `true` | `true` | 只有 `/` 菜单能调，模型看不到 |
  | 关闭 | —（文件改名为 `SKILL.md.disabled`） | — | 两种入口都消失，文件保留 |

- 新增 `POST /api/owned-skills/mode { path, mode }`。
- 转发 `list` 里每个技能都带上 `mode` 字段，界面不用自己拼两个布尔值。

### 变更

- 列表行保留开关（开/关两态），四选一放进详情页：侧栏一行没有空间解释「仅自动」和
  「仅手动」的区别，详情页有。
- 详情页原来把「调用方式」标签和当前模式的说明分两行显示，文案重复；现在只留选择器，
  说明紧跟其下。
- 开关从关闭切回开启时回到「手动和自动」——没有调用方式键的技能本来就是可自动可手动，
  这才是「恢复」而不是猜一个状态。
- 选择任意「可用」模式会把已关闭的技能一并恢复：用户选「仅手动调用」是想要它可用，
  留在归档状态会让这次选择看起来没生效。
- 两个键**总是显式写入**，不省略「与默认值相同」的那个：文件自己说明策略，日后
  DSH 改默认值也不会让已有技能悄悄换档。
- 重复提交同一个 `off` 视为成功（`changed: false`）而不是报错 —— 下拉框在重渲染时
  可能再触发一次同值，这不该弹失败。
- 前置元数据用**文本方式**改写，不引 YAML 库：换两个布尔值不该重排用户文件里的其他
  键、改写引号风格或吃掉注释。行内连续行（折叠标量、嵌套映射）跟着它所属的键一起
  处理，其他内容原样保留，正文逐字不动，CRLF 也保持原样。
- 旧版的驼峰键（`disableModelInvocation` / `modelInvocable` / `userInvocable`）会在
  任何一次模式写入时替换成 DSH 认可的短横线形式 —— DSH 自己的解析器遇到驼峰键直接
  抛错，带着它的文件本来就是坏的。
- 链接安装的技能仍然拒绝改调用方式：改写 frontmatter 等于改链接目标本体。
- `package.json` 版本 2.2.0 → 2.3.0。

### 说明

- `lib/roots.js` 新增 16 条测试：四种模式的 frontmatter 结果、`modeOf` 的投影
  （含「两个键都不允许」这种不可达组合）、关闭后重新启用仍保留原策略、改模式顺带
  恢复归档、重复关闭不报错、未知模式在动文件前就被拒、越界路径与链接技能被拒、
  旧驼峰键被替换、**其他 frontmatter 键与折叠加嵌套结构毫发无损**、CRLF 保持。
- 界面侧新增 3 条：列表行只渲染开关、不渲染选择器；详情页渲染选择器且不再出现重复
  的标签行；宿主没送 `mode` 字段时能从 `disabled` 与 `modelInvocable` 推回可用状态
  （运行中的旧进程就属于这种，不兜底的话开关会既不显示开也不显示关）。
- 全量 95 条测试通过。

## [2.2.0] - 2026-12-13

### 新增

- **界面改为左右分栏。** 左侧是技能列表（搜索、按用户级/项目级分组、每行一个启用开关），
  右侧是选中技能的详情：名称、描述、路径与体积、调用方式，以及 SKILL.md 正文。之前是
  单列长列表，所有操作都挤在行尾，技能一多就不好找。
- **正文内联渲染。** 右侧直接读 SKILL.md，用一个内置的小型 Markdown 渲染器画出标题、
  列表、代码块、引用、表格与分隔线。不引第三方库，也不解析 HTML —— 无法识别的行按段落
  输出，最坏情况只是丢格式，不会丢内容。
- **回收站独立成一个页签。** 已删除的技能单独列出，选中后右侧可以恢复或彻底删除，
  不再挤在列表底部。
- 新增 `GET /api/owned-skills/document?path=…`：返回一个技能的 SKILL.md 正文。它和
  其他路由一样先过宿主准入层，并且只允许读托管根目录内的路径（越界返回 403）。

### 变更

- **分栏布局改用容器查询，不再用视口媒体查询。** 两个入口的宽度和窗口无关：主区
  一千四百多像素，而设置弹窗里的分区只有三百多像素。原来的 `@media (width <= 900px)`
  看的是视口，在 1200px 宽的窗口里永远不触发，于是固定 300px 的列表栏把详情列压到
  只剩十几像素——标题被挤成一行一个字符。现在 `.skh-root` 自己是尺寸容器，窄到
  720px 收窄列表、窄到 560px 改为上下堆叠；设置分区一旦变窄就自动堆叠，主区宽时仍是
  左右分栏。
- 堆叠时详情列保持自然高度、不再各自滚动，滚动条交还给设置弹窗或主区，避免出现
  嵌套滚动区域。
- 正文只返回前置元数据之后的部分：名称和描述已经作为详情页标题显示，再原样贴一遍
  YAML 块等于把同样的信息显示两次，其中一次还没排版。
- 禁用的技能同样能看正文：文件在盘上是 `SKILL.md.disabled`，藏起来会让「要不要重新
  启用」这个判断失去依据。详情页会标出实际读的是哪个文件名。
- 正文超过 40 万字符时截断，并在页面给出提示 —— 技能目录可以放任意长的文档，
  整篇塞进 DOM 只会让渲染卡住。
- 每行不再用「复制路径／禁用／删除」三个按钮并排，改为开关直接控制启用状态（与宿主
  其他列表一致，`role="switch"`），破坏性操作收进右侧详情页。
- `package.json` 版本 2.1.0 → 2.2.0。

### 说明

- 新增 15 条 Markdown 渲染测试（`test/markdown.test.mjs`）。渲染器写在浏览器包的
  工厂函数里，无法直接 import，所以测试从源码里按大括号配对抽出这两个函数再跑 ——
  测的是真实实现，不是复制品。覆盖标题层级、代码块（含未闭合）、有序/无序列表、表格、
  引用、分隔线、行内代码与粗体、CRLF、以及「无法识别的语法要降级成文本而不是消失」。
- `lib/roots.js` 新增 4 条测试：前置元数据被剥离、禁用技能仍可读且文件名正确、
  越界路径被拒、缺 SKILL.md 时报 `skill-not-found`。
- `test/surfaces.test.mjs` 新增 3 条，钉住这次的布局修复：CSS 里不允许出现视口
  `@media (width …)`、`.skh-root` 必须是尺寸容器且规则走 `@container`、堆叠时详情列
  不得再套一层 `overflow`。这类问题在 JS 语法检查里完全看不出来，只能靠断言守住。
- 全量 76 条测试通过。

## [2.1.0] - 2026-12-13

### 新增

- **技能管理可以在左侧栏打开。** 除了原有的「设置 → 技能管理」，现在还会在左侧栏
  导航区出现一个「技能管理」图标行，点开后页面渲染在中间主区，和「插件」「任务」页
  同一套版式（图标 + 主区面板两个槽位）。搜索、分组、每行操作都按主区的宽度重排。
- **两个入口用同一个图标。** 设置页那一项通过 `settings.section.icon` 挂上同一个
  三条横杠标记（与包内 `icon.svg` 同一造型），不再是设置面板的通用占位图标；两边共用
  一个组件，都是 16px、`currentColor`，选中态自动跟着变。图标 id 必须等于分区的 id，
  否则设置外壳会退回自己的默认图形。
- **两个入口可以各自开关。** 「插件 → dsh-owned-skills」页里新增两个复选框
  「显示在设置页」「显示在左侧栏」。默认两个都开。
- **至少保留一个入口。** 关掉最后一个的那一下会被拒绝，另一个开着时才能关这个：
  设置项在界面上直接勾不动并给出说明，宿主侧 `validate` 也会在两边都为 false 时
  把设置页留下 —— 手工改 `cordis.patch.yml` 同样兜底。这样任何情况下都还有页面能改回来，
  而「插件」页里这份配置本身永远注册，是最后的入口。
- 新增 `lib/config.js`：`Config` 与 `readPreferences(config)`。

### 变更

- 设置项的保存不需要重启。`Config` 的两个字段都是 volatile，且 `validate` 返回的是
  活引用（`cosmokit.volatile.write` 协议）而不是普通布尔值；否则 loader 的
  `_commitVolatile` 找不到任何引用，会把这次修改判定为已处理然后丢掉。改完之后宿主
  插件就地更新：会话不中断、HTTP 路由不闪断、本次运行的回收站还在，浏览器这侧的
  `configForms` 镜像随即推送新值并重挂槽位。
- 主区面板自带滚动容器与页边距（`max-width: 960px`、`clamp(24px, 4vw, 48px)`），
  macOS 桌面下按 `--dsh-frame-top-clearance` 让出标题栏高度。
- 样式表改为「内容不一致就替换」，并打上 `data-plugin` 归属标记。此前只判断
  `#skh-style` 是否存在就返回：热替换送来新 JS 时旧 `<style>` 还在，新版本新增的
  规则（例如主区容器那几条）永远不生效，页面看起来像丢了样式；而没打归属标记，
  宿主 `client-modules` 卸载模块时扫 `style[data-plugin]` 清理也带不走它，旧样式会
  一直留在 `<head>` 里。
- `package.json` 描述改为「Settings or the left sidebar」。

### 说明

- `Config` 的 schema 是手写的 schemastery 序列化节点形状，**故意不依赖
  `@deepseek-ai/schemastery`**：本插件会用到宿主那一份，而宿主是自己重新解析
  `toJSON()` 的结果，只要形状对得上就不必绑定某个具体版本。`~standard.vendor`
  写 `'schemastery'` 是有意的，loader 正是靠这个字符串判断这些字段是 volatile。
- `lib/config.js` 新增 13 条测试，钉住三个消费方各自依赖的形状：cordis 的
  `~standard.validate`、`dsh-settings` 的 `toJSON()` 重解析、loader 的
  `equalExceptVolatile` 字段判定，以及「两边都关」的兜底（含经表单往返一次后仍然生效）。
- `lib/client.js` 新增 19 条测试（`test/surfaces.test.mjs`）：用桩 `ctx` 直接跑真实
  浏览器包，既验证槽位注册规则，也把三个组件真的渲染一遍（含空状态、图标尺寸随宿主、
  配置表单两个复选框、最后一个入口勾不动）。槽位部分覆盖：默认两个入口都注册、关掉
  任一个只撤对应槽位、两边都关时设置页仍在、重复推送同样的偏好不会重挂（否则主区会
  重挂、搜索框内容丢失）、缺少 `configForms` 服务时插件照常显示、卸载时槽位全部回收。
  `main` 的 key 与 `sidebar.panellist` 的 id 必须一致，测试专门钉住这一条——不一致
  的话侧栏点了会得到一片空白主区。图标另有两条：设置图标与侧栏图标必须是同一个组件、
  设置图标随设置分区一起撤掉。
- 「插件」页那份配置直接读 `ctx.configForms.get('owned-skills')`，而不是用宿主传进来的
  `form` prop：宿主渲染 `plugins.bundle.config` 时只传 `{ view: 'page' }`，没有 `form`
  字段；而槽位 key 是包名 `dsh-owned-skills`、设置命名空间是 loader 行 id `owned-skills`，
  两者本来就不同。测试把这两个 id 的差异也钉住了。

## [2.0.1] - 2026-12-13

### 安全

- **HTTP 路由接入 DSH 宿主准入层。** 每个路由在进入处理器前先调用
  `ctx.connection.requestRejection(request)`，只有携带存活认证 Peer 的请求才被放行；
  宿主返回 401 / 403 时原样回给调用方。此前只校验对端地址是不是回环 —— 那只能证明
  请求来自本机，不能证明是谁发的：浏览器里任何网页都能访问 `127.0.0.1`，而
  `text/plain` 的 POST 属于 CORS 简单请求、不触发预检，于是 `readJson` 照样读得到
  body，禁用与删除会被静默执行。
- **fail-closed：** 宿主没有 `connection` 服务（或该服务没有 `requestRejection`）时，
  所有路由一律 403，而不是退回按地址放行。回环校验保留为纵深防御的第二道。
- `connection` 不写进 `inject`：本版 cordis 只认数组形式，`{ required, optional }`
  这种对象写法不报错但**不会加载插件**（实测 `apply` 不执行）；因此改为在处理请求时用
  `ctx.get('connection')` 读取。这样缺少该服务的宿主仍能加载插件，只是路由全部拒绝。

### 新增

- `admissionRejection(ctx, req)` 导出，便于单独测试准入判定；配套 8 条测试覆盖
  放行、401/403 透传、服务缺失、方法缺失、抛异常与无 headers 的分支。

## [2.0.0] - 2026-12-12

### 变更（破坏性）

- **包名 `dsh-skill-hub` → `dsh-owned-skills`**，仓库改为
  `Artchen520/dsh-owned-skills`。
- **挂载 id `skill-hub` → `owned-skills`**（`cordis.patch.yml` 的 `insert.id`、
  宿主侧 `export const name`、浏览器侧 `__ModuleLoader__.load({ id })`、
  `settings.section` 的 slot id、`mod.exports.name` 全部同步）。
- **HTTP 前缀 `/api/skill-hub` → `/api/owned-skills`**。
- **回收目录 `.dsh-skill-hub-trash` → `.dsh-owned-skills-trash`**；旧名的目录
  在首次启动时由 `sweepTrash` 一并清理（`LEGACY_TRASH_DIR_NAMES`）。
- 版本号直接跳到 2.0.0：挂载 id 与路由都变了，对已安装用户是破坏性变更。

### 原因

awesome-dsh-plugin 列表上已有三个同名同挂载 id 的 `dsh-skill-hub`
（cheshireez / hoshino114 / amd47802574），npm 包名 `dsh-skill-hub` 也已被
cheshireez 占用，同时安装会撞 loader id。改名后可与之并存，也能发布自己的 npm 包。

### 升级

先移除旧版再装新版：

```
dsh plugin --profile web remove dsh-skill-hub
dsh plugin --profile web add dsh-owned-skills
```

## [1.0.0] - 2026-12-11

首个可用版本。

### 新增

- **设置页「技能管理」面板**，按来源分组列出 DSH 自己的技能：名称、描述、来源级别
  （用户级 / 项目级）、完整路径、大小、文件数、当前状态、模型可调用性。
- **扫描范围严格限定为 DSH 自己的两个目录**，这是刻意的设计约束：
  - 用户级：`$DSH_HOME/skills`
  - 项目级：`<工作区>/.dsh/skills`，工作区列表取自 DSH 的 `workspaceRegistry`，
    不靠猜测目录
  - 不检测：`~/.agents/skills`、`<项目>/.agents/skills`、随发行版内置的技能，
    以及 Codex / Claude 等其他 AI 工具的技能目录
- **禁用（归档）**：把目录内的 `SKILL.md` 改名为 `SKILL.md.disabled`。目录和附带资源
  留在原处，DSH 的文件监听会热生效，模型目录和 `/` 菜单立刻不再收录该技能；随时
  可以「启用」改回原名恢复。
- **删除**：整个技能目录移入同根同级的 `.dsh-skill-hub-trash` 回收目录，本次运行内
  可「恢复」或「彻底删除」。宿主重启后回收目录被清理。
- **搜索**：按名称、描述、路径实时过滤。
- 中文界面，随浏览器语言在中文 / 英文之间切换。

### 修复

开发期实测发现并修掉的三个问题，都会影响正确性：

- **YAML 折叠块描述被显示成标记本身。** `description: >-` 这类多行写法是真实技能里
  最常见的描述形式，原解析器只读单行，导致界面显示一个孤立的 `>-`。现已支持
  `>`、`|` 及其 `-` / `+` 变体。
- **Windows 上链接型技能被完全漏掉。** 目录 junction 的 `dirent.isDirectory()` 返回
  `false`，而 `lstat().isSymbolicLink()` 对 **Node 自己创建的 junction 也返回 `false`**
  （外部工具创建的才返回 `true`）。只依赖任一单一探测都会让这类技能从列表中消失、
  从而绕过所有防护。现在同时检查 lstat 与 readdir 的 dirent。
- **技能开关后浏览器不更新。** `skills/change` **不在**浏览器转发事件白名单里，所以
  `/` 菜单的缓存永远收不到通知，必须手动刷新页面。现在每次写操作后发出
  `plugin-manager/changed`——它在白名单内，且正是客户端技能缓存监听的事件。

### 安全

- 写操作只允许发生在受管的两个根目录内，越界一律拒绝（`protected-path`）。
- **链接型技能（junction / 符号链接）拒绝禁用和删除**（`linked-skill`）。删除的彻底
  清理是递归删除，会顺着链接删到链接目标本体——那是外部工具自己的安装目录。删链接
  本身虽小，但配套的彻底清理必然出问题，因此整类拒绝，不提供半套方案。
- `purgeTrash` 另有一层防御：万一回收站里存在历史遗留的链接条目，只解除链接，绝不
  递归删除。Windows 上目录型 junction 必须用 `rmdirSync`——`unlinkSync` 报 EPERM，
  而 `rmSync(recursive)` 会删掉目标内容。
- HTTP 路由只接受回环地址（127.0.0.1 / ::1）的请求。
- 插件本身不发起任何网络访问，不保存任何凭据。

### 说明

- 设计参考了 [tuogusa/dsh-skill-manager](https://github.com/tuogusa/dsh-skill-manager)
  （MIT），但本项目是**独立实现、非 fork**。逐行比对，宿主侧重合约 0.4%、浏览器侧
  约 0.7%，重合的每一行都是 DSH 插件框架本身的样板写法。借用的是两点设计思路
  （改名实现禁用、回收站实现删除），两者在 DSH 插件生态里都是通用做法。
  完整归属说明见 [LICENSE](LICENSE)。

[Unreleased]: https://github.com/Artchen520/dsh-owned-skills/compare/v2.5.0...HEAD
[2.5.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.5.0
[2.4.5]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.5
[2.4.4]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.4
[2.4.3]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.3
[2.4.2]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.2
[2.4.1]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.1
[2.4.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.4.0
[2.3.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.3.0
[2.2.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.2.0
[2.1.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.1.0
[2.0.1]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.0.1
[2.0.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.0.0
[1.0.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v1.0.0
