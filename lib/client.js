// dsh-owned-skills — 浏览器侧。
//
// 技能管理有两个入口，用户在「插件 → dsh-owned-skills」里选择显示哪些：
//   · 设置页（settings.section）
//   · 左侧栏面板（sidebar.panellist + main）
// 两者至少保留一个，所以「插件」页里的那份配置永远存在，是改回来的通道。
//
// 偏好项读自宿主插件自己的 Config（命名空间为宿主的 loader 行 id
// `owned-skills`），字段全是 volatile：在「插件」页翻一下，运行中的宿主插件
// 就地更新，浏览器这侧的 configForms 镜像随即推送新值，下面的 sync() 重新
// 注册槽位——不重启、不刷新页面。
window.__ModuleLoader__.load({
  id: 'dsh-owned-skills',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const mod = { exports: {} }

    const API = '/api/owned-skills'

    /** 宿主 loader 行的 id，同时也是设置的命名空间。 */
    const SETTINGS_NAMESPACE = 'owned-skills'
    /** 包名，同时也是 plugins.bundle.config 的 key。 */
    const BUNDLE_NAME = 'dsh-owned-skills'
    /** 设置页分区、左侧栏图标、主区面板共用的 id。 */
    const PANEL_ID = 'owned-skills'

    const STRINGS = {
      zh: {
        nav: '技能管理',
        title: '技能管理',
        intro: 'DSH 技能的管理与自进化',
        tabSkills: '技能',
        tabTrash: '回收站',
        search: '搜索技能',
        refresh: '刷新',
        loading: '正在读取技能…',
        failed: '读取失败',
        retry: '重试',
        empty: '这两个目录里还没有技能。',
        emptySearch: '没有匹配的技能。',
        emptyTrash: '回收站里没有内容。',
        scopeUser: '用户',
        scopeProject: '项目',
        modeLabel: '调用方式',
        modeOff: '关闭',
        modeManual: '仅手动调用',
        modeAuto: '仅自动调用',
        modeBoth: '手动和自动',
        modeOffHint: '把 SKILL.md 改名为 SKILL.md.disabled，文件保留在原处。',
        modeManualHint: '只有 / 菜单能调用，模型看不到它。',
        modeAutoHint: '模型会自动调用，/ 菜单里不显示。',
        modeBothHint: '模型会自动调用，也可以在 / 菜单里手动调用。',
        modeChanged: (name, mode) => `「${name}」已改为${mode}`,
        modeReadonly: '链接安装的技能，调用方式请在安装它的工具里修改。',
        enable: '启用',
        off: '已关闭',
        linked: '链接',
        linkedReadonly: '只读',
        copyPath: '复制路径',
        copied: '已复制路径',
        moveToTrash: '删除',
        restore: '恢复',
        purge: '彻底删除',
        docLoading: '正在读取 SKILL.md…',
        docFailed: 'SKILL.md 读取失败',
        docTruncated: '内容过长，以下为前 40 万字符。',
        pickOne: '从左侧选择一个技能',
        pickOneHint: '这里会显示它的说明与 SKILL.md 正文。',
        trashEmptyDetail: '从左侧选择一条已删除的技能。',
        confirmDisable: (name) => `关闭「${name}」？从技能列表和 / 菜单里消失，但文件保留。`,
        confirmDelete: (name) => `删除「${name}」？会移入本会话回收站，可以恢复。`,
        confirmPurge: (name) => `彻底删除「${name}」？此操作不可撤销。`,
        confirmRestore: (name) => `恢复「${name}」？`,
        scopeLabel: '生效范围',
        scopeGlobal: '全局',
        scopeProjectName: (title) => `项目「${title}」`,
        scopeFilterAll: '全部项目',
        scopeFilterUser: '仅全局',
        scopeFilterProject: (title) => `仅项目「${title}」`,
        scopeFilterLabel: '按范围查看',
        scopeMissing: '项目目录已不存在',
        transferMove: '移动到…',
        transferCopy: '复制到…',
        transferTitle: (kind, name) => `${kind}「${name}」`,
        transferKind: '操作方式',
        transferTarget: '目标位置',
        transferHere: '当前位置',
        transferConfirmMove: (name, from, to) => `把「${name}」从「${from}」移动到「${to}」？原位置将不再保留，技能的全部文件一起移动。`,
        transferConfirmCopy: (name, from, to) => `把「${name}」从「${from}」复制到「${to}」？原位置保留，目标位置会增加一份独立副本。`,
        transferDone: (kind, name, to) => `已${kind}「${name}」到「${to}」`,
        transferSame: '已经在这个位置',
        targetExistsTitle: (name) => `目标位置已有同名技能「${name}」`,
        targetExistsHint: '为了不覆盖任何一份技能，请先删除目标位置的同名技能，再回到这里操作。',
        targetExistsOpen: '查看那份同名技能',
        transferCancel: '取消',
        transferDo: '确定',
        move: '移动',
        copy: '复制',
        deleted: (name) => `已删除（可恢复）：${name}`,
        restored: (name) => `已恢复：${name}`,
        purged: (name) => `已彻底删除：${name}`,
        actionFailed: '操作失败',
        total: (n) => `共 ${n} 个技能`,
        trashTitle: '本次运行可恢复',
        deletedAt: (time) => `删除于 ${time}`,
        disableHint: '禁用会把 SKILL.md 改名为 SKILL.md.disabled，文件保留在原处。',
        linkedHint: '链接安装的技能：文件和禁用/删除都可能影响链接目标本体，请在安装它的那个工具里处理。',
        deleteHint: '删除会先移入本会话回收站，重启前都可以恢复。',
        files: '个文件',
        surfacesTitle: '打开方式',
        surfacesIntro: '选择技能管理出现在哪里。两个入口至少保留一个。',
        surfaceSettings: '显示在设置页',
        surfaceSettingsHint: '设置 → 技能管理。',
        surfaceSidebar: '显示在左侧栏',
        surfaceSidebarHint: '左侧栏导航项，点开后在中间主区显示。',
        lastSurface: '这是最后一个入口，想关掉它请先打开另一个。',
        saveFailed: '没有保存成功，值已还原。',
        configUnavailable: '宿主当前没有提供这个插件的配置，打开方式暂时改不了。',
        configReadOnly: '本部署的设置为只读。',
        configDefault: '当前按默认值：两个入口都显示。',
      },
      en: {
        nav: 'Skills',
        title: 'Skill manager',
        intro: 'Manage the skills DeepSeek Harness owns, and keep them current',
        tabSkills: 'Skills',
        tabTrash: 'Trash',
        search: 'Search skills',
        refresh: 'Refresh',
        loading: 'Loading skills…',
        failed: 'Could not load skills',
        retry: 'Retry',
        empty: 'No skills in these directories yet.',
        emptySearch: 'No matching skills.',
        emptyTrash: 'The trash is empty.',
        scopeUser: 'User',
        scopeProject: 'Project',
        modeLabel: 'How it is invoked',
        modeOff: 'Off',
        modeManual: 'Manual only',
        modeAuto: 'Model only',
        modeBoth: 'Model and manual',
        modeOffHint: 'Renames SKILL.md to SKILL.md.disabled; the files stay in place.',
        modeManualHint: 'Only the / menu can invoke it; the model never sees it.',
        modeAutoHint: 'The model invokes it; it is not listed in the / menu.',
        modeBothHint: 'The model invokes it, and the / menu can too.',
        modeChanged: (name, mode) => `${name} is now ${mode}`,
        modeReadonly: 'This skill is a link; change its invocation mode in the tool that installed it.',
        enable: 'Enable',
        off: 'Off',
        linked: 'Linked',
        linkedReadonly: 'Read-only',
        copyPath: 'Copy path',
        copied: 'Path copied',
        moveToTrash: 'Delete',
        restore: 'Restore',
        purge: 'Delete permanently',
        docLoading: 'Reading SKILL.md…',
        docFailed: 'Could not read SKILL.md',
        docTruncated: 'Very long document; showing the first 400,000 characters.',
        pickOne: 'Pick a skill on the left',
        pickOneHint: 'Its description and SKILL.md text appear here.',
        trashEmptyDetail: 'Pick a deleted skill on the left.',
        confirmDisable: (name) => `Disable "${name}"? It disappears from the catalog and the / menu, but its files stay.`,
        confirmDelete: (name) => `Delete "${name}"? It moves to this run's trash and can be restored.`,
        confirmPurge: (name) => `Permanently delete "${name}"? This cannot be undone.`,
        confirmRestore: (name) => `Restore "${name}"?`,
        scopeLabel: 'Applies to',
        scopeGlobal: 'Global',
        scopeProjectName: (title) => `Project "${title}"`,
        scopeFilterAll: 'All projects',
        scopeFilterUser: 'Global only',
        scopeFilterProject: (title) => `Project "${title}" only`,
        scopeFilterLabel: 'Browse by scope',
        scopeMissing: 'Project directory is gone',
        transferMove: 'Move to…',
        transferCopy: 'Copy to…',
        transferTitle: (kind, name) => `${kind} "${name}"`,
        transferKind: 'Action',
        transferTarget: 'Destination',
        transferHere: 'Current location',
        transferConfirmMove: (name, from, to) => `Move "${name}" from ${from} to ${to}? Nothing is left at the old location; every file moves with it.`,
        transferConfirmCopy: (name, from, to) => `Copy "${name}" from ${from} to ${to}? The old location stays and the destination gets an independent copy.`,
        transferDone: (kind, name, to) => `${kind} "${name}" to ${to}`,
        transferSame: 'It is already there',
        targetExistsTitle: (name) => `The destination already holds a skill named "${name}"`,
        targetExistsHint: 'Nothing is overwritten here. Delete the skill at the destination first, then come back.',
        targetExistsOpen: 'Show that skill',
        transferCancel: 'Cancel',
        transferDo: 'OK',
        move: 'Move',
        copy: 'Copy',
        deleted: (name) => `Deleted (restorable): ${name}`,
        restored: (name) => `Restored: ${name}`,
        purged: (name) => `Permanently deleted: ${name}`,
        actionFailed: 'Action failed',
        total: (n) => `${n} skill${n === 1 ? '' : 's'}`,
        trashTitle: 'Restorable this run',
        deletedAt: (time) => `Deleted ${time}`,
        disableHint: 'Disabling renames SKILL.md to SKILL.md.disabled. Files stay in place.',
        linkedHint: 'Linked skill: its files, disabling, and deleting could affect the link target. Manage it in the tool that installed it.',
        deleteHint: 'Deleting moves the skill to this run\'s trash; it can be restored until the host restarts.',
        files: 'files',
        surfacesTitle: 'Where it opens',
        surfacesIntro: 'Choose where the skill manager appears. At least one entry must stay on.',
        surfaceSettings: 'Show as a Settings page',
        surfaceSettingsHint: 'Settings → Skills.',
        surfaceSidebar: 'Show in the left sidebar',
        surfaceSidebarHint: 'A sidebar row that opens the page in the main column.',
        lastSurface: 'This is the last entry. Turn the other one on first.',
        saveFailed: 'The change was not saved; the value is back to what it was.',
        configUnavailable: 'The host does not currently publish this plugin\'s configuration, so these choices cannot be changed right now.',
        configReadOnly: 'This deployment stores settings read-only.',
        configDefault: 'Using defaults: both entries are shown.',
      },
    }

    const locale = typeof navigator !== 'undefined' && /^zh\b/u.test(navigator.language ?? '') ? 'zh' : 'en'
    const dict = STRINGS[locale]
    const t = (key, ...args) => {
      const value = dict[key] ?? key
      return typeof value === 'function' ? value(...args) : value
    }

    const CSS = `
/*
 * .skh-root is the main panel's query container. Its width has nothing to do
 * with the window: the same markup can sit in a narrow split column or fill a
 * ~1400px main column. A viewport media query cannot express that, which is
 * how a fixed 300px list pane once squeezed the detail column to ten pixels —
 * one character per line — while the window was 1200px wide.
 *
 * The Settings section opts out of that adaptive layout: it always stacks the
 * list above the detail (.skh-root-settings below). Only .skh-root-panel
 * descendants take part in the container queries at the end of this sheet.
 */
.skh-root { display: flex; flex-direction: column; min-height: 0; color: var(--dsw-alias-label-primary); container: skh-root / inline-size; }
.skh-root-panel { height: 100%; }
.skh-view { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.skh-page { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
.skh-page-inner { display: flex; flex-direction: column; flex: 1; min-height: 0; height: 100%; }
.skh-head { display: flex; flex-direction: column; gap: 4px; padding: 22px 24px 0; }
[data-platform=darwin] .skh-head { padding-top: calc(22px + var(--dsh-frame-top-clearance, 0px)); }
.skh-title-page { font-size: 20px; line-height: 28px; font-weight: 500; margin: 0; }
.skh-title-section { font-size: 16px; line-height: 24px; font-weight: 600; margin: 0; }
.skh-sub { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); margin: 0; }
.skh-tabs { display: flex; align-items: flex-end; gap: 22px; border-bottom: .5px solid var(--dsw-alias-border-l2); padding: 14px 24px 0; flex: none; }
.skh-tab { position: relative; background: none; border: 0; padding: 7px 1px 9px; font: inherit; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); cursor: pointer; }
.skh-tab:hover { color: var(--dsw-alias-label-primary); }
.skh-tab[data-active=true] { color: var(--dsw-alias-label-primary); }
.skh-tab[data-active=true]:after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--dsw-alias-label-primary); }
.skh-tab:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; border-radius: 2px; }
.skh-body { display: flex; flex: 1; min-height: 0; }
.skh-pane-list { flex: none; width: 300px; min-width: 220px; display: flex; flex-direction: column; min-height: 0; border-right: .5px solid var(--dsw-alias-border-l2); }
.skh-list-head { padding: 14px 16px 6px; display: flex; flex-direction: column; gap: 6px; flex: none; }
.skh-list-row { display: flex; gap: 8px; align-items: center; }
.skh-search { flex: 1; min-width: 0; box-sizing: border-box; font: inherit; font-size: 13px; line-height: 20px; padding: 7px 10px 7px 30px; border-radius: var(--dsw-radius-md); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.skh-search::placeholder { color: var(--dsw-alias-label-tertiary); }
.skh-search:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.skh-search-wrap { position: relative; flex: 1; min-width: 0; }
.skh-search-icon { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--dsw-alias-label-tertiary); pointer-events: none; display: flex; }
.skh-list-scroll { flex: 1; min-height: 0; overflow: auto; padding: 6px 12px 16px; }
.skh-group { margin-bottom: 10px; }
.skh-group-head { display: flex; align-items: center; gap: 6px; padding: 6px 4px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.skh-group-path { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 60%; }
.skh-group-count { font-size: 11px; color: var(--dsw-alias-label-tertiary); flex: none; }
.skh-item { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; border: 1px solid transparent; border-radius: var(--dsw-radius-md); padding: 6px 8px; }
.skh-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.skh-item[data-selected=true] { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.skh-item-hit { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; background: none; border: 0; padding: 2px 0; font: inherit; color: inherit; text-align: left; cursor: pointer; border-radius: var(--dsw-radius-sm); }
.skh-item-hit:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; }
.skh-avatar { flex: none; width: 26px; height: 26px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; text-transform: uppercase; }
.skh-avatar-off { opacity: .55; }
.skh-item-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.skh-item-line { display: flex; align-items: center; gap: 5px; min-width: 0; }
.skh-item-name { font-size: 13px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skh-item-name-off { color: var(--dsw-alias-label-tertiary); }
.skh-item-desc { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skh-chip { font-size: 10px; line-height: 15px; padding: 0 5px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-tertiary); flex: none; white-space: nowrap; }
.skh-switch { flex: none; width: 34px; height: 20px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); padding: 0; cursor: pointer; position: relative; transition: background .15s, border-color .15s; }
.skh-switch-on { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.skh-switch:disabled { opacity: .4; cursor: default; }
.skh-switch:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; }
.skh-switch-knob { position: absolute; top: 50%; left: 2px; transform: translateY(-50%); width: 14px; height: 14px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: left .15s; }
.skh-switch-on .skh-switch-knob { left: 16px; background: var(--dsw-alias-label-primary-foreground); }
.skh-mode { flex: none; font: inherit; font-size: 11px; line-height: 16px; padding: 2px 20px 2px 7px; max-width: 116px; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l2); background-color: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6.5 8 10.5 12 6.5' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 6px center; }
.skh-mode:hover:not(:disabled) { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.skh-mode:disabled { opacity: .5; cursor: default; }
.skh-mode:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; }
.skh-mode-off { color: var(--dsw-alias-label-tertiary); border-style: dashed; }
.skh-mode option { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.skh-scope-filter { width: 100%; min-width: 0; font: inherit; font-size: 11px; line-height: 16px; padding: 5px 22px 5px 8px; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l2); background-color: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; appearance: none; text-overflow: ellipsis;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6.5 8 10.5 12 6.5' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 6px center; }
.skh-scope-filter:hover { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.skh-scope-filter option { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.skh-transfer-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, .32); display: flex; align-items: center; justify-content: center; padding: 24px; z-index: 40; }
.skh-transfer { width: min(420px, 100%); display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); box-shadow: 0 12px 40px rgba(0, 0, 0, .28); color: var(--dsw-alias-label-primary); }
.skh-transfer-title { font-size: 14px; line-height: 22px; font-weight: 600; margin: 0; }
.skh-transfer-body { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); margin: 0; }
.skh-transfer-row { display: flex; flex-direction: column; gap: 4px; }
.skh-transfer-label { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.skh-transfer select { font: inherit; font-size: 13px; line-height: 20px; padding: 6px 10px; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.skh-transfer-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 2px; }
.skh-transfer-kind { display: flex; gap: 6px; }
.skh-transfer-kind .skh-btn[data-active=true] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.skh-more { flex: none; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; padding: 0; font: inherit; font-size: 14px; line-height: 1; border-radius: var(--dsw-radius-sm); border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }
.skh-more:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.skh-more:disabled { opacity: .35; cursor: default; }
.skh-more:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; }
.skh-transfer-error { border: 1px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-md); padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.skh-transfer-error-title { font-size: 12px; line-height: 18px; font-weight: 600; margin: 0; color: var(--dsw-alias-state-error-primary); }
.skh-detail { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.skh-detail-scroll { flex: 1; min-height: 0; overflow: auto; padding: 22px 28px 48px; }
.skh-detail-head { display: flex; align-items: flex-start; gap: 12px; }
.skh-detail-title-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.skh-detail-title { font-size: 16px; line-height: 24px; font-weight: 600; margin: 0; overflow-wrap: anywhere; }
.skh-detail-desc { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); margin: 0; }
.skh-detail-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.skh-btn { font: inherit; font-size: 12px; line-height: 20px; padding: 5px 12px; border-radius: var(--dsw-radius-md); cursor: pointer; flex: none; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.skh-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.skh-btn:disabled { opacity: .45; cursor: default; }
.skh-btn:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 2px; }
.skh-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.skh-btn-danger { border-color: transparent; color: var(--dsw-alias-state-error-primary); }
.skh-btn-danger:hover:not(:disabled) { border-color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); }
.skh-meta { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); margin: 8px 0 0; overflow-wrap: anywhere; }
.skh-mode-row { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
.skh-divider { height: 0; border: 0; border-top: .5px solid var(--dsw-alias-border-l1); margin: 18px 0 0; }
.skh-notice { font-size: 12px; line-height: 18px; margin: 10px 0 0; color: var(--dsw-alias-label-secondary); }
.skh-notice-error { color: var(--dsw-alias-state-error-primary); }
.skh-muted { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); margin: 0; }
/*
 * An empty detail pane is a flex child of .skh-body, not a block: without
 * flex-grow it shrank to its own text width and sat against the left edge of
 * the detail area. border-box keeps the 24px padding from adding to height:100%
 * (which pushed the prompt below the pane's true vertical center).
 */
.skh-empty { display: flex; flex-direction: column; flex: 1 1 auto; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; min-width: 0; height: 100%; padding: 24px; text-align: center; }
.skh-empty-title { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); margin: 0; }
.skh-empty-hint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); margin: 0; }
.skh-doc { font-size: 13px; line-height: 1.75; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.skh-doc p { margin: 0 0 12px; }
.skh-doc h1 { font-size: 17px; line-height: 26px; font-weight: 600; margin: 22px 0 10px; }
.skh-doc h2 { font-size: 15px; line-height: 24px; font-weight: 600; margin: 20px 0 9px; }
.skh-doc h3 { font-size: 14px; line-height: 22px; font-weight: 600; margin: 18px 0 8px; }
.skh-doc h4 { font-size: 13px; line-height: 20px; font-weight: 600; margin: 16px 0 7px; }
.skh-doc ul, .skh-doc ol { margin: 0 0 12px; padding-left: 22px; }
.skh-doc li { margin: 0 0 5px; }
.skh-doc li > p { margin: 0; }
.skh-doc code { font-family: var(--dsw-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 12px; padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-3); }
.skh-doc pre { margin: 0 0 12px; padding: 10px 12px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); overflow: auto; }
.skh-doc pre code { background: none; padding: 0; font-size: 12px; line-height: 18px; }
.skh-doc blockquote { margin: 0 0 12px; padding: 2px 0 2px 12px; border-left: 2px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.skh-doc hr { border: 0; border-top: .5px solid var(--dsw-alias-border-l2); margin: 18px 0; }
.skh-doc strong { font-weight: 600; }
.skh-doc table { border-collapse: collapse; margin: 0 0 12px; font-size: 12px; }
.skh-doc th, .skh-doc td { border: 1px solid var(--dsw-alias-border-l2); padding: 5px 9px; text-align: left; }
.skh-doc th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.skh-surfaces { display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); padding: 14px 16px; background: var(--dsw-alias-bg-layer-1); }
.skh-surface { display: flex; align-items: flex-start; gap: 10px; }
.skh-surface-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.skh-surface-label { font-size: 13px; font-weight: 500; }
.skh-surface-label-off { color: var(--dsw-alias-label-tertiary); }
.skh-surface-hint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.skh-check { width: 16px; height: 16px; margin: 2px 0 0; flex: none; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.skh-check:disabled { cursor: default; opacity: .45; }
.skh-check:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }

/*
 * The Settings section is always stacked, at every dialog width. Letting it
 * flip to two columns above 560px produced a cramped list with the refresh
 * button clipped and an empty detail pane beside it. Stacking keeps the
 * full-width controls of the narrow layout as the dialog grows; the dialog
 * itself owns the page scrollbar, so the detail pane stays unclipped.
 */
.skh-root-settings .skh-head,
.skh-root-settings .skh-tabs { padding-inline: 16px; }
.skh-root-settings .skh-tabs { gap: 18px; }
.skh-root-settings .skh-body { flex-direction: column; flex: none; }
.skh-root-settings .skh-pane-list {
  width: auto;
  min-width: 0;
  max-height: 268px;
  border-right: 0;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.skh-root-settings .skh-list-head { padding: 12px 12px 6px; }
.skh-root-settings .skh-list-scroll { padding: 6px 8px 12px; }
.skh-root-settings .skh-detail { flex: none; }
.skh-root-settings .skh-detail-scroll { overflow: visible; padding: 16px 16px 32px; }
.skh-root-settings .skh-detail-head { flex-direction: column; align-items: stretch; }
.skh-root-settings .skh-detail-actions { flex-wrap: wrap; }
.skh-root-settings .skh-doc { font-size: 12.5px; line-height: 1.7; }

/*
 * The sidebar main panel keeps its adaptive layout and needs real room for two
 * columns: the list alone is 240px, and a detail column under ~320px turns a
 * title into one character per line. These thresholds are on the panel's own
 * column, not the viewport.
 */
@container skh-root (width < 720px) {
  .skh-root-panel .skh-pane-list { width: 240px; min-width: 200px; }
  .skh-root-panel .skh-detail-scroll { padding: 18px 20px 40px; }
}

/* Too narrow for two columns: the main panel also stacks list above detail. */
@container skh-root (width < 560px) {
  .skh-root-panel .skh-head, .skh-root-panel .skh-tabs { padding-inline: 16px; }
  .skh-root-panel .skh-tabs { gap: 18px; }
  .skh-root-panel .skh-body { flex-direction: column; flex: none; }
  .skh-root-panel .skh-pane-list {
    width: auto;
    min-width: 0;
    max-height: 268px;
    border-right: 0;
    border-bottom: .5px solid var(--dsw-alias-border-l2);
  }
  .skh-root-panel .skh-list-head { padding: 12px 12px 6px; }
  .skh-root-panel .skh-list-scroll { padding: 6px 8px 12px; }
  /*
   * The detail keeps its natural height so the surface that owns the scrollbar
   * — the main column — scrolls the whole page instead of trapping it inside
   * a pane.
   */
  .skh-root-panel .skh-detail { flex: none; }
  .skh-root-panel .skh-detail-scroll { overflow: visible; padding: 16px 16px 32px; }
  .skh-root-panel .skh-detail-head { flex-direction: column; align-items: stretch; }
  .skh-root-panel .skh-detail-actions { flex-wrap: wrap; }
  .skh-root-panel .skh-doc { font-size: 12.5px; line-height: 1.7; }
}
`

    const CSS_TAG_ID = BUNDLE_NAME + '/client.css'

    /**
     * Install or refresh this plugin's stylesheet.
     *
     * Re-running this must not leave an older copy in place: a hot replacement
     * ships new JavaScript while the previous `<style>` element survives, so
     * rules added by the newer build would simply never exist. Comparing the
     * text and replacing on a mismatch makes a reload of this module enough.
     *
     * `data-plugin` is what the host's module loader scans when it unloads a
     * package, so marking the element lets that teardown remove our styles too
     * rather than leaving them behind for the next instance.
     */
    function ensureCss() {
      if (typeof document === 'undefined') return
      let style = document.getElementById('skh-style')
      if (style !== null && style.textContent === CSS) return
      if (style === null) {
        style = document.createElement('style')
        style.id = 'skh-style'
        document.head.appendChild(style)
      }
      style.dataset.plugin = BUNDLE_NAME
      style.dataset.pluginCss = CSS_TAG_ID
      style.textContent = CSS
    }

    function formatSize(bytes) {
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    }

    /** 一个最小的可订阅 store：Harness 的 client-store 包不允许被 require。 */
    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get: () => state,
        set: (next) => {
          if (next === state) return
          state = next
          for (const listener of [...listeners]) listener()
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store) {
      const [, bump] = React.useReducer((n) => n + 1, 0)
      React.useEffect(() => store.subscribe(bump), [store])
      return store.get()
    }

    async function call(path, body) {
      const init = body === undefined
        ? { method: 'GET' }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      const response = await fetch(API + path, init)
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok) {
        const error = new Error((payload && payload.error) || `HTTP ${response.status}`)
        error.code = payload && payload.error
        throw error
      }
      return payload
    }

    /** 读一份已校验的配置值；字段缺失时回落到默认值。 */
    function readPreferences(value) {
      const read = (name) => (typeof value?.[name] === 'boolean' ? value[name] : true)
      const preferences = { showInSettings: read('showInSettings'), showInSidebar: read('showInSidebar') }
      if (!preferences.showInSettings && !preferences.showInSidebar) preferences.showInSettings = true
      return preferences
    }

    /**
     * 宿主「插件 → dsh-owned-skills」页里的配置表单。
     *
     * 走的是宿主自己的 configForms 服务：它把设置命名空间镜像到浏览器，
     * 宿主那边一写入，这边 subscribe 就收到。这样侧栏/设置页的显隐和这个
     * 表单永远读同一份状态，不需要另开 HTTP 通道。
     */
    function SurfacesForm({ store }) {
      const state = useStore(store)
      const { preferences, status, pending, error, writable } = state
      const ready = status === 'ready'
      const disabledAll = !ready || !writable || pending !== null

      const canTurnOff = (name) => {
        const other = name === 'showInSettings' ? 'showInSidebar' : 'showInSettings'
        return !preferences[other]
      }

      const row = (name, labelKey, hintKey) => {
        const on = preferences[name]
        // Turning off the last entry locks the user out of this plugin entirely,
        // so that one action is refused here rather than discovered later.
        const blocked = on && canTurnOff(name)
        const disabled = disabledAll || blocked
        return h('div', { key: name, className: 'skh-surface' },
          h('input', {
            className: 'skh-check',
            type: 'checkbox',
            id: `skh-surface-${name}`,
            checked: on,
            disabled,
            title: blocked ? t('lastSurface') : undefined,
            'aria-describedby': `skh-surface-${name}-hint`,
            onChange: () => { store.save(name, !on) },
          }),
          h('div', { className: 'skh-surface-body' },
            h('label', {
              className: `skh-surface-label${on ? '' : ' skh-surface-label-off'}`,
              htmlFor: `skh-surface-${name}`,
            }, t(labelKey)),
            h('span', { className: 'skh-surface-hint', id: `skh-surface-${name}-hint` },
              blocked ? t('lastSurface') : t(hintKey)),
          ),
        )
      }

      let note = null
      let noteIsError = true
      if (status === 'unavailable') note = t('configUnavailable')
      else if (status === 'readonly') note = t('configReadOnly')
      else if (status === 'default') { note = t('configDefault'); noteIsError = false }
      else if (error !== null) note = error

      return h('section', { className: 'skh-surfaces' },
        h('div', { className: 'skh-head' },
          h('h3', { className: 'skh-title-section' }, t('surfacesTitle')),
          h('p', { className: 'skh-sub' }, t('surfacesIntro')),
        ),
        row('showInSettings', 'surfaceSettings', 'surfaceSettingsHint'),
        row('showInSidebar', 'surfaceSidebar', 'surfaceSidebarHint'),
        note === null
          ? null
          : h('p', { className: `skh-notice${noteIsError ? ' skh-notice-error' : ''}` }, note),
      )
    }

    /** 行内格式：`code` 与 **粗体**。其余原样输出。 */
    function renderInline(text, keyPrefix) {
      const parts = String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/u).filter((part) => part !== '')
      return parts.map((part, index) => {
        const key = `${keyPrefix}-i${index}`
        if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
          return h('code', { key }, part.slice(1, -1))
        }
        if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
          return h('strong', { key }, part.slice(2, -2))
        }
        return part
      })
    }

    /**
     * 一个够用的 Markdown 渲染器：标题、列表、代码块、引用、表格、分隔线。
     *
     * 不引第三方库，也不解析 HTML —— SKILL.md 是本地文件，但插进页面的东西
     * 越少越好；无法识别的行按段落输出，最坏情况只是丢格式。
     */
    function renderMarkdown(source) {
      const lines = String(source).replace(/\r\n?/gu, '\n').split('\n')
      const blocks = []
      let index = 0
      let key = 0
      const nextKey = () => `b${key++}`

      const flushParagraph = (buffer) => {
        if (buffer.length === 0) return
        const text = buffer.join(' ').trim()
        if (text !== '') blocks.push(h('p', { key: nextKey() }, renderInline(text, nextKey())))
        buffer.length = 0
      }

      const paragraph = []
      while (index < lines.length) {
        const line = lines[index]

        // 代码块
        const fence = /^\s*(?:```|~~~)(.*)$/u.exec(line)
        if (fence !== null) {
          flushParagraph(paragraph)
          const body = []
          index += 1
          while (index < lines.length && !/^\s*(?:```|~~~)\s*$/u.test(lines[index])) {
            body.push(lines[index])
            index += 1
          }
          index += 1 // 收尾的围栏
          blocks.push(h('pre', { key: nextKey() }, h('code', null, body.join('\n'))))
          continue
        }

        // 分隔线
        if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/u.test(line)) {
          flushParagraph(paragraph)
          blocks.push(h('hr', { key: nextKey() }))
          index += 1
          continue
        }

        // 标题
        const heading = /^(#{1,6})\s+(.*)$/u.exec(line)
        if (heading !== null) {
          flushParagraph(paragraph)
          const level = Math.min(heading[1].length, 4)
          blocks.push(h(`h${level}`, { key: nextKey() }, renderInline(heading[2].trim(), nextKey())))
          index += 1
          continue
        }

        // 表格：连续的 | ... | 行
        if (/^\s*\|.*\|\s*$/u.test(line)) {
          flushParagraph(paragraph)
          const rows = []
          while (index < lines.length && /^\s*\|.*\|\s*$/u.test(lines[index])) {
            rows.push(lines[index].trim())
            index += 1
          }
          const cellsOf = (row) => row.replace(/^\||\|$/gu, '').split('|').map((cell) => cell.trim())
          const isDivider = (row) => cellsOf(row).every((cell) => /^:?-{2,}:?$/u.test(cell))
          const head = rows.length > 0 && !isDivider(rows[0]) ? cellsOf(rows[0]) : null
          const bodyRows = rows.slice(head === null ? 0 : 1).filter((row) => !isDivider(row))
          blocks.push(h('table', { key: nextKey() },
            head === null ? null : h('thead', null, h('tr', null,
              ...head.map((cell, i) => h('th', { key: `h${i}` }, renderInline(cell, `th${i}`))))),
            h('tbody', null, ...bodyRows.map((row, r) => h('tr', { key: `r${r}` },
              ...cellsOf(row).map((cell, c) => h('td', { key: `c${c}` }, renderInline(cell, `td${r}-${c}`)))))),
          ))
          continue
        }

        // 列表（含一层嵌套）
        if (/^\s*(?:[-*+]|\d+[.)])\s+/u.test(line)) {
          flushParagraph(paragraph)
          const ordered = /^\s*\d+[.)]\s+/u.test(line)
          const items = []
          while (index < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/u.test(lines[index])) {
            const text = lines[index].replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, '')
            items.push(h('li', { key: `li${index}` }, renderInline(text, `li${index}`)))
            index += 1
          }
          blocks.push(h(ordered ? 'ol' : 'ul', { key: nextKey() }, ...items))
          continue
        }

        // 引用
        if (/^\s*>\s?/u.test(line)) {
          flushParagraph(paragraph)
          const quoted = []
          while (index < lines.length && /^\s*>\s?/u.test(lines[index])) {
            quoted.push(lines[index].replace(/^\s*>\s?/u, ''))
            index += 1
          }
          blocks.push(h('blockquote', { key: nextKey() },
            h('p', null, renderInline(quoted.join(' ').trim(), nextKey()))))
          continue
        }

        if (line.trim() === '') {
          flushParagraph(paragraph)
          index += 1
          continue
        }

        paragraph.push(line.trim())
        index += 1
      }
      flushParagraph(paragraph)
      return blocks
    }

    /** 开关：宿主用 role="switch"，这里照同一套可访问性写。 */
    function Switch({ checked, disabled, label, onToggle }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        className: `skh-switch${checked ? ' skh-switch-on' : ''}`,
        disabled,
        onClick: (event) => {
          event.stopPropagation()
          onToggle()
        },
      }, h('span', { className: 'skh-switch-knob' }))
    }

    /** 四种调用方式，顺序即下拉里的顺序。 */
    const MODES = [
      { id: 'both', labelKey: 'modeBoth', hintKey: 'modeBothHint' },
      { id: 'auto', labelKey: 'modeAuto', hintKey: 'modeAutoHint' },
      { id: 'manual', labelKey: 'modeManual', hintKey: 'modeManualHint' },
      { id: 'off', labelKey: 'modeOff', hintKey: 'modeOffHint' },
    ]

    /**
     * 调用方式选择器。
     *
     * 用一个原生 `<select>` 而不是自绘菜单：键盘、触摸、屏幕阅读器都由浏览器
     * 负责，四选一这种场景没有理由自己重做一遍。`stopPropagation` 是为了点它
     * 不连带选中那一行。
     */
    function ModeSelect({ mode, disabled, name, onChange }) {
      return h('select', {
        className: `skh-mode${mode === 'off' ? ' skh-mode-off' : ''}`,
        value: mode,
        disabled,
        'aria-label': `${t('modeLabel')}: ${name}`,
        title: disabled ? t('modeReadonly') : t(MODES.find((item) => item.id === mode)?.hintKey ?? 'modeLabel'),
        onClick: (event) => { event.stopPropagation() },
        onChange: (event) => {
          event.stopPropagation()
          onChange(event.currentTarget.value)
        },
      }, ...MODES.map((item) => h('option', { key: item.id, value: item.id }, t(item.labelKey))))
    }

    function SearchIcon() {
      return h('svg', {
        width: 13,
        height: 13,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('circle', { cx: 6.75, cy: 6.75, r: 4.75, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M10.4 10.4 14 14', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    /**
     * Where one skill lives, in the words the list and the picker use.
     *
     * A root carries a `title` from the host; older hosts send only the
     * scope-wide `label`, so the fallback keeps naming something the user can
     * recognise instead of printing `undefined`.
     */
    function rootName(root) {
      if (root === null || root === undefined) return ''
      if (root.scope === 'user') return t('scopeGlobal')
      return t('scopeProjectName', root.title ?? root.label ?? t('scopeProject'))
    }

    /**
     * Move or copy a skill into another managed root.
     *
     * The same dialog serves both actions: the only differences are the title,
     * the verb in the confirmation, and the endpoint. A name that already
     * exists at the destination is refused by the host, and that refusal is
     * rendered here as an instruction to delete that skill first — this dialog
     * never deletes anything itself.
     */
    function TransferDialog({
      kind, skill, roots, busy, conflict, onKind, onCancel, onConfirm, onOpenConflict,
    }) {
      const dialogRef = React.useRef(null)
      const onCancelRef = React.useRef(onCancel)
      onCancelRef.current = onCancel
      // Escape closes the dialog, and focus moves inside it when it opens, then
      // returns to whatever had focus before.
      React.useEffect(() => {
        const previous = typeof document !== 'undefined' ? document.activeElement : null
        const dialog = dialogRef.current
        if (dialog !== null && typeof dialog.focus === 'function') dialog.focus()
        if (typeof document === 'undefined') return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onCancelRef.current()
            return
          }
          // Keep Tab inside the modal: focus leaving the dialog would land on
          // the page behind the backdrop, which is inert while it is open.
          if (event.key === 'Tab' && dialog !== null) {
            const items = Array.from(dialog.querySelectorAll(
              'button:not([disabled]), select:not([disabled]), input:not([disabled]), '
                + '[href], [tabindex]:not([tabindex="-1"])',
            ))
            if (items.length === 0) return
            const first = items[0]
            const last = items[items.length - 1]
            const active = document.activeElement
            if (event.shiftKey) {
              if (active === first || active === dialog) {
                event.preventDefault()
                last.focus()
              }
            } else if (active === last) {
              event.preventDefault()
              first.focus()
            }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          if (previous !== null && typeof previous.focus === 'function') previous.focus()
        }
      }, [])
      // Anything except the root the skill is already in is a valid target;
      // picking the current one would be a no-op the host reports as
      // "already there".
      const options = roots.filter((root) => root.root !== skill.root)
      const selectable = (root) => root.exists !== false
      const current = roots.find((root) => root.root === skill.root) ?? null
      const first = options.find(selectable) ?? null
      const [choice, setChoice] = React.useState(first === null ? '' : first.root)
      const chosen = options.find((root) => root.root === choice) ?? null
      const verb = kind === 'move' ? t('move') : t('copy')

      const confirm = () => {
        if (chosen === null || !selectable(chosen)) return
        const target = chosen.scope === 'user'
          ? { scope: 'user' }
          : { scope: 'project', workspaceId: chosen.workspaceId ?? undefined, root: chosen.root }
        onConfirm(target, chosen)
      }

      return h('div', {
        className: 'skh-transfer-backdrop',
        role: 'presentation',
        onClick: (event) => { if (event.target === event.currentTarget) onCancel() },
      },
        h('div', {
          className: 'skh-transfer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('transferTitle', verb, skill.name),
          tabIndex: -1,
          ref: dialogRef,
        },
          h('p', { className: 'skh-transfer-title' }, t('transferTitle', verb, skill.name)),
          h('div', { className: 'skh-transfer-row' },
            h('span', { className: 'skh-transfer-label' }, t('transferHere')),
            h('span', { className: 'skh-transfer-body' }, `${rootName(current)} · ${skill.root}`),
          ),
          // Move and copy differ only in whether the source survives, so the
          // dialog offers both rather than making the user close it and start
          // over when they picked the wrong verb.
          h('div', { className: 'skh-transfer-row' },
            h('span', { className: 'skh-transfer-label' }, t('transferKind')),
            h('div', { className: 'skh-transfer-kind' },
              ...['move', 'copy'].map((option) => h('button', {
                key: option,
                type: 'button',
                className: 'skh-btn',
                'data-active': kind === option ? 'true' : 'false',
                disabled: busy,
                onClick: () => onKind(option),
              }, option === 'move' ? t('move') : t('copy'))),
            ),
          ),
          options.length === 0
            ? h('p', { className: 'skh-transfer-body' }, t('transferSame'))
            : h('div', { className: 'skh-transfer-row' },
              h('label', { className: 'skh-transfer-label', htmlFor: 'skh-transfer-target' },
                t('transferTarget')),
              h('select', {
                id: 'skh-transfer-target',
                value: choice,
                disabled: busy,
                onChange: (event) => setChoice(event.currentTarget.value),
              }, ...options.map((root) => h('option', {
                key: root.root,
                value: root.root,
                disabled: !selectable(root),
              },
                `${rootName(root)}${root.exists === false ? ` — ${t('scopeMissing')}` : ''}`))),
            ),
          conflict === null || conflict === undefined
            ? h('p', { className: 'skh-transfer-body' },
              kind === 'move'
                ? t('transferConfirmMove', skill.name, rootName(current), rootName(chosen))
                : t('transferConfirmCopy', skill.name, rootName(current), rootName(chosen)))
            : h('div', { className: 'skh-transfer-error' },
              h('p', { className: 'skh-transfer-error-title' }, t('targetExistsTitle', skill.name)),
              h('p', { className: 'skh-transfer-body' }, t('targetExistsHint')),
              h('p', { className: 'skh-transfer-body' }, conflict.detail ?? ''),
              h('button', {
                type: 'button',
                className: 'skh-btn',
                onClick: () => onOpenConflict(conflict.detail),
              }, t('targetExistsOpen')),
            ),
          h('div', { className: 'skh-transfer-actions' },
            h('button', { type: 'button', className: 'skh-btn', onClick: onCancel }, t('transferCancel')),
            h('button', {
              type: 'button',
              className: 'skh-btn skh-btn-primary',
              disabled: busy || chosen === null || !selectable(chosen)
                || (conflict !== null && conflict !== undefined),
              onClick: confirm,
            }, busy ? '…' : verb),
          ),
        ),
      )
    }

    function EmptyState({ title, hint }) {
      return h('div', { className: 'skh-empty' },
        h('p', { className: 'skh-empty-title' }, title),
        hint === undefined || hint === null ? null : h('p', { className: 'skh-empty-hint' }, hint),
      )
    }

    function SkillsView({ heading = true }) {
      const [data, setData] = React.useState(null)
      const [trash, setTrash] = React.useState([])
      const [error, setError] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [noticeError, setNoticeError] = React.useState(false)
      const [busy, setBusy] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [tab, setTab] = React.useState('skills')
      const [selected, setSelected] = React.useState(null)
      const [selectedTrash, setSelectedTrash] = React.useState(null)
      const [doc, setDoc] = React.useState(null)
      const [docError, setDocError] = React.useState(null)
      // Which scope the list shows. Deliberately view state only: the choice
      // does not persist, so reopening the panel always starts from the full
      // catalog and a project filter cannot silently hide skills.
      const [scopeFilter, setScopeFilter] = React.useState('all')
      const [transfer, setTransfer] = React.useState(null)
      const [transferBusy, setTransferBusy] = React.useState(false)
      const [transferConflict, setTransferConflict] = React.useState(null)

      const refresh = React.useCallback(() => {
        setError(null)
        Promise.all([call('/list'), call('/trash')]).then(
          ([list, deleted]) => {
            setData(list)
            setTrash((deleted && deleted.deleted) || [])
          },
          (e) => setError(String((e && e.message) || e)),
        )
      }, [])

      React.useEffect(() => { refresh() }, [refresh])

      // 选中项变了才去读正文；读失败只影响右侧，不影响列表。
      React.useEffect(() => {
        if (selected === null) {
          setDoc(null)
          setDocError(null)
          return
        }
        let live = true
        setDoc(null)
        setDocError(null)
        call(`/document?path=${encodeURIComponent(selected)}`).then(
          (value) => { if (live) setDoc(value) },
          (e) => { if (live) setDocError(String((e && e.message) || e)) },
        )
        return () => { live = false }
      }, [selected])

      const say = (message, isError = false) => {
        setNotice(message)
        setNoticeError(isError)
      }

      const act = (key, task, success) => {
        setBusy(key)
        setNotice(null)
        task().then(
          () => { say(success); refresh() },
          (e) => say(`${t('actionFailed')}: ${String((e && e.message) || e)}`, true),
        ).finally(() => setBusy(null))
      }

      /**
       * The mode a skill is currently in.
       *
       * `mode` arrives from the host. A host running an older build of this
       * plugin sends only the two booleans, and reading `undefined` would make
       * the switch look neither on nor off, so the value is derived from the
       * fields that have always been there.
       */
      const modeOfSkill = (skill) => {
        if (typeof skill.mode === 'string') return skill.mode
        if (skill.disabled === true) return 'off'
        if (skill.modelInvocable === false) return 'manual'
        return 'both'
      }

      /**
       * Change one skill's invocation mode.
       *
       * Turning a skill off makes it vanish from the list, so that direction
       * asks first; going from off to any usable mode does not.
       */
      const onMode = (skill, mode) => {
        if (mode === modeOfSkill(skill)) return
        if (mode === 'off' && !window.confirm(t('confirmDisable', skill.name))) return
        const label = t(MODES.find((item) => item.id === mode)?.labelKey ?? 'modeLabel')
        act(skill.path, () => call('/mode', { path: skill.path, mode }), t('modeChanged', skill.name, label))
      }

      const onDelete = (skill) => {
        if (!window.confirm(t('confirmDelete', skill.name))) return
        act(skill.path, () => call('/delete', { path: skill.path }), t('deleted', skill.name))
        if (selected === skill.path) setSelected(null)
      }

      const onRestore = (item) => {
        if (!window.confirm(t('confirmRestore', item.name))) return
        act(`restore:${item.id}`, () => call('/restore', { id: item.id }), t('restored', item.name))
        if (selectedTrash === item.id) setSelectedTrash(null)
      }

      const onPurge = (item) => {
        if (!window.confirm(t('confirmPurge', item.name))) return
        act(`purge:${item.id}`, () => call('/purge', { id: item.id }), t('purged', item.name))
        if (selectedTrash === item.id) setSelectedTrash(null)
      }

      const onCopy = async (path) => {
        // writeText returns a promise; reporting success before it settles
        // claimed the path was copied even when the clipboard refused.
        try {
          await navigator.clipboard.writeText(path)
          say(`${t('copied')}: ${path}`)
        } catch {
          say(`${t('actionFailed')}: ${path}`, true)
        }
      }

      /**
       * Open the move/copy dialog for one skill.
       *
       * Runs no request: the destination is chosen first, and the host is only
       * asked once the user confirms. That keeps a cancelled dialog free of
       * side effects.
       */
      const onTransfer = (kind, skill) => {
        setTransferConflict(null)
        setTransferBusy(false)
        setTransfer({ kind, skill })
      }

      const runTransfer = (target, destination) => {
        if (transfer === null) return
        const { kind, skill } = transfer
        setTransferBusy(true)
        setTransferConflict(null)
        setNotice(null)
        call(`/${kind}`, { path: skill.path, target }).then(
          (result) => {
            setTransfer(null)
            // The old path no longer exists after a move; follow the skill to
            // its new location so the detail pane does not go blank.
            if (kind === 'move' && typeof result?.path === 'string' && result.path !== '') {
              setScopeFilter('all')
              setSelected(result.path)
            }
            const verb = kind === 'move' ? t('move') : t('copy')
            say(t('transferDone', verb, skill.name, rootName(destination)))
            refresh()
          },
          (e) => {
            // A name already at the destination is not a failure to retry: it
            // asks the user to delete that skill first, and the dialog stays
            // open to show exactly where it is.
            if (e && e.code === 'target-exists') setTransferConflict({ detail: e.detail ?? null })
            else say(`${t('actionFailed')}: ${String((e && e.message) || e)}`, true)
          },
        ).finally(() => setTransferBusy(false))
      }

      /** Close the dialog and select the skill that blocked the transfer. */
      const openConflict = (path) => {
        setTransfer(null)
        setTransferConflict(null)
        if (typeof path === 'string' && path !== '') {
          setScopeFilter('all')
          setSelected(path)
          setTab('skills')
        }
      }

      const skills = (data && data.skills) || []
      const roots = (data && data.roots) || []
      const needle = query.trim().toLocaleLowerCase()
      const inScope = (skill) => scopeFilter === 'all'
        || (scopeFilter === 'user' ? skill.scope === 'user' : skill.root === scopeFilter)
      const visible = skills
        .filter(inScope)
        .filter((s) => needle === '' || [s.name, s.description, s.path]
          .some((field) => String(field || '').toLocaleLowerCase().includes(needle)))

      const current = visible.find((s) => s.path === selected) ?? null
      const currentTrash = trash.find((item) => item.id === selectedTrash) ?? null

      // 列表行：头像 + 名称/描述 + 开关。开关单独成键，免得点开关也选中。
      const rowOf = (skill) => {
        const rowBusy = busy === skill.path
        const isSelected = tab === 'skills' && selected === skill.path
        const mode = modeOfSkill(skill)
        const chips = []
        if (skill.linked) chips.push(h('span', { key: 'link', className: 'skh-chip' }, t('linked')))
        // The row shows where the skill lives, because the same name can exist
        // in several roots and the group heading is easy to lose track of once
        // the list is scrolled.
        chips.push(h('span', { key: 'scope', className: 'skh-chip' },
          skill.scope === 'user' ? t('scopeGlobal') : t('scopeProject')))
        return h('div', {
          key: skill.path,
          className: 'skh-item',
          'data-selected': isSelected ? 'true' : 'false',
        },
          h('button', {
            type: 'button',
            className: 'skh-item-hit',
            onClick: () => { setSelected(skill.path); setTab('skills') },
            'aria-current': isSelected ? 'true' : undefined,
          },
            h('span', {
              className: `skh-avatar${mode === 'off' ? ' skh-avatar-off' : ''}`,
              'aria-hidden': 'true',
            }, (skill.name[0] ?? '?')),
            h('span', { className: 'skh-item-main' },
              h('span', { className: 'skh-item-line' },
                h('span', {
                  className: `skh-item-name${mode === 'off' ? ' skh-item-name-off' : ''}`,
                }, skill.name),
                ...chips,
              ),
              skill.description !== ''
                ? h('span', { className: 'skh-item-desc', title: skill.description }, skill.description)
                : h('span', { className: 'skh-item-desc' }, skill.path),
            ),
          ),
          h(Switch, {
            checked: mode !== 'off',
            // A linked skill owns its files elsewhere: renaming inside it would
            // edit the link target, so the toggle stays inert on purpose.
            disabled: rowBusy || skill.linked,
            label: mode === 'off' ? t('enable') : t('modeOff'),
            // Flipping on restores the skill to a usable mode, not to a guess:
            // `both` is what a skill with no invocation keys already means.
            onToggle: () => onMode(skill, mode === 'off' ? 'both' : 'off'),
          }),
          h('button', {
            type: 'button',
            className: 'skh-more',
            'aria-label': t('transferTitle', t('move'), skill.name),
            disabled: skill.linked,
            title: skill.linked ? t('linkedHint') : t('transferMove'),
            onClick: (event) => {
              event.stopPropagation()
              onTransfer('move', skill)
            },
          }, '⋯'),
        )
      }

      const trashRowOf = (item) => {
        const isSelected = tab === 'trash' && selectedTrash === item.id
        return h('div', {
          key: item.id,
          className: 'skh-item',
          'data-selected': isSelected ? 'true' : 'false',
        },
          h('button', {
            type: 'button',
            className: 'skh-item-hit',
            onClick: () => { setSelectedTrash(item.id); setTab('trash') },
            'aria-current': isSelected ? 'true' : undefined,
          },
            h('span', { className: 'skh-avatar skh-avatar-off', 'aria-hidden': 'true' }, (item.name[0] ?? '?')),
            h('span', { className: 'skh-item-main' },
              h('span', { className: 'skh-item-line' },
                h('span', { className: 'skh-item-name' }, item.name)),
              h('span', { className: 'skh-item-desc', title: item.originalPath }, item.originalPath),
            ),
          ),
        )
      }

      const groups = roots
        .map((entry) => ({
          ...entry,
          items: visible.filter((s) => s.root === entry.root),
        }))
        .filter((entry) => entry.items.length > 0)

      const listPanel = tab === 'skills'
        ? (error !== null
          ? h('div', { className: 'skh-empty' },
            h('p', { className: 'skh-empty-title' }, `${t('failed')}: ${error}`),
            h('button', { type: 'button', className: 'skh-btn', onClick: refresh }, t('retry')))
          : data === null
            ? h('div', { className: 'skh-empty' }, h('p', { className: 'skh-empty-title' }, t('loading')))
            : skills.length === 0
              ? h('div', { className: 'skh-empty' }, h('p', { className: 'skh-empty-title' }, t('empty')))
              : visible.length === 0
                ? h('div', { className: 'skh-empty' }, h('p', { className: 'skh-empty-title' }, t('emptySearch')))
                : h('div', null, ...groups.map((group) => h('div', { key: group.root, className: 'skh-group' },
                h('div', { className: 'skh-group-head' },
                    h('span', null, rootName(group)),
                    h('span', { className: 'skh-group-count' }, String(group.items.length)),
                    h('span', { className: 'skh-group-path', title: group.root }, group.root),
                  ),
                  ...group.items.map(rowOf),
                ))))
        : (trash.length === 0
          ? h('div', { className: 'skh-empty' }, h('p', { className: 'skh-empty-title' }, t('emptyTrash')))
          : h('div', { className: 'skh-group' },
            h('div', { className: 'skh-group-head' },
              h('span', null, t('trashTitle')),
              h('span', { className: 'skh-group-count' }, String(trash.length)),
            ),
            ...trash.map(trashRowOf)))

      // 右侧详情
      let detail
      if (tab === 'trash') {
        detail = currentTrash === null
          ? h(EmptyState, { title: t('pickOne'), hint: t('trashEmptyDetail') })
          : h('div', { className: 'skh-detail' },
            h('div', { className: 'skh-detail-scroll' },
              h('div', { className: 'skh-detail-head' },
                h('div', { className: 'skh-detail-title-wrap' },
                  h('h2', { className: 'skh-detail-title' }, currentTrash.name),
                  h('p', { className: 'skh-detail-desc' }, t('deletedAt', new Date(currentTrash.deletedAt).toLocaleString())),
                ),
                h('div', { className: 'skh-detail-actions' },
                  h('button', {
                    type: 'button',
                    className: 'skh-btn skh-btn-primary',
                    disabled: busy === `restore:${currentTrash.id}`,
                    onClick: () => onRestore(currentTrash),
                  }, t('restore')),
                  h('button', {
                    type: 'button',
                    className: 'skh-btn skh-btn-danger',
                    disabled: busy === `purge:${currentTrash.id}`,
                    onClick: () => onPurge(currentTrash),
                  }, t('purge')),
                ),
              ),
              h('p', { className: 'skh-meta' }, currentTrash.originalPath),
            ),
          )
      } else if (current === null) {
        detail = h(EmptyState, { title: t('pickOne'), hint: t('pickOneHint') })
      } else {
        const mode = modeOfSkill(current)
        // The separator follows the host's own convention rather than a
        // hard-coded backslash: on a POSIX host the path above already uses
        // slashes, and a mixed label reads like a typo.
        const separator = current.path.includes('\\') ? '\\' : '/'
        const fileLabel = `${current.path}${separator}SKILL.md${mode === 'off' ? '.disabled' : ''}`
        detail = h('div', { className: 'skh-detail' },
          h('div', { className: 'skh-detail-scroll' },
            h('div', { className: 'skh-detail-head' },
              h('div', { className: 'skh-detail-title-wrap' },
                h('h2', { className: 'skh-detail-title' }, current.name),
                current.description !== ''
                  ? h('p', { className: 'skh-detail-desc' }, current.description)
                  : null,
              ),
              h('div', { className: 'skh-detail-actions' },
                h('button', {
                  type: 'button',
                  className: 'skh-btn',
                  disabled: current.linked,
                  title: current.linked ? t('linkedHint') : t('transferMove'),
                  onClick: () => onTransfer('move', current),
                }, t('transferMove')),
                h('button', {
                  type: 'button',
                  className: 'skh-btn',
                  disabled: current.linked,
                  title: current.linked ? t('linkedHint') : t('transferCopy'),
                  onClick: () => onTransfer('copy', current),
                }, t('transferCopy')),
                h('button', {
                  type: 'button',
                  className: 'skh-btn',
                  onClick: () => onCopy(current.path),
                }, t('copyPath')),
                h('button', {
                  type: 'button',
                  className: 'skh-btn skh-btn-danger',
                  disabled: busy === current.path || current.linked,
                  title: current.linked ? t('linkedHint') : t('deleteHint'),
                  onClick: () => onDelete(current),
                }, t('moveToTrash')),
              ),
            ),
            h('p', { className: 'skh-meta', title: fileLabel },
              [
                rootName(current),
                fileLabel,
                doc !== null && doc.size !== undefined ? `${formatSize(doc.size)} · ${doc.fileCount} ${t('files')}` : null,
              ].filter(Boolean).join(' · ')),
            /*
             * The invocation choice lives here rather than in the list: the
             * sidebar row only needs on/off, while this pane has the room to
             * explain what the other two states do.
             */
            h('div', { className: 'skh-mode-row' },
              h(ModeSelect, {
                mode,
                disabled: busy === current.path || current.linked,
                name: current.name,
                onChange: (next) => onMode(current, next),
              }),
              current.linked ? h('span', { className: 'skh-chip' }, t('linkedReadonly')) : null,
            ),
            h('p', { className: 'skh-notice' },
              current.linked
                ? t('modeReadonly')
                : t(MODES.find((item) => item.id === mode)?.hintKey ?? 'modeBothHint')),
            h('hr', { className: 'skh-divider' }),
            docError !== null
              ? h('p', { className: 'skh-notice skh-notice-error' }, `${t('docFailed')}: ${docError}`)
              : doc === null
                ? h('p', { className: 'skh-notice' }, t('docLoading'))
                : h('div', null,
                  doc.truncated ? h('p', { className: 'skh-notice' }, t('docTruncated')) : null,
                  h('div', { className: 'skh-doc' }, ...renderMarkdown(doc.body)),
                ),
          ),
        )
      }

      return h('div', { className: 'skh-view' },
        heading
          ? h('div', { className: 'skh-head' },
            h('h2', { className: 'skh-title-section' }, t('title')),
            h('p', { className: 'skh-sub' }, t('intro')))
          : null,
        h('div', { className: 'skh-tabs', role: 'tablist', 'aria-label': t('title') },
          h('button', {
            type: 'button',
            role: 'tab',
            className: 'skh-tab',
            'data-active': tab === 'skills' ? 'true' : 'false',
            'aria-selected': tab === 'skills',
            onClick: () => setTab('skills'),
          }, t('tabSkills')),
          h('button', {
            type: 'button',
            role: 'tab',
            className: 'skh-tab',
            'data-active': tab === 'trash' ? 'true' : 'false',
            'aria-selected': tab === 'trash',
            onClick: () => setTab('trash'),
          }, `${t('tabTrash')}${trash.length > 0 ? ` (${trash.length})` : ''}`),
        ),
        h('div', { className: 'skh-body' },
          h('div', { className: 'skh-pane-list' },
            tab === 'skills'
              ? h('div', { className: 'skh-list-head' },
                // Two rows: the search box and refresh share the first, the
                // scope filter takes the second on its own. Squeezing all three
                // into one 300px row left the input a few dozen pixels wide,
                // with the search glyph touching the dropdown.
                h('div', { className: 'skh-list-row' },
                  h('span', { className: 'skh-search-wrap' },
                    h('span', { className: 'skh-search-icon' }, h(SearchIcon)),
                    h('input', {
                      className: 'skh-search',
                      type: 'search',
                      value: query,
                      placeholder: t('search'),
                      'aria-label': t('search'),
                      onChange: (event) => setQuery(event.currentTarget.value),
                    }),
                  ),
                  h('button', { type: 'button', className: 'skh-btn', onClick: refresh }, t('refresh')),
                ),
                /*
                 * Scoping the list is a view filter, not a request: the host
                 * already sends every root, so narrowing here costs nothing and
                 * cannot hide a skill from the host's own state.
                 */
                h('select', {
                  className: 'skh-scope-filter',
                  value: scopeFilter,
                  'aria-label': t('scopeFilterLabel'),
                  title: t('scopeFilterLabel'),
                  onChange: (event) => setScopeFilter(event.currentTarget.value),
                },
                  h('option', { value: 'all' }, t('scopeFilterAll')),
                  h('option', { value: 'user' }, t('scopeFilterUser')),
                  ...roots
                .filter((root) => root.scope === 'project')
                .map((root) => h('option', { key: root.root, value: root.root },
                  `${t('scopeFilterProject', root.title ?? root.label ?? t('scopeProject'))}${root.exists === false ? ` — ${t('scopeMissing')}` : ''}`)),
                ),
              )
              : null,
            h('div', { className: 'skh-list-scroll' }, listPanel),
          ),
          detail,
        ),
        notice !== null
          ? h('p', { className: `skh-notice${noticeError ? ' skh-notice-error' : ''}`,
            style: { padding: '0 24px 12px' } }, notice)
          : null,
        transfer === null
          ? null
          : h(TransferDialog, {
            kind: transfer.kind,
            skill: transfer.skill,
            roots,
            busy: transferBusy,
            conflict: transferConflict,
            onKind: (next) => setTransfer({ ...transfer, kind: next }),
            onCancel: () => { setTransfer(null); setTransferConflict(null) },
            onConfirm: runTransfer,
            onOpenConflict: openConflict,
          }),
      )
    }

    /**
     * The Settings section.
     *
     * It always uses the stacked layout (skh-root-settings), whatever width
     * the dialog has: the adaptive two-column panel layout is reserved for the
     * sidebar main panel. The dialog owns the scrollbar for its content column,
     * so this surface keeps its natural height instead of trapping a second
     * scroll region inside a pane.
     */
    function SkillsSection() {
      return h('div', { className: 'skh-root skh-root-settings', 'data-owned-skills-section': true }, h(SkillsView))
    }

    /** 主区面板：撑满主区，自己管滚动。 */
    function SkillsPanel() {
      return h('div', { className: 'skh-page', 'data-owned-skills-panel': true },
        h('div', { className: 'skh-page-inner' },
          h('div', { className: 'skh-head', 'data-window-drag': true },
            h('h1', { className: 'skh-title-page' }, t('title')),
            h('p', { className: 'skh-sub' }, t('intro')),
          ),
          h('div', { className: 'skh-root skh-root-panel' }, h(SkillsView, { heading: false })),
        ),
      )
    }

    /**
     * The skill manager's mark: three stacked bars, after `icon.svg`.
     *
     * One component serves both seats — the sidebar row and the Settings
     * navigation — because each asks for a square edge in `size` and paints
     * with `currentColor`, so the glyph follows the active state on its own.
     */
    function SkillsIcon({ size }) {
      const edge = typeof size === 'number' ? size : 16
      return h('svg', {
        width: edge,
        height: edge,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 3, rx: 1.5, fill: 'currentColor', opacity: 0.35 }),
        h('rect', { x: 1.5, y: 6.5, width: 13, height: 3, rx: 1.5, fill: 'currentColor', opacity: 0.65 }),
        h('rect', { x: 1.5, y: 10.5, width: 13, height: 3, rx: 1.5, fill: 'currentColor' }),
      )
    }

    /**
     * 把两个入口按当前偏好注册到槽位。
     *
     * 每次偏好变化都整体重来一遍：先撤掉上一轮的注册，再按新值注册。槽位本身
     * 支持这种增删——`sidebar.panellist` 的宿主订阅会重新读列表，`main` 那条
     * 被撤掉时 layout 会把 activePanelId 收回，界面自动退回会话。
     */
    function apply(ctx) {
      ensureCss()

      const store = createStore({
        status: 'default',
        preferences: { showInSettings: true, showInSidebar: true },
        writable: true,
        pending: null,
        error: null,
      })

      /** 写一个偏好项；失败时把值退回镜像里的最新值。 */
      store.save = (name, value) => {
        const controller = store.controller
        if (controller === undefined) return
        const state = store.get()
        store.set({ ...state, pending: name, error: null })
        controller.set(name, value).then(
          (written) => {
            if (written) {
              store.set({ ...store.get(), pending: null })
              return
            }
            store.set({ ...store.get(), pending: null, error: t('saveFailed') })
          },
          () => { store.set({ ...store.get(), pending: null, error: t('saveFailed') }) },
        )
      }

      let disposers = []
      let registered = null

      const sync = () => {
        const preferences = store.get().preferences
        // Only the pair decides what is registered. A pending flag or an error
        // message changes often and must not tear the slots down and back up.
        const next = `${preferences.showInSettings ? 1 : 0}${preferences.showInSidebar ? 1 : 0}`
        if (next === registered) return
        registered = next
        while (disposers.length > 0) {
          const dispose = disposers.pop()
          try {
            dispose()
          } catch (error) {
            ctx.logger?.warn?.(error)
          }
        }
        if (preferences.showInSettings) {
          disposers.push(ctx.slots.inject('settings.section', () => ctx.slots.register(
            { name: 'settings.section', id: PANEL_ID, order: 21, label: () => t('nav') },
            SkillsSection,
          )))
          // The Settings shell keeps its generic glyph for a section with no
          // icon, and only an id equal to the section's own id reaches it, so
          // this seat carries the same mark as the sidebar row.
          disposers.push(ctx.slots.inject('settings.section.icon', () => ctx.slots.register(
            { name: 'settings.section.icon', id: PANEL_ID, order: 21 },
            SkillsIcon,
          )))
        }
        if (preferences.showInSidebar) {
          disposers.push(ctx.slots.inject('main', () => ctx.slots.register(
            { name: 'main', key: PANEL_ID },
            SkillsPanel,
          )))
          disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: () => t('nav') },
            SkillsIcon,
          )))
        }
      }

      ctx.effect(() => {
        const off = store.subscribe(sync)
        sync()
        return () => {
          off()
          while (disposers.length > 0) {
            const dispose = disposers.pop()
            try {
              dispose()
            } catch (error) {
              ctx.logger?.warn?.(error)
            }
          }
          disposers = []
        }
      }, 'owned-skills: surfaces')

      // 「插件」页里的配置永远注册：两个入口都被关掉时，它是唯一的回来路径。
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register(
        { name: 'plugins.bundle.config', key: BUNDLE_NAME },
        () => h(SurfacesForm, { store }),
      ))

      // 宿主的 configForms 是可选服务：拿不到就保持默认（两个入口都显示），
      // 而不是让插件在缺少它的部署里整个不出现。
      ctx.inject(['configForms'], (scope) => {
        const controller = scope.configForms.get(SETTINGS_NAMESPACE)
        store.controller = controller
        const read = () => {
          const snapshot = controller.getSnapshot()
          const state = store.get()
          if (snapshot.status === 'unavailable') {
            store.set({ ...state, status: 'unavailable', writable: snapshot.writable !== false })
            return
          }
          if (snapshot.status !== 'ready') {
            store.set({ ...state, status: state.status === 'default' ? 'default' : state.status })
            return
          }
          store.set({
            ...state,
            status: snapshot.writable === false ? 'readonly' : 'ready',
            writable: snapshot.writable !== false,
            preferences: readPreferences(snapshot.value),
          })
        }
        const off = controller.subscribe(read)
        read()
        // The ConfigForms service owns this controller and caches it per
        // namespace, so disposing it here would leave a dead form cached for the
        // next consumer. Drop only this subscription.
        scope.effect(() => () => {
          off()
          if (store.controller === controller) store.controller = undefined
        }, 'owned-skills: config form')
      })
    }

    mod.exports.name = 'owned-skills'
    mod.exports.inject = ['slots']
    mod.exports.apply = apply
    return mod.exports
  },
})
