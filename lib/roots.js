/**
 * @module dsh-owned-skills/roots
 *
 * Discovers, parses, and mutates DSH-owned skill directories only.
 *
 * Managed roots (deliberately just these two):
 *   - user level:    <DSH_HOME>/skills
 *   - project level: <workspace>/.dsh/skills   (for every registered workspace)
 *
 * Never touched: ~/.agents/skills, <project>/.agents/skills, bundled/runtime
 * skills, or any other agent's skill tree (.claude, .codex, ...).
 *
 * Editing our own module keeps network/filesystem policy in one place; this
 * file never performs network access.
 */
import {
  cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync,
  rmdirSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { basename, dirname, join, parse, resolve, sep } from 'node:path'
import { homedir } from 'node:os'

/** Marker written next to SKILL.md when a skill is disabled (archived). */
export const DISABLED_SUFFIX = '.disabled'
/** Skill instruction filename the DSH filesystem provider looks for. */
export const SKILL_FILE = 'SKILL.md'

/**
 * Longest SKILL.md body handed to the browser, in characters.
 *
 * The detail pane renders the instructions, so the text crosses the wire. A
 * skill directory can legitimately hold a very long document, and pasting an
 * unbounded one into the page would stall the renderer for no benefit; the
 * truncated flag tells the UI it is showing a prefix.
 */
export const SKILL_READ_LIMIT = 400_000

/** Trash directory name created beside each skill root. */
export const TRASH_DIR_NAME = '.dsh-owned-skills-trash'

/**
 * Name a half-built copy carries until it is complete.
 *
 * A transfer writes the tree under this name and only renames it to the real
 * skill name once the copy has been verified, so a reader never observes a
 * partially written skill. The suffix is excluded from listing for the same
 * reason: a concurrent refresh must not offer a skill whose files are still
 * arriving.
 */
const STAGING_PATTERN = /\.(?:moving|copying)-[a-z0-9]+$/u

/** Whether a directory name belongs to one of our in-flight transfers. */
export function isStagingName(name) {
  return STAGING_PATTERN.test(name)
}

/**
 * Trash directory names used by earlier releases.
 *
 * Version 2 renamed the package and the mount id, and the trash directory was
 * renamed with it. Directories left behind by a pre-2.0 run would otherwise sit
 * beside the skill roots forever, so every sweep clears the old names too.
 */
export const LEGACY_TRASH_DIR_NAMES = ['.dsh-skill-hub-trash']

/** Resolve the DSH config root the same way the host does. */
export function dshHome() {
  const fromEnv = process.env.DSH_HOME?.trim()
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : join(homedir(), '.dsh')
}

/** Normalize a path for comparison and containment checks. */
function norm(path) {
  const absolute = resolve(path)
  const root = parse(absolute).root
  return absolute.length > root.length && absolute.endsWith(sep) ? absolute.slice(0, -1) : absolute
}

/**
 * Resolve a path for containment checks, following links in the portion that
 * exists.
 *
 * `realpathSync.native` is required on Windows: the JavaScript implementation
 * leaves directory junctions unresolved, which is exactly the intermediate-link
 * case this check must catch. A path that does not exist yet (a skill root is
 * created on demand) is resolved through its longest existing ancestor, so a
 * link in that prefix is still followed.
 */
function canonical(path) {
  const absolute = norm(path)
  try {
    return norm(realpathSync.native(absolute))
  } catch {
    const parent = dirname(absolute)
    if (parent === absolute) return absolute
    return norm(join(canonical(parent), basename(absolute)))
  }
}

/** A comparable form of a path: canonical, and case-folded on Windows. */
function pathKey(path) {
  const value = canonical(path)
  return process.platform === 'win32' ? value.toLowerCase() : value
}

/** A lexical (not link-following) comparable form of a path. */
function lexicalKey(path) {
  const value = norm(path)
  return process.platform === 'win32' ? value.toLowerCase() : value
}

/** Lexical containment check, used for a skill directory that is itself a link. */
function lexicalInside(parent, child) {
  const p = lexicalKey(parent)
  const c = lexicalKey(child)
  if (c === p) return true
  return c.startsWith(p.endsWith(sep) ? p : p + sep)
}

/** True when `child` is `parent` itself or lives inside it. */
export function isInside(parent, child) {
  const p = pathKey(parent)
  const c = pathKey(child)
  if (p === c) return true
  const withSep = p.endsWith(sep) ? p : p + sep
  return c.startsWith(withSep)
}

/**
 * Resolve the project root DSH itself would use for a working directory.
 *
 * `dsh-skill-filesystem` scans `<projectRoot>/.dsh/skills`, where the project
 * root is the nearest ancestor carrying a `.git` marker and the directory
 * itself when there is none. Mirroring that rule matters here: copying a skill
 * into `<workspace>/.dsh/skills` when the workspace is a subdirectory of the
 * repository would write it somewhere DSH never looks.
 *
 * @param dir - absolute directory to resolve.
 * @returns the nearest ancestor containing `.git`, else `dir` itself.
 */
export function resolveProjectRoot(dir) {
  const start = norm(dir)
  let current = start
  for (;;) {
    if (existsSync(join(current, '.git'))) return current
    const parent = dirname(current)
    if (parent === current) return start // filesystem root: keep the given path
    current = parent
  }
}

/**
 * Build the managed root list.
 *
 * A workspace is either an absolute directory or a record carrying `path` plus
 * the `id` and `title` the registry holds. The record form is what lets the UI
 * name a project instead of printing a bare path; a plain string still works so
 * the tests and any older caller keep their shape.
 *
 * @param workspaces Absolute workspace directories to scan for project skills.
 * @param options Overrides for tests; `home` replaces the resolved DSH root.
 */
export function managedRoots(workspaces = [], options = {}) {
  const roots = []
  const seen = new Set()
  const push = (root, scope, label, extra = {}) => {
    const key = norm(root).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    roots.push({ root: norm(root), scope, label, ...extra })
  }
  const home = options.home ?? dshHome()
  push(join(home, 'skills'), 'user', 'DSH 用户级')
  for (const workspace of workspaces) {
    const entry = typeof workspace === 'string' ? { path: workspace } : workspace
    if (entry === null || typeof entry !== 'object') continue
    const path = entry.path
    if (typeof path !== 'string' || path === '') continue
    // Two workspaces inside one repository collapse onto the same root: DSH
    // scans the repository, not the subdirectory, so the duplicate is dropped.
    const projectRoot = resolveProjectRoot(path)
    push(join(projectRoot, '.dsh', 'skills'), 'project', entry.title ?? 'DSH 项目级', {
      title: entry.title ?? 'DSH 项目级',
      projectRoot,
      workspaceId: entry.id ?? null,
      workspacePath: norm(path),
    })
  }
  return roots
}

/** Return the managed root containing `target`, or undefined when outside all of them. */
export function rootFor(target, roots) {
  return roots.find((entry) => isInside(entry.root, target))
}

/**
 * Return the managed root owning `target` as a SKILL DIRECTORY.
 *
 * Unlike {@link rootFor}, the root directory itself is not a skill: a request
 * naming `<root>` must not be treated as a skill that lives inside it.
 */
function owningRoot(target, roots) {
  // A skill directory that is ITSELF a link still lives in the root that holds
  // it, so callers must keep refusing it with `linked-skill` rather than
  // `protected-path`. Any deeper path THROUGH a link resolves outside the
  // root and is refused by the canonical check below.
  if (isLinked(target)) {
    return roots.find((entry) => lexicalInside(entry.root, target)
      && lexicalKey(entry.root) !== lexicalKey(target))
  }
  const key = pathKey(target)
  return roots.find((entry) => pathKey(entry.root) !== key && isInside(entry.root, target))
}

/**
 * Read the frontmatter of one skill directory.
 * @returns Parsed metadata, or null when the directory holds no usable SKILL.md.
 */
export function readSkillMeta(dir) {
  for (const file of [SKILL_FILE, SKILL_FILE + DISABLED_SUFFIX]) {
    const path = join(dir, file)
    if (!existsSync(path)) continue
    let text = ''
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    const front = readFrontmatter(text)
    const name = front.name ?? basename(dir)
    const modelInvocable = front.disableModelInvocation !== true
    const userInvocable = front.userInvocable !== false
    return {
      name,
      description: front.description ?? '',
      disabled: file !== SKILL_FILE,
      modelInvocable,
      userInvocable,
      // A disabled skill still carries its invocation keys, so the mode it will
      // come back as survives the toggle.
      mode: modeOf(file !== SKILL_FILE, modelInvocable, userInvocable),
      path: dir,
    }
  }
  return null
}

/**
 * The four states a skill can be in, as one value.
 *
 * DSH derives two independent booleans from the frontmatter; the UI offers one
 * choice, so they are projected onto a single mode here. `off` is the file-level
 * state (SKILL.md renamed to SKILL.md.disabled), the other three are the two
 * invocation keys.
 */
export const INVOCATION_MODES = ['off', 'manual', 'auto', 'both']

/**
 * Project the stored facts onto one mode.
 *
 * `!modelInvocable && !userInvocable` is a skill nobody can reach; it is
 * reported as `manual` because that is the key that is actually set, and any
 * write normalizes both keys anyway.
 *
 * @param disabled - whether SKILL.md is currently archived.
 * @param modelInvocable - whether the model may invoke it.
 * @param userInvocable - whether the `/` menu may invoke it.
 * @returns one of {@link INVOCATION_MODES}.
 */
export function modeOf(disabled, modelInvocable, userInvocable) {
  if (disabled) return 'off'
  if (modelInvocable) return userInvocable ? 'both' : 'auto'
  return 'manual'
}

/**
 * Frontmatter keys per invocation mode.
 *
 * Both keys are always written explicitly rather than omitted when they match
 * the default: the file then states the policy instead of implying it, and a
 * later default change cannot silently move a skill.
 */
const MODE_KEYS = {
  manual: [['disable-model-invocation', 'true'], ['user-invocable', 'true']],
  auto: [['disable-model-invocation', 'false'], ['user-invocable', 'false']],
  both: [['disable-model-invocation', 'false'], ['user-invocable', 'true']],
}

/**
 * Frontmatter keys an earlier release wrote.
 *
 * DSH's own parser throws on these (`frontmatter field "disableModelInvocation"
 * is unsupported`), so a file carrying one is broken until it is rewritten.
 * Any mode change replaces them with the kebab-case form.
 */
const LEGACY_INVOCATION_KEYS = ['disableModelInvocation', 'modelInvocable', 'userInvocable']

/** A top-level `key: value` line; indented lines belong to the previous key. */
const FRONTMATTER_KEY = /^([A-Za-z][\w-]*):[ \t]*(.*)$/u

/**
 * Rewrite selected keys in a document's YAML frontmatter.
 *
 * Deliberately textual: pulling in a YAML library to change two booleans would
 * reflow every other key, rewrite quoting, and reorder comments — on a file the
 * user owns and edits by hand. Only the addressed keys move.
 *
 * @param text - the whole document.
 * @param updates - ordered `[key, value]` pairs to set.
 * @param drop - keys to delete.
 * @returns the rewritten document.
 */
export function rewriteFrontmatter(text, updates, drop = []) {
  const match = /^---(\r?\n)([\s\S]*?)\r?\n---/u.exec(text)
  if (match === null) throw fail('no-frontmatter', 'SKILL.md has no YAML frontmatter to update')
  const eol = match[1]
  const rest = text.slice(match[0].length)
  const lines = match[2].split(/\r?\n/u)
  const wanted = new Map(updates)
  const dropped = new Set(drop)
  const out = []

  for (let index = 0; index < lines.length; index += 1) {
    const field = FRONTMATTER_KEY.exec(lines[index])
    if (field === null) {
      out.push(lines[index])
      continue
    }
    const key = field[1]
    const isEmptyValue = field[2].trim() === ''
    // A key's value can continue on the following, more-indented lines (a block
    // scalar, or a nested mapping). Those lines must go with the key.
    const continuation = []
    let cursor = index
    while (cursor + 1 < lines.length && /^\s+\S/u.test(lines[cursor + 1])) {
      cursor += 1
      continuation.push(lines[cursor])
    }

    if (wanted.has(key)) {
      out.push(`${key}: ${wanted.get(key)}`)
      wanted.delete(key)
      index = cursor
      continue
    }
    if (dropped.has(key)) {
      index = cursor
      continue
    }
    out.push(lines[index])
    // A key with an inline value cannot also own indented lines, but keep them
    // either way: they are someone's data.
    if (isEmptyValue && continuation.length > 0) {
      out.push(...continuation)
      index = cursor
    }
  }

  // Append whatever the document did not already declare.
  for (const [key, value] of wanted) out.push(`${key}: ${value}`)
  return `---${eol}${out.join(eol)}${eol}---${rest}`
}

/**
 * Set one skill's invocation mode, enabling it first when it was archived.
 *
 * @param dir - absolute skill directory inside a managed root.
 * @param mode - one of {@link INVOCATION_MODES}.
 * @param roots - managed roots; the directory must be inside one of them.
 * @returns the resulting mode and whether the file moved.
 */
export function setInvocation(dir, mode, roots) {
  if (!INVOCATION_MODES.includes(mode)) throw fail('bad-mode', String(mode))
  const owner = owningRoot(dir, roots)
  if (owner === undefined) throw fail('protected-path', dir)
  // A linked skill's files belong to whatever installed it: rewriting its
  // frontmatter would edit the link target.
  if (isLinked(dir)) throw fail('linked-skill', dir)
  const meta = readSkillMeta(dir)
  if (meta === null) throw fail('skill-not-found', dir)

  if (mode === 'off') {
    // Already archived is success, not an error: the UI's switch can arrive
    // twice, and a repeat should not surface a failure.
    if (meta.disabled) return { path: dir, mode, disabled: true, changed: false }
    setDisabled(dir, true, roots)
    return { path: dir, mode, disabled: true, changed: true }
  }

  const enabledPath = join(dir, SKILL_FILE)
  // A disabled skill is rewritten while it is still archived, then renamed
  // back. Enabling first and failing to parse the frontmatter afterwards would
  // leave a half-applied change: the skill is live again with the old mode.
  const sourcePath = meta.disabled ? join(dir, SKILL_FILE + DISABLED_SUFFIX) : enabledPath
  const text = readFileSync(sourcePath, 'utf8')
  const next = rewriteFrontmatter(text, MODE_KEYS[mode], LEGACY_INVOCATION_KEYS)
  if (next !== text) writeFileSync(sourcePath, next, 'utf8')
  if (meta.disabled) setDisabled(dir, false, roots)
  return { path: dir, mode, disabled: false, changed: meta.disabled || next !== text }
}

/**
 * Minimal frontmatter reader: enough for the fields the UI shows.
 *
 * Handles YAML block scalars (`>-`, `|`, `|-`, `>`) as well as plain values,
 * because a folded multi-line `description` is common: reading only the first
 * line would show the literal `>-` marker instead of the text.
 */
function readFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (match === null) return {}
  const out = {}
  const lines = match[1].split(/\r?\n/u)
  for (let index = 0; index < lines.length; index += 1) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/u.exec(lines[index])
    if (field === null) continue
    const key = field[1]
    const raw = field[2].trim()

    // A block scalar continues on the following, more-indented lines.
    const block = /^([>|])([+-]?)$/u.exec(raw)
    if (block !== null) {
      const collected = []
      for (let next = index + 1; next < lines.length; next += 1) {
        const line = lines[next]
        if (line.trim() === '') {
          collected.push('')
          continue
        }
        if (!/^\s+/u.test(line)) break
        collected.push(line.trim())
        index = next
      }
      const joined = block[1] === '>'
        ? collected.join(' ').replace(/\s+/gu, ' ').trim()
        : collected.join('\n').trim()
      if (key === 'name' || key === 'description') out[key] = joined
      continue
    }

    if (key === 'name' || key === 'description') {
      out[key] = raw.replace(/^['"]|['"]$/gu, '')
    } else if (raw === 'true' || raw === 'false') {
      out[key] = raw === 'true'
    }
  }
  return {
    name: typeof out.name === 'string' && out.name !== '' ? out.name : undefined,
    description: typeof out.description === 'string' ? out.description : undefined,
    disableModelInvocation: out['disable-model-invocation'],
    userInvocable: out['user-invocable'],
  }
}

/**
 * Read one skill's instructions for the detail pane.
 *
 * The body is the part after the frontmatter, because the pane already prints
 * `name` and `description` as its own heading; repeating the raw YAML block
 * would show the same facts twice, once unformatted. A disabled skill still
 * resolves: the file is on disk as SKILL.md.disabled, and hiding its text would
 * leave the pane empty for exactly the skills a user is deciding whether to
 * re-enable.
 *
 * @param dir Absolute skill directory inside a managed root.
 * @param roots Managed roots; the directory must be inside one of them.
 * @returns The document plus the facts the pane prints beside it.
 */
export function readSkillDocument(dir, roots) {
  if (owningRoot(dir, roots) === undefined) throw fail('protected-path', dir)
  for (const file of [SKILL_FILE, SKILL_FILE + DISABLED_SUFFIX]) {
    const path = join(dir, file)
    if (!existsSync(path)) continue
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      throw fail('skill-not-found', dir)
    }
    // Drop the opening `---` block; its fields are already on screen.
    const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/u, '')
    const truncated = body.length > SKILL_READ_LIMIT
    const info = dirInfo(dir)
    return {
      path: dir,
      // The pane shows which filename this came from: for a disabled skill the
      // `.disabled` suffix is the visible evidence of what the toggle did.
      file,
      body: truncated ? body.slice(0, SKILL_READ_LIMIT) : body,
      truncated,
      bytes: Buffer.byteLength(text, 'utf8'),
      size: info.size,
      fileCount: info.files,
    }
  }
  throw fail('skill-not-found', dir)
}

