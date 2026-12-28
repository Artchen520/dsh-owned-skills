# dsh-owned-skills

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

在 DSH 网页版的 **设置 → 技能管理** 或 **左侧栏的「技能管理」** 里，管理 DeepSeek Harness **自己**的技能。两个入口可以在「插件 → dsh-owned-skills」里各自开关，至少保留一个。

技能列表按范围分组（全局 / 各项目）。选中一个技能后，在详情区查看它的路径、大小、文件数、
调用方式和 SKILL.md 正文，改动也直接在详情区完成。两个入口的布局不同：

- **设置 → 技能管理**：固定为上下布局，列表在上、详情在下，由设置对话框负责整页滚动。
- **左侧栏 → 技能管理**：显示在中间主区，宽屏是左右分栏（左边列表、右边详情），
  面板变窄时自动改为上下堆叠。

![设置 → 技能管理（上下布局）](docs/owned-skills-settings.png)

左侧栏入口打开的主面板（宽屏左右分栏）：

![左侧栏 → 技能管理（左右分栏）](docs/owned-skills-main.png)

## 为什么改过名字

本插件原名 `dsh-skill-hub`。awesome-dsh-plugin 列表上已经有三个同名包
（`cheshireez/`、`hoshino114/`、`amd47802574/`），它们的 npm 包名和挂载 id
也都是 `dsh-skill-hub` / `skill-hub`，同时安装会撞 loader id
（`duplicate loader entry id: skill-hub`）。现改名为 `dsh-owned-skills`，挂载 id
为 `owned-skills`，可以与那三个并存。

**从 1.x 升级**：先 `dsh plugin --profile web remove dsh-skill-hub`，再装新版。
旧版本留在技能根旁边的 `.dsh-skill-hub-trash` 回收目录，会在新版首次启动时清掉。

## 与同类项目的关系

