# Changelog

本项目的所有重要变更都记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

暂无。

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

[Unreleased]: https://github.com/Artchen520/dsh-owned-skills/compare/v2.0.1...HEAD
[2.0.1]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.0.1
[2.0.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v2.0.0
[1.0.0]: https://github.com/Artchen520/dsh-owned-skills/releases/tag/v1.0.0