/** Directory size and file count, for the row detail line. */function dirInfo(dir) {
  let size = 0
  let files = 0
  const visited = new Set()
  const walk = (current) => {
    // Never follow a link while measuring: a junction inside a skill could
    // point at a foreign tree (or back at an ancestor) and would make the
    // listing read and count files outside the managed roots forever.
    let here
    try {
      here = realpathSync.native(current)
    } catch {
      return
    }
    const key = process.platform === 'win32' ? here.toLowerCase() : here
    if (visited.has(key)) return
    visited.add(key)
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(current, entry.name)
      // The dirent answer covers Node-created junctions (whose lstat says
      // false on Windows); lstat covers the ones an external tool made. Both
      // are O(1), unlike re-listing the parent for every child.
      if (entry.isSymbolicLink()) continue
      try {
        if (lstatSync(path).isSymbolicLink()) continue
      } catch {
        continue
      }
      try {
        const info = statSync(path)
        if (info.isDirectory()) walk(path)
        else {
          size += info.size
          files += 1
        }
      } catch {
        /* unreadable entry */
      }
    }
  }
  walk(dir)
  return { size, files }
}

/**
 * Detect whether a skill directory is a link rather than a real directory.
 *
 * A directory junction must be disabled through its own owner, because
 * renaming or deleting inside it acts on the link target instead of this
 * skill root.
 *
 * Two probes are needed on Windows: `lstat().isSymbolicLink()` is true for
 * junctions made by external tools but FALSE for junctions Node itself
 * creates, while the `readdir` dirent tags those as symbolic links. Either
 * signal is treated as a link.
 */
