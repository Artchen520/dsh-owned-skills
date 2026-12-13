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
  existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync,
  rmdirSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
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
  return absolute.endsWith(sep) && absolute.length > 1 ? absolute.slice(0, -1) : absolute
}

/** True when `child` is `parent` itself or lives inside it. */
export function isInside(parent, child) {
  const p = norm(parent)
  const c = norm(child)
  if (p === c) return true
  const withSep = p.endsWith(sep) ? p : p + sep
  return c.startsWith(withSep)
}

/**
 * Build the managed root list.
 * @param workspaces Absolute workspace directories to scan for project skills.
 * @param options Overrides for tests; `home` replaces the resolved DSH root.
 */
export function managedRoots(workspaces = [], options = {}) {
  const roots = []
  const seen = new Set()
  const push = (root, scope, label) => {
    const key = norm(root).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    roots.push({ root: norm(root), scope, label })
  }
  const home = options.home ?? dshHome()
  push(join(home, 'skills'), 'user', 'DSH 用户级')
  for (const workspace of workspaces) {
    if (typeof workspace !== 'string' || workspace === '') continue
    push(join(workspace, '.dsh', 'skills'), 'project', 'DSH 项目级')
  }
  return roots
}

/** Return the managed root containing `target`, or undefined when outside all of them. */
export function rootFor(target, roots) {
  return roots.find((entry) => isInside(entry.root, target))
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
  const owner = rootFor(dir, roots)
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

  // Enabling is a rename; the frontmatter is rewritten on whichever file is
  // now in place.
  if (meta.disabled) setDisabled(dir, false, roots)
  const enabledPath = join(dir, SKILL_FILE)
  const text = readFileSync(enabledPath, 'utf8')
  const next = rewriteFrontmatter(text, MODE_KEYS[mode], LEGACY_INVOCATION_KEYS)
  if (next !== text) writeFileSync(enabledPath, next, 'utf8')
  return { path: dir, mode, disabled: false, changed: true }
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
  if (rootFor(dir, roots) === undefined) throw fail('protected-path', dir)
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
    return {
      path: dir,
      // The pane shows which filename this came from: for a disabled skill the
      // `.disabled` suffix is the visible evidence of what the toggle did.
      file,
      body: truncated ? body.slice(0, SKILL_READ_LIMIT) : body,
      truncated,
      bytes: Buffer.byteLength(text, 'utf8'),
    }
  }
  throw fail('skill-not-found', dir)
}

/** Directory size and file count, for the row detail line. */function dirInfo(dir) {
  let size = 0
  let files = 0
  const walk = (current) => {
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(current, entry.name)
      // statSync follows junctions; a broken link or denied path is skipped.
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
export function isLinked(dir) {
  try {
    if (lstatSync(dir).isSymbolicLink()) return true
  } catch {
    return false
  }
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
  const roots = managedRoots(workspaces, options)
  const skills = []
  for (const entry of roots) {
    let dirents
    try {
      dirents = readdirSync(entry.root, { withFileTypes: true })
    } catch {
      continue // root absent or unreadable
    }
    for (const dirent of dirents) {
      const dir = join(entry.root, dirent.name)
      // A junction reports isDirectory() === false and isSymbolicLink() === true,
      // so both cases must be admitted here.
      const linked = isLinked(dir)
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
      const info = dirInfo(dir)
      skills.push({
        ...meta,
        scope: entry.scope,
        root: entry.root,
        linked,
        size: info.size,
        fileCount: info.files,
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
  const owner = rootFor(target, roots)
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
  const owner = rootFor(target, roots)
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