本项目是**独立实现，不是 fork**。设计上参考了 [tuogusa/dsh-skill-manager](https://github.com/tuogusa/dsh-skill-manager)（MIT），但两边没有实质性的共享代码——逐行比对，宿主侧重合约 0.4%、浏览器侧约 0.7%，且重合的每一行都是 DSH 插件框架本身的样板写法（`ctx.webServer.register` 的路由形状、`settings.section` 的注册方式），不是搬运过来的逻辑。

具体借用的是两点**设计思路**，且这两点在多个 DSH 插件里都是通用做法：

- 「禁用」用把 `SKILL.md` 改名为 `SKILL.md.disabled` 实现，文件留在原地；
- 「删除」做成移入回收目录、当前运行内可恢复。

在原项目范围之外，本实现额外发现并处理了三个问题：

- **junction / 符号链接目录的 `isDirectory()` 返回 `false`**，朴素的 `readdir` 过滤会把链接型技能整个漏掉；
- **对链接型技能做禁用或删除会波及链接目标本体**，递归清理更会删掉外部工具自己的安装目录，因此这两类操作对链接型技能一律拒绝；
- **`skills/change` 不是浏览器转发事件**，所以 `/` 菜单缓存永远不知道技能被开关过。本插件在每次写操作后发出 `plugin-manager/changed`，它才是客户端技能缓存真正监听的事件。

## 管什么

只认 DSH 自己的两个目录：

| 级别 | 目录 |
|---|---|
| 用户级 | `$DSH_HOME/skills` |
| 项目级 | `<项目根>/.dsh/skills`（DSH 里登记的每个工作区） |

项目根按 DSH 自己的规则算：从工作区目录向上找最近的含 `.git` 的祖先，找不到就用该
目录本身。所以工作区是某个仓库的子目录时，技能落在仓库根的 `.dsh/skills`——那正是
DSH 真正会扫描的位置。

**不检测**：`~/.agents/skills`、`<项目>/.agents/skills`、随发行版内置的技能，以及 Codex / Claude 等其他 AI 工具的技能目录。

## 能做什么

- **看**：名称、描述、来源级别、完整路径、大小、文件数、当前调用方式。
- **改调用方式**：每个技能四选一——

  | 选择 | 效果 |
  |---|---|
  | 手动和自动 | 模型会自动调用，`/` 菜单也能调 |
  | 仅自动调用 | 模型会自动调用，`/` 菜单里不显示 |
  | 仅手动调用 | 只有 `/` 菜单能调，模型看不到它 |
  | 关闭 | 两种入口都消失，文件保留 |

  前三种写的是 `SKILL.md` 的 frontmatter（`disable-model-invocation` 与
  `user-invocable`），**其他键和正文一字不动**；「关闭」是把文件改名为
  `SKILL.md.disabled`。DSH 的文件监听会热生效，不用重启。

  选择器在详情区；列表每行的开关是快速启用/关闭，关掉后再打开会回到
  「手动和自动」。
- **删除**：整个技能目录移入同根同级的 `.dsh-owned-skills-trash` 回收目录，本次运行内可以「恢复」或「彻底删除」。宿主重启后回收目录被清理，等于删除已确认。
- **复制路径**：详情区顶部的「复制路径」把该技能的绝对路径写入剪贴板，成功或失败都有提示。
- **移动 / 复制到别的范围**：把一份技能迁到全局（`$DSH_HOME/skills`）或迁到某个已登记的项目根。
  详情区顶部的「移动到…」「复制到…」打开同一个弹窗，可在弹窗里切换动作；列表每行的「⋯」
  直接进入移动。

  | 动作 | 源位置 | 目标同名时 |
  |---|---|---|
  | 移动 | 迁走后原位置不再保留 | 拒绝，请先删除目标位置那份 |
  | 复制 | 原位置保留，目标位置得到一份独立副本 | 同上 |

  「整个技能目录」一起走：`SKILL.md`、配套资源、子目录、以及**已经设好的调用方式和
  归档态**（`SKILL.md.disabled` 到目标位置仍然是关闭状态）。目标位置已有同名技能时
  **一律拒绝**，不覆盖、不合并——本功能不做内容比较，判断不了覆盖会丢掉什么。弹窗
  里会把挡路的那份技能做成可点的入口，去那里删除后再回来操作。

  同盘移动用重命名（原子、不搬数据）；跨盘（例如 `$DSH_HOME` 与项目不在同一个盘）
  先复制到暂存目录、核对文件数与总字节数一致后才改名，源目录最后才删——中途失败只清
  暂存目录，源技能完好。暂存目录名形如 `<name>.moving-xxxx`，不会出现在列表里，宿主
  启动时也会清掉上一次留下的残骸。
- **按范围查看**：列表头的下拉可以只看全局、或只看某一个项目。这是纯界面的过滤，
  只影响这一屏，关掉面板再打开会回到「全部」。
- **链接型技能**：如果技能目录是 junction / 符号链接（例如 `ego-browser` 这类由外部工具装进来的），**调用方式、删除和移动/复制都置灰**，只有「复制路径」仍可用。改写 frontmatter 等于改链接目标本体；删除更危险——回收站的彻底删除是递归删除，会顺着链接把目标目录整个删掉。这类技能请在安装它的工具里处理。宿主侧同样会拒绝，不是只靠界面置灰。

## 安装

### 从 GitHub 安装

```
dsh plugin --profile web add github:Artchen520/dsh-owned-skills
```

或安装本地目录：

```
dsh plugin --profile web add <本目录>
```

安装后重启 DSH，打开 **设置 → 技能管理**，或点左侧栏的 **技能管理**。

## 更新

在插件市场里可以点「更新」时直接更新；没有「更新」按钮或更新失败时，用命令行先移除再安装，
装完重启 DSH：

```
dsh plugin --profile web remove dsh-owned-skills
dsh plugin --profile web add github:Artchen520/dsh-owned-skills
```

安装指定版本时在末尾加 `#<tag>`，例如 `github:Artchen520/dsh-owned-skills#v2.4.4`。

> 本插件目前从 GitHub 默认分支安装，市场收录目录里没有 npm 版本号，所以卡片上不显示版本，
> 市场也可能不提供「更新」提示——这时用上面的命令手动更新。以后发布到 npm 后，可改用
> `dsh plugin --profile web add dsh-owned-skills@latest` 与
> `dsh plugin --profile web update dsh-owned-skills`。
>
> DSH 0.3.x 及更早版本装不上最新版（见「DSH 版本要求」）。暂时不能升级 DSH 的可安装最后
> 一个支持 0.3.x 的版本：`dsh plugin --profile web add github:Artchen520/dsh-owned-skills#v2.4.5`。

## 打开方式

两个入口都能用，也可以在 **插件 → dsh-owned-skills → 打开方式** 里各开关：

| 入口 | 位置 |
|---|---|
| 设置页 | 设置 → 技能管理 |
| 左侧栏 | 左侧栏导航区的「技能管理」图标，点开后显示在中间主区 |

两个入口用同一个三条横杠图标（与包内 `icon.svg` 同一造型），在设置导航里也替换掉了
通用占位图形。

默认两个都开。**「插件」页里这份配置永远注册**，就算两边都关掉也能在那儿改回来；
真被手工改成两边都关时，`validate` 会保住设置页，避免把自己锁在外面。

选项是 volatile 配置，翻一下就地生效：不重启、不刷新页面，会话不中断，本次运行的
回收站也还在。改完的槽位会立即重挂——关掉左侧栏那一项，主区自动退回会话。

移除：

```
dsh plugin --profile web remove dsh-owned-skills
```

## 安全边界

- 所有写操作只允许发生在上面两个根目录内，越界一律拒绝（`protected-path`）。
- 链接型技能一律拒绝改调用方式、禁用和删除（`linked-skill`）。删除的彻底清理是递归删除，顺着 junction / 符号链接会毁掉链接目标，所以宁可整类拒绝，也不提供「删链接但不清回收站」的半套方案；`purgeTrash` 另有一层防御，万一回收站里存在历史遗留的链接条目，只解除链接、绝不递归删除。
- **HTTP 路由先过 DSH 宿主的准入层**：每条路由在注册时声明 `auth: 'required'`，由
  WebServer 在分发前经 `webserver/authorize` 判定，只把带存活认证 Peer 的请求交给处理器；
  没有 Peer 的调用一律 403（fail-closed），不退回按地址放行。
- 回环地址校验（127.0.0.1 / ::1）保留为第二道防线。它只证明请求来自本机，不证明是谁发的——浏览器里任意网页都能访问 `127.0.0.1`，`text/plain` 的 POST 还是 CORS 简单请求、不触发预检，所以这道不能当访问边界用。
- 不做任何网络访问，不读取技能正文以外的文件，不保存任何凭据。

## 开发

```
npm run check   # 宿主两个模块、配置与浏览器脚本的语法检查
npm test        # 托管根逻辑、移动/复制、路由、准入策略
```

## DSH 版本要求

`package.json` 声明了 `engines.dsh: ^0.4.0-rc.1`。这不是随手写的最低版本，而是**必须**，背后有两次 DSH 的破坏性变更：

**0.3：路由准入改为声明式。** HTTP 路由的准入从「插件自己在 handler 里调
`connection.requestRejection(headers)`」改成了「注册路由时声明 `auth`，由 WebServer 在
分发前经 `webserver/authorize` 统一判定」。旧方法在 0.3 里已经不存在，继续调用会让**每
一个请求都返回 403**，界面上就表现为「读取失败: forbidden」，而插件在插件列表里仍显示
`active`、路由也确实注册成功了——症状和原因隔得很远。

**0.4：工作区改为拥有环境而非目录。** `workspace` 存储域升到版本 3，`Workspace.path`
与 `Workspace.status()` 被移除；工作区的主目录改由注册表的 environments 表、按
`defaultEnvironmentId` 读取。本插件的项目级技能根发现已按新接口实现，读旧字段在 0.4 上
只会得到空的项目列表。

本插件按两代新写法实现（`auth: 'required'` + 从 handler 的第三个参数取已准入的 Peer；
`environments.mainDirectory(defaultEnvironmentId)` 取项目根），因此不能装在 0.3 及更早
版本上；`engines.dsh` 保证这种装法在激活阶段就被拒绝，而不是运行时静默失效。

## 限制

- 只支持 DSH 自己的两个目录，这是刻意的范围。
- 回收站只在本次宿主运行内有效，重启即清空。
- 禁用依赖 `dsh-skill-filesystem` 只认 `SKILL.md` 的约定；若未来 DSH 改变技能发现规则，需要同步调整。
- 移动和复制**不做内容比较**：目标位置有同名技能就拒绝，由用户先删除。本插件不提供覆盖或合并。
- 同名技能在 DSH 里是「项目覆盖全局」（项目根 rank 100 优先于用户根 400），被遮蔽的那份仍在磁盘上，本插件会把它照常列出来——界面列的是磁盘事实，不是某个项目里的生效视图。
- 移动/复制**不处理链接型技能**，也不改写 `SKILL.md` 以外任何引用该技能名称的地方。
- 在 DSH `0.4.0-rc.1` / Windows / Node 26 上实测；`0.3.x` 及更早不兼容（见上节）。
- 技能管理页在操作后自动重新读取列表，不需要手动刷新；`/` 菜单会自动更新（靠
  `plugin-manager/changed` 事件）。

## Windows 链接处理的几个坑

以下几点都是实测踩出来的，Windows 上写同类工具要注意：

1. `lstat().isSymbolicLink()` 对 **Node 自己创建的 junction 返回 `false`**，只有外部工具创建的才返回 `true`。只靠它判断会漏掉一类链接，所以本实现同时检查 lstat 和 `readdir` 的 dirent。
2. 删除**目录型 junction 必须用 `rmdirSync`**：`unlinkSync` 报 EPERM，而 `rmSync(recursive: true)` 会顺着链接把**目标目录的内容**删掉。这正是本插件对链接型技能一律拒绝删除的原因。
3. 同理，移动/复制用到的临时目录清理**不走 `rmSync(recursive)`**，而是自己逐层遍历、遇到链接只解除链接不下降——否则一个技能目录里藏着的 junction 就足以毁掉别的工具的安装目录。
4. **路径包含判断要用 `realpathSync.native`**：它的 JS 版本（`realpathSync`）在 Windows 上不会解析 junction，会漏掉"中间一层是链接、路径字面仍在根目录内"的越界写法；`sync` 版本对不存在的路径抛 ENOENT，仍可沿最近存在的祖先解析。

## 版本记录

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

MIT，见 [LICENSE](LICENSE)。设计参考了 tuogusa/dsh-skill-manager，但非 fork，详见 LICENSE 中的归属说明。