export function isLinked(dir, dirent) {
  // A caller that already has the directory entry (listSkills) passes it in:
  // re-listing the parent for every skill would read the whole directory once
  // per entry.
  if (dirent !== undefined && dirent.isSymbolicLink()) return true
  try {
    if (lstatSync(dir).isSymbolicLink()) return true
  } catch {
    return false
  }
  if (dirent !== undefined) return false
  try {
    const parent = dirname(dir)
    const name = basename(dir)
    const entry = readdirSync(parent, { withFileTypes: true }).find((item) => item.name === name)
    return entry !== undefined && entry.isSymbolicLink()
  } catch {
    return false
  }
}

/**
 * Every managed skill, both enabled and disabled.
 * @param workspaces Absolute workspace directories.
 * @param options Root overrides; see {@link managedRoots}.
 */
export function listSkills(workspaces = [], options = {}) {
  const roots = options.roots ?? managedRoots(workspaces, options)
  const includeSizes = options.sizes !== false
  const skills = []
  for (const entry of roots) {
    let dirents
    try {
      dirents = readdirSync(entry.root, { withFileTypes: true })
    } catch {
      continue // root absent or unreadable
    }
    for (const dirent of dirents) {
      // An in-flight transfer is not a skill yet: its files are still arriving.
      if (isStagingName(dirent.name)) continue
      const dir = join(entry.root, dirent.name)
      // A junction reports isDirectory() === false and isSymbolicLink() === true,
      // so both cases must be admitted here.
      const linked = isLinked(dir, dirent)
      if (!dirent.isDirectory() && !linked) continue
      let isDir = false
      try {
        isDir = statSync(dir).isDirectory()
      } catch {
        continue // broken link
      }
      if (!isDir) continue
      const meta = readSkillMeta(dir)
      if (meta === null) continue
      // `/list` skips the recursive size walk: it is refreshed often and the
      // detail pane asks for one skill at a time through /document instead.
      const info = includeSizes ? dirInfo(dir) : null
      skills.push({
        ...meta,
        scope: entry.scope,
        root: entry.root,
        linked,
        size: info === null ? null : info.size,
        fileCount: info === null ? null : info.files,
      })
    }
  }
  skills.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  return skills
}

