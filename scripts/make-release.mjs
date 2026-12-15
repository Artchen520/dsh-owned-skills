#!/usr/bin/env node
/**
 * make-release.mjs — 从 CHANGELOG.md 自动生成 GitHub Release 的 name 和 body。
 *
 * 用法：
 *   node scripts/make-release.mjs <版本号>              输出 JSON 到 stdout
 *   node scripts/make-release.mjs <版本号> --name         只输出 Release name
 *   node scripts/make-release.mjs <版本号> --body         只输出 Release body
 *   node scripts/make-release.mjs <版本号> --json         输出完整 JSON（默认）
 *   node scripts/make-release.mjs --list                  列出 CHANGELOG 中所有版本
 *
 * 规则（对应 MEMORY critical 四条铁律 A–D）：
 *   A. Release name = "<项目名> <版本号> —— <一句话摘要>"
 *      摘要从该版本 CHANGELOG 第一个粗体条目提炼，截到句号或粗体段末。
 *   B. Release body = CHANGELOG 该版本段落，去掉 ## [x.y.z] - 日期 标题行，
 *      从其后的内容（### 小节或正文）开始，到下一个 ## 段落或链接区之前结束。
 *   C. Tag 类型由 git 命令决定（lightweight），本脚本只产出 name/body，不建 tag。
 *   D. 脚本自动生成，避免手动复制导致格式漂移。
 *
 * 退出码：
 *   0  成功
 *   1  用法错误 / 版本未找到 / CHANGELOG 格式异常
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');
const changelogPath = join(projectRoot, 'CHANGELOG.md');
const pkgPath = join(projectRoot, 'package.json');

// ── 读取文件 ──────────────────────────────────────────────

function readChangelog() {
  const raw = readFileSync(changelogPath, 'utf8');
  // 去掉可能的 UTF-8 BOM
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

function readPkgName() {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  return pkg.name || 'unknown';
}

// ── 解析 CHANGELOG ────────────────────────────────────────

/**
 * 从 CHANGELOG 文本中提取指定版本的段落。
 * 段落从 `## [version]` 行开始，到下一个 `## ` 行或链接区（`[xxx]:`）之前结束。
 * 返回 { title, date, raw }：
 *   title = "## [2.4.0] - 2026-12-14"
 *   date  = "2026-12-14"
 *   raw   = 该行之后、到段落结束的全部文本（不含标题行本身）
 */
function extractVersionSection(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const headerRe = new RegExp(`^##\\s+\\[${escapeReg(version)}\\]\\s*(?:-\\s*(\\S+))?`);

  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headerRe.test(lines[i])) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) {
    return null;
  }

  const headerLine = lines[startIdx];
  const dateMatch = headerLine.match(/-\s*(\S+)\s*$/);
  const date = dateMatch ? dateMatch[1] : '';

  // 找段落结束：下一个 `## ` 开头的行，或链接区（以 `[` 开头且含 `]:` 的行）
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s/.test(line)) {
      endIdx = i;
      break;
    }
    // 链接区行：如 [2.4.0]: https://...
    if (/^\[[^\]]+\]:\s/.test(line)) {
      endIdx = i;
      break;
    }
  }

  // raw = 标题行之后到段落结束的内容
  const bodyLines = lines.slice(startIdx + 1, endIdx);
  // 去掉开头和结尾的空行
  while (bodyLines.length > 0 && bodyLines[0].trim() === '') bodyLines.shift();
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1].trim() === '') bodyLines.pop();

  return {
    title: headerLine,
    date,
    raw: bodyLines.join('\n'),
  };
}

/**
 * 列出 CHANGELOG 中所有版本号（按出现顺序）。
 */
