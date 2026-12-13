# dsh-owned-skills

在 DSH 网页版的 **设置 → 技能管理** 里，管理 DeepSeek Harness **自己**的技能。

![技能管理界面](docs/owned-skills-settings.png)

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
| 项目级 | `<工作区>/.dsh/skills`（DSH 里登记的每个工作区） |

**不检测**：`~/.agents/skills`、`<项目>/.agents/skills`、随发行版内置的技能，以及 Codex / Claude 等其他 AI 工具的技能目录。

## 能做什么

- **看**：名称、描述、来源级别、完整路径、大小、文件数、是否可被模型调用、当前启用状态。
- **禁用（归档）**：把技能目录里的 `SKILL.md` 改名为 `SKILL.md.disabled`。目录和附带资源留在原处，DSH 的文件监听会热生效，模型目录和 `/` 菜单里立刻消失。随时可以「启用」改回来。
- **删除**：整个技能目录移入同根同级的 `.dsh-owned-skills-trash` 回收目录，本次运行内可以「恢复」或「彻底删除」。宿主重启后回收目录被清理，等于删除已确认。
- **链接型技能**：如果技能目录是 junction / 符号链接（例如 `ego-browser` 这类由外部工具装进来的），**禁用和删除按钮都置灰**。禁用会改名到链接目标本体；删除更危险——回收站的彻底删除是递归删除，会顺着链接把目标目录整个删掉。这类技能请在安装它的工具里处理。宿主侧同样会拒绝，不是只靠界面置灰。

## 安装

## 从 GitHub 安装

```
dsh plugin --profile web add github:Artchen520/dsh-owned-skills
```

或安装本地目录：

```
dsh plugin --profile web add <本目录>
```

安装后重启 DSH，打开 **设置 → 技能管理**。

移除：

```
dsh plugin --profile web remove dsh-owned-skills
```

## 安全边界

- 所有写操作只允许发生在上面两个根目录内，越界一律拒绝（`protected-path`）。
- 链接型技能一律拒绝禁用和删除（`linked-skill`）。删除的彻底清理是递归删除，顺着 junction / 符号链接会毁掉链接目标，所以宁可整类拒绝，也不提供「删链接但不清回收站」的半套方案；`purgeTrash` 另有一层防御，万一回收站里存在历史遗留的链接条目，只解除链接、绝不递归删除。
- **HTTP 路由先过 DSH 宿主的准入层**：每个请求进入处理器前调用
  `ctx.connection.requestRejection(request)`，只放行携带存活认证 Peer 的请求；宿主回 401 / 403 就原样回给调用方。宿主没有该服务时 **所有路由一律 403**（fail-closed），不退回按地址放行。
- 回环地址校验（127.0.0.1 / ::1）保留为第二道防线。它只证明请求来自本机，不证明是谁发的——浏览器里任意网页都能访问 `127.0.0.1`，`text/plain` 的 POST 还是 CORS 简单请求、不触发预检，所以这道不能当访问边界用。
- 不做任何网络访问，不读取技能正文以外的文件，不保存任何凭据。

## 开发

```
npm run check   # 三个文件的语法检查
npm test        # 托管根逻辑的往返测试 + HTTP 准入判定测试
```

## 限制

- 只支持 DSH 自己的两个目录，这是刻意的范围。
- 回收站只在本次宿主运行内有效，重启即清空。
- 禁用依赖 `dsh-skill-filesystem` 只认 `SKILL.md` 的约定；若未来 DSH 改变技能发现规则，需要同步调整。
- 只在 DSH `0.2.2-rc.5` / Windows / Node 26 上实测过，其他版本未验证。
- 技能管理页在操作后需要点一次「刷新」；但 `/` 菜单会自动更新（靠 `plugin-manager/changed` 事件）。

## Windows 链接处理的两个坑

这两个都是实测踩出来的，Windows 上写同类工具要注意：

1. `lstat().isSymbolicLink()` 对 **Node 自己创建的 junction 返回 `false`**，只有外部工具创建的才返回 `true`。只靠它判断会漏掉一类链接，所以本实现同时检查 lstat 和 `readdir` 的 dirent。
2. 删除**目录型 junction 必须用 `rmdirSync`**：`unlinkSync` 报 EPERM，而 `rmSync(recursive: true)` 会顺着链接把**目标目录的内容**删掉。这正是本插件对链接型技能一律拒绝删除的原因。

## 版本记录

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

MIT，见 [LICENSE](LICENSE)。设计参考了 tuogusa/dsh-skill-manager，但非 fork，详见 LICENSE 中的归属说明。