/**
 * Toggle one skill by renaming SKILL.md to SKILL.md.disabled and back.
 *
 * The DSH filesystem provider only reads `SKILL.md` (directory skills) or
 * `*.md` files directly inside a root, so a `.disabled` suffix removes the
 * skill from the catalog without moving anything. The catalog watcher picks
 * the rename up without a restart.
 */
export function setDisabled(target, disabled, roots) {
  const owner = owningRoot(target, roots)
  if (owner === undefined) throw fail('protected-path', target)
  if (isLinked(target)) throw fail('linked-skill', target)
  const meta = readSkillMeta(target)
  if (meta === null) throw fail('skill-not-found', target)
  const enabled = join(target, SKILL_FILE)
  const disabledPath = join(target, SKILL_FILE + DISABLED_SUFFIX)
  if (disabled === true) {
    if (existsSync(disabledPath)) throw fail('already-disabled', target)
    if (!existsSync(enabled)) throw fail('skill-not-found', target)
    renameSync(enabled, disabledPath)
  } else {
    if (existsSync(enabled)) return { path: target, disabled: false }
    if (!existsSync(disabledPath)) throw fail('skill-not-found', target)
    renameSync(disabledPath, enabled)
  }
  return { path: target, disabled }
}

/**
 * Moves one skill directory into the trash beside its own root.
 *
 * Linked skills are refused outright. Moving the link itself would be safe,
 * but the trash is later purged with `rmSync(..., { recursive: true })`, and a
 * recursive delete that follows a junction or symlink destroys the link
 * TARGET — an external tool's install directory — rather than the link. There
 * is no safe second half to offer, so neither half is offered.
 */