function listVersions(changelog) {
  const lines = changelog.split(/\r?\n/);
  const versions = [];
  for (const line of lines) {
    const m = line.match(/^##\s+\[([^\]]+)\]/);
    if (m && m[1] !== 'Unreleased') {
      versions.push(m[1]);
    }
  }
  return versions;
}

// ── 生成 Release name ────────────────────────────────────

/**
 * 从版本段落正文中提取第一个粗体条目，生成一句话摘要。
 *
 * 粗体条目形如：
 *   - **移动与复制技能到别的范围。** 把一份技能迁到...
 *
 * 提取规则：
 *   1. 找第一个含 **...** 的行
 *   2. 取 ** 和 ** 之间的文本
 *   3. 如果文本以句号结尾，保留到句号；否则取整段粗体文本
 *   4. 去掉末尾句号
 */
function extractSummary(sectionRaw) {
  const lines = sectionRaw.split('\n');
  for (const line of lines) {
    // 匹配 **...**  （非贪婪，到第一个 ** ）
    const m = line.match(/\*\*(.+?)\*\*/);
    if (m) {
      let summary = m[1].trim();
      // 去掉末尾句号（中英文）
      summary = summary.replace(/[。.]+$/, '');
      return summary;
    }
  }
  // 没有粗体条目时，取第一行非空非小节标题的文本
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('###') && !trimmed.startsWith('-')) {
      return trimmed.replace(/[。.]+$/, '');
    }
  }
  return '';
}

/**
 * 生成 Release name：<项目名> <版本号> —— <一句话摘要>
 */
function makeReleaseName(projectName, version, sectionRaw) {
  const summary = extractSummary(sectionRaw);
  if (!summary) {
    // 兜底：没有摘要时仍带项目名和版本号，不留空
    return `${projectName} ${version}`;
  }
  return `${projectName} ${version} —— ${summary}`;
}

// ── 工具函数 ──────────────────────────────────────────────

function escapeReg(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── 主逻辑 ────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  // --list 模式
  if (args[0] === '--list') {
    const changelog = readChangelog();
    const versions = listVersions(changelog);
    for (const v of versions) {
      console.log(v);
    }
    process.exit(0);
  }

  const version = args[0];
  const mode = args[1] || '--json';

  if (!mode.startsWith('--')) {
    console.error(`错误：未知参数 "${mode}"，可用 --json / --name / --body / --list`);
    process.exit(1);
  }

  const changelog = readChangelog();
  const section = extractVersionSection(changelog, version);

  if (!section) {
    console.error(`错误：CHANGELOG.md 中未找到版本 [${version}]`);
    console.error('可用版本（node scripts/make-release.mjs --list 查看）：');
    const versions = listVersions(changelog);
    for (const v of versions) {
      console.error(`  ${v}`);
    }
    process.exit(1);
  }

  if (!section.raw.trim()) {
    console.error(`错误：版本 [${version}] 段落为空`);
    process.exit(1);
  }

  const projectName = readPkgName();
  const name = makeReleaseName(projectName, version, section.raw);
  const body = section.raw; // 已去掉标题行
  const tag = `v${version}`;

  switch (mode) {
    case '--json': {
      const result = { tag, name, body };
      console.log(JSON.stringify(result, null, 2));
      break;
    }
    case '--name':
      console.log(name);
      break;
    case '--body':
      console.log(body);
      break;
    default:
      console.error(`错误：未知模式 "${mode}"，可用 --json / --name / --body / --list`);
      process.exit(1);
  }
}

function printUsage() {
  console.log(`make-release.mjs — 从 CHANGELOG.md 生成 GitHub Release 的 name 和 body

用法：
  node scripts/make-release.mjs <版本号> [--json|--name|--body]
  node scripts/make-release.mjs --list
  node scripts/make-release.mjs --help

示例：
  node scripts/make-release.mjs 2.4.0           # 输出 { tag, name, body } 的 JSON
  node scripts/make-release.mjs 2.4.0 --name     # 只输出 Release name
  node scripts/make-release.mjs 2.4.0 --body     # 只输出 Release body
  node scripts/make-release.mjs --list           # 列出 CHANGELOG 中所有版本号

规则：
  A. name = "<项目名> <版本号> —— <一句话摘要>"（摘要取自 CHANGELOG 第一个粗体条目）
  B. body = CHANGELOG 该版本段落，去掉 ## [x.y.z] - 日期 标题行
  C. Tag 用 lightweight（git tag v版本号，不带 -a/-m）
  D. 脚本自动生成，不手动复制`);
}

main();