export function moveToTrash(target, roots) {
  const owner = owningRoot(target, roots)
  if (owner === undefined) throw fail('protected-path', target)
  if (isLinked(target)) throw fail('linked-skill', target)
  const meta = readSkillMeta(target)
  if (meta === null) throw fail('skill-not-found', target)
  const trash = join(dirname(owner.root), TRASH_DIR_NAME)
  mkdirSync(trash, { recursive: true })
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const destination = join(trash, `${basename(target)}.${id}`)
  renameSync(target, destination)
  return {
    id,
    name: meta.name,
    originalPath: target,
    trashPath: destination,
    scope: owner.scope,
    deletedAt: Date.now(),
  }
}

/** Restores a trashed skill to its original path. */
export function restoreFromTrash(entry) {
  if (existsSync(entry.originalPath)) throw fail('target-exists', entry.originalPath)
  mkdirSync(dirname(entry.originalPath), { recursive: true })
  renameSync(entry.trashPath, entry.originalPath)
  return entry
}

/**
 * Removes a trashed skill directory for good.
 *
 * Defence in depth: `moveToTrash` already refuses linked skills, but an entry
 * could survive from an older build, so a link reaching this point is unlinked
 * instead of being deleted recursively. On Windows a DIRECTORY junction must be
 * removed with `rmdirSync`; `unlinkSync` fails there with EPERM, and
 * `rmSync(recursive)` would delete the target's contents.
 */
export function purgeTrash(entry) {
  if (isLinked(entry.trashPath)) {
    try {
      rmdirSync(entry.trashPath)
    } catch {
      unlinkSync(entry.trashPath) // a non-directory link
    }
  } else {
    rmSync(entry.trashPath, { recursive: true, force: true })
  }
  return entry
}

/** Remove trash directories left behind by an earlier run. */
export function sweepTrash(roots) {
  const parents = new Set(roots.map((entry) => dirname(entry.root)))
  for (const parent of parents) {
    for (const trashName of [TRASH_DIR_NAME, ...LEGACY_TRASH_DIR_NAMES]) {
      const trash = join(parent, trashName)
      try {
        rmSync(trash, { recursive: true, force: true })
      } catch {
        /* absent or locked */
      }
    }
  }
}

/** Create an error carrying a stable code for the HTTP layer. */
export function fail(code, detail) {
  const error = new Error(code)
  error.code = code
  if (detail !== undefined) error.detail = detail
  return error
}

/* ------------------------------------------------------------------ *
 * Moving and copying a skill between managed roots
 * ------------------------------------------------------------------ */

/** A unique staging directory name inside `root`, never a real skill name. */
function stagingFor(root, name, kind) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  return join(norm(root), `${name}.${kind}-${id}`)
}

/**
 * Remove a directory without ever following a link.
 *
 * `rmSync(recursive)` walks into a Windows junction and deletes the link
 * TARGET, which for a linked skill is some other tool's install directory. This
 * walker unlinks links instead of descending, so a stray link anywhere under a
 * skill cannot take a foreign directory with it.
 */
export function removeTree(target, dirent) {
  const linked = dirent === undefined ? isLinked(target) : dirent.isSymbolicLink()
  if (linked) {
    try {
      rmdirSync(target) // a directory junction: EPERM for unlinkSync
    } catch {
      try {
        unlinkSync(target)
      } catch {
        /* already gone */
      }
    }
    return
  }
  let info
  try {
    info = statSync(target)
  } catch {
    return
  }
  if (!info.isDirectory()) {
    try {
      unlinkSync(target)
    } catch {
      /* already gone */
    }
    return
  }
  let entries = []
  try {
    entries = readdirSync(target, { withFileTypes: true })
  } catch {
    entries = []
  }
  for (const entry of entries) removeTree(join(target, entry.name), entry)
  try {
    rmdirSync(target)
  } catch {
    /* locked or already gone */
  }
}

/**
 * Assert a staged copy holds the same amount of data as its source.
 *
 * A copy that ran out of space or was interrupted can leave a directory tree
 * that looks complete — the skill file exists, it is just shorter. Comparing
 * the file count and total bytes catches that before the skill gets its real
 * name.
 */
function verifyCopy(source, staged, expected) {
  const found = dirInfo(staged)
  const skillPresent = existsSync(join(staged, SKILL_FILE))
    || existsSync(join(staged, SKILL_FILE + DISABLED_SUFFIX))
  if (!skillPresent) throw fail('copy-incomplete', staged)
  if (found.files !== expected.files || found.size !== expected.size) {
    throw fail('copy-incomplete', staged)
  }
}

/** Translate a filesystem failure into one of this module's stable codes. */
function mapTransferError(error, detail) {
  if (error?.code === 'target-exists' || error?.code === 'copy-incomplete') return error
  const wrapped = new Error(error?.code === 'ENOSPC' ? 'no-space' : 'transfer-failed')
  wrapped.code = wrapped.message
  wrapped.detail = detail
  wrapped.cause = error
  return wrapped
}

/**
 * Move or copy one skill into another managed root.
 *
 * A move is a rename when both roots share a volume — atomic, no data copied —
 * and falls back to copy-verify-delete only when the rename reports `EXDEV`.
 * A copy always writes the tree under a staging name first, so a refresh that
 * lands mid-transfer never sees a half-written skill.
 *
 * Both kinds refuse an existing destination name. Overwriting would silently
 * discard a skill the user cannot see from here, and this feature deliberately
 * does no content comparison to decide whether that would be safe.
 *
 * @param dir - absolute skill directory inside a managed root.
 * @param targetRoot - destination managed root.
 * @param roots - managed roots; both sides must be inside one of them.
 * @param kind - `move` or `copy`.
 * @param io - test seam: `{ rename?, copy? }` replacing the fs primitives, used
 *   to exercise the cross-device and failure paths without real volumes.
 */
export function transferSkill(dir, targetRoot, roots, kind, io = {}) {
  const rename = io.rename ?? renameSync
  const copy = io.copy ?? cpSync
  const owner = owningRoot(dir, roots)
  if (owner === undefined) throw fail('protected-path', dir)
  // A linked skill's files belong to whatever installed it; moving or copying
  // it would either break the link or duplicate another tool's tree.
  if (isLinked(dir)) throw fail('linked-skill', dir)
  const meta = readSkillMeta(dir)
  if (meta === null) throw fail('skill-not-found', dir)

  const destinationRoot = rootFor(targetRoot, roots)
  if (destinationRoot === undefined) throw fail('bad-scope', targetRoot)
  // A project whose directory was deleted, renamed, or moved must not be
  // recreated just to receive a skill: that would resurrect the stale
  // workspace record as an empty directory outside the user's tree.
  if (destinationRoot.scope === 'project') {
    const projectRoot = destinationRoot.projectRoot ?? destinationRoot.root
    let usable = false
    try {
      usable = statSync(projectRoot).isDirectory()
    } catch {
      usable = false
    }
    if (!usable) throw fail('target-missing', projectRoot)
  }

  const name = basename(dir)
  const destination = join(norm(destinationRoot.root), name)
  if (norm(destination).toLowerCase() === norm(dir).toLowerCase()) {
    // Already where the caller wants it: success without touching the disk.
    return { path: dir, kind, changed: false, alreadyThere: true }
  }
  if (existsSync(destination)) throw fail('target-exists', destination)

  const expected = dirInfo(dir)
  mkdirSync(dirname(destination), { recursive: true })

  if (kind === 'move') {
    // Same volume: a single rename straight into place. Staging the move with
    // a second rename and then cleaning "staging" on failure would delete the
    // user's only copy when that second rename failed.
    let moved = false
    try {
      rename(dir, destination)
      moved = true
    } catch (error) {
      if (error?.code !== 'EXDEV') throw mapTransferError(error, dir)
    }
    if (moved) {
      return {
        path: destination,
        kind,
        changed: true,
        from: dir,
        name,
        sourceRemoved: true,
      }
    }
  }

  // Copy, and the cross-device fallback for a move: write under a staging name
  // first so a reader never sees a half-written skill.
  const staging = stagingFor(destinationRoot.root, name, kind === 'copy' ? 'copying' : 'moving')
  try {
    copy(dir, staging, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
    verifyCopy(dir, staging, expected)
    rename(staging, destination)
  } catch (error) {
    // The source was never touched on this path; only the staging tree is
    // removed. For the EXDEV move it is still the destination-side copy.
    removeTree(staging)
    throw mapTransferError(error, dir)
  }

  // The source only disappears once the destination is renamed into place, so a
  // failure above always leaves the skill intact where it started.
  if (kind === 'move') removeTree(dir)
  return {
    path: destination,
    kind,
    changed: true,
    from: dir,
    name,
    sourceRemoved: kind === 'move',
  }
}

/** Clear staging directories a crashed or interrupted transfer left behind. */
export function cleanTemporaries(roots) {
  for (const entry of roots) {
    let dirents
    try {
      dirents = readdirSync(entry.root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const dirent of dirents) {
      if (!isStagingName(dirent.name)) continue
      removeTree(join(entry.root, dirent.name), dirent)
    }
  }
}
