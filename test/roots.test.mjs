// Round-trip tests for the managed-root logic, on throwaway fixtures.
import assert from 'node:assert/strict'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import {
  DISABLED_SUFFIX, INVOCATION_MODES, LEGACY_TRASH_DIR_NAMES, SKILL_FILE, TRASH_DIR_NAME,
  cleanTemporaries, isInside, isStagingName, listSkills, managedRoots, modeOf, moveToTrash,
  purgeTrash, readSkillDocument, removeTree, resolveProjectRoot, restoreFromTrash,
  rewriteFrontmatter, setDisabled, setInvocation, sweepTrash, transferSkill,
} from '../lib/roots.js'

/** Build an isolated workspace plus an isolated DSH home. */
function fixture() {
  const workspace = mkdtempSync(join(tmpdir(), 'owned-skills-test-'))
  const home = mkdtempSync(join(tmpdir(), 'owned-skills-home-'))
  const skillDir = join(workspace, '.dsh', 'skills', 'demo')
  mkdirSync(skillDir, { recursive: true })
  writeFileSync(
    join(skillDir, SKILL_FILE),
    '---\nname: demo\ndescription: fixture\ndisable-model-invocation: true\n---\n\nbody\n',
  )
  return {
    workspace,
    home,
    skillDir,
    roots: managedRoots([workspace], { home }),
    list: () => listSkills([workspace], { home }),
    dispose() {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(home, { recursive: true, force: true })
    },
  }
}

test('managed roots cover only the DSH user and project directories', () => {
  const f = fixture()
  try {
    assert.deepEqual(f.roots.map((root) => root.scope), ['user', 'project'])
    assert.ok(f.roots.some((root) => root.root === join(f.workspace, '.dsh', 'skills')))
    assert.ok(!f.roots.some((root) => root.root.includes('.agents')))
  } finally {
    f.dispose()
  }
})

test('listed metadata reflects the frontmatter', () => {
  const f = fixture()
  try {
    const [skill] = f.list()
    assert.equal(skill.name, 'demo')
    assert.equal(skill.description, 'fixture')
    assert.equal(skill.disabled, false)
    assert.equal(skill.modelInvocable, false)
    assert.equal(skill.path, f.skillDir)
  } finally {
    f.dispose()
  }
})

test('disable renames in place and enable restores the file', () => {
  const f = fixture()
  try {
    setDisabled(f.skillDir, true, f.roots)
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE + DISABLED_SUFFIX)))
    assert.ok(!existsSync(join(f.skillDir, SKILL_FILE)))
    assert.equal(f.list()[0].disabled, true)

    setDisabled(f.skillDir, false, f.roots)
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE)))
    assert.equal(f.list()[0].disabled, false)
  } finally {
    f.dispose()
  }
})

test('delete moves to trash, restore brings it back, purge removes it', () => {
  const f = fixture()
  try {
    const entry = moveToTrash(f.skillDir, f.roots)
    assert.ok(!existsSync(f.skillDir))
    assert.equal(f.list().length, 0)

    restoreFromTrash(entry)
    assert.ok(existsSync(f.skillDir))

    const again = moveToTrash(f.skillDir, f.roots)
    purgeTrash(again)
    assert.ok(!existsSync(f.skillDir))
  } finally {
    f.dispose()
  }
})

test('paths outside the managed roots are refused', () => {
  const f = fixture()
  try {
    assert.throws(() => setDisabled(f.workspace, true, f.roots), /protected-path/u)
    assert.throws(() => moveToTrash(tmpdir(), f.roots), /protected-path/u)
    assert.ok(!isInside(join(f.workspace, '.dsh', 'skills'), tmpdir()))
  } finally {
    f.dispose()
  }
})

test('a directory without SKILL.md is not a skill', () => {
  const f = fixture()
  try {
    mkdirSync(join(f.workspace, '.dsh', 'skills', 'not-a-skill'), { recursive: true })
    assert.equal(f.list().length, 1)
  } finally {
    f.dispose()
  }
})

test('a disabled skill can be named by its SKILL.md.disabled file', () => {
  const f = fixture()
  try {
    setDisabled(f.skillDir, true, f.roots)
    const [skill] = f.list()
    assert.equal(skill.disabled, true)
    assert.equal(skill.name, 'demo')
  } finally {
    f.dispose()
  }
})

test('a linked skill refuses both disable and delete, and the link target survives', (t) => {
  const f = fixture()
  try {
    // A real skill directory outside the managed roots, linked into the root.
    const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
    writeFileSync(join(outside, SKILL_FILE), '---\nname: linked\ndescription: external\n---\n\nbody\n')
    const linkPath = join(f.workspace, '.dsh', 'skills', 'linked')
    try {
      symlinkSync(outside, linkPath, 'junction')
    } catch {
      t.skip('junction creation not permitted here')
      rmSync(outside, { recursive: true, force: true })
      return
    }

    const linked = f.list().find((skill) => skill.name === 'linked')
    assert.ok(linked, 'linked skill should be listed')
    assert.equal(linked.linked, true)

    assert.throws(() => setDisabled(linkPath, true, f.roots), /linked-skill/u)
    assert.throws(() => moveToTrash(linkPath, f.roots), /linked-skill/u)

    // The external directory and its file must be untouched.
    assert.ok(existsSync(outside), 'link target directory must survive')
    assert.ok(existsSync(join(outside, SKILL_FILE)), 'link target SKILL.md must survive')

    rmSync(linkPath, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  } finally {
    f.dispose()
  }
})

test('a folded block description is read as text, not as the >- marker', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE), [
      '---',
      'name: folded',
      'description: >-',
      '  first part of the text,',
      '  continuing on the next line.',
      'user-invocable: true',
      '---',
      '',
      'body',
    ].join('\n'))
    const [skill] = f.list()
    assert.equal(skill.name, 'folded')
    assert.equal(skill.description, 'first part of the text, continuing on the next line.')
    assert.equal(skill.userInvocable, true)
  } finally {
    f.dispose()
  }
})

test('a literal block description keeps its line breaks', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE), [
      '---',
      'name: literal',
      'description: |',
      '  line one',
      '  line two',
      '---',
      '',
      'body',
    ].join('\n'))
    const [skill] = f.list()
    assert.equal(skill.description, 'line one\nline two')
  } finally {
    f.dispose()
  }
})

test('a quoted description keeps single-line semantics', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE), '---\nname: quoted\ndescription: "a plain value"\n---\n\nbody\n')
    const [skill] = f.list()
    assert.equal(skill.description, 'a plain value')
  } finally {
    f.dispose()
  }
})

test('a sweep clears both the current and the pre-2.0 trash directories', () => {
  const f = fixture()
  try {
    // The trash sits beside each skill root, not beside the workspace itself.
    const parents = f.roots.map((entry) => dirname(entry.root))
    const created = { current: [], legacy: [] }
    for (const parent of parents) {
      for (const [kind, name] of [
        ['current', TRASH_DIR_NAME],
        ['legacy', LEGACY_TRASH_DIR_NAMES[0]],
      ]) {
        const dir = join(parent, name)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'leftover.txt'), 'stale')
        created[kind].push(dir)
      }
    }

    sweepTrash(f.roots)

    for (const dir of [...created.current, ...created.legacy]) {
      assert.ok(!existsSync(dir), `${dir} should be gone`)
    }
  } finally {
    f.dispose()
  }
})

test('the current trash name is not also listed as a legacy name', () => {
  assert.ok(!LEGACY_TRASH_DIR_NAMES.includes(TRASH_DIR_NAME))
})

test('purging a trashed link removes only the link, never the target', () => {
  const f = fixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: linked\n---\n\nbody\n')
    const trashDir = join(f.workspace, '.dsh', '.dsh-owned-skills-trash')
    mkdirSync(trashDir, { recursive: true })
    const trashedLink = join(trashDir, 'linked.stale')
    symlinkSync(outside, trashedLink, 'junction')

    purgeTrash({ id: 'stale', trashPath: trashedLink })

    assert.ok(!existsSync(trashedLink), 'trashed link should be gone')
    assert.ok(existsSync(outside), 'link target must survive the purge')
    assert.ok(existsSync(join(outside, SKILL_FILE)), 'target file must survive the purge')
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('the detail document drops the frontmatter it would otherwise repeat', () => {
  const f = fixture()
  try {
    const doc = readSkillDocument(f.skillDir, f.roots)
    assert.equal(doc.file, SKILL_FILE)
    // The pane prints name and description as its own heading, so the raw YAML
    // block would show both again — once as unformatted text.
    assert.ok(!doc.body.includes('name: demo'))
    assert.ok(!doc.body.trimStart().startsWith('---'))
    assert.ok(doc.body.includes('body'))
    assert.equal(doc.truncated, false)
    // Bytes count the whole file, which is what the pane reports as its size.
    assert.ok(doc.bytes > doc.body.length)
  } finally {
    f.dispose()
  }
})

test('the detail document still resolves for a disabled skill', () => {
  const f = fixture()
  try {
    setDisabled(f.skillDir, true, f.roots)
    const doc = readSkillDocument(f.skillDir, f.roots)
    // The `.disabled` suffix is the visible evidence of what the toggle did, so
    // the pane names the file it read rather than always claiming SKILL.md.
    assert.equal(doc.file, SKILL_FILE + DISABLED_SUFFIX)
    assert.ok(doc.body.includes('body'))
  } finally {
    f.dispose()
  }
})

test('the detail document refuses a directory outside the managed roots', () => {
  const f = fixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: x\n---\n\nsecret\n')
    // Reading outside the roots would turn this route into a file browser.
    assert.throws(() => readSkillDocument(outside, f.roots), (error) => error.code === 'protected-path')
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('the detail document reports a directory with no SKILL.md', () => {
  const f = fixture()
  try {
    const empty = join(f.workspace, '.dsh', 'skills', 'empty')
    mkdirSync(empty, { recursive: true })
    assert.throws(() => readSkillDocument(empty, f.roots), (error) => error.code === 'skill-not-found')
  } finally {
    f.dispose()
  }
})

// ---------------------------------------------------------------- 调用方式

/** Read the skill file the fixture wrote, whatever state it is in. */
function frontmatterOf(dir) {
  for (const name of [SKILL_FILE, SKILL_FILE + DISABLED_SUFFIX]) {
    const path = join(dir, name)
    if (existsSync(path)) return readFileSync(path, 'utf8')
  }
  throw new Error('no skill file in ' + dir)
}

test('the four modes are the only accepted values', () => {
  assert.deepEqual(INVOCATION_MODES, ['off', 'manual', 'auto', 'both'])
})

test('modeOf projects the two DSH keys onto one mode', () => {
  assert.equal(modeOf(true, true, true), 'off', 'archived wins over any policy')
  assert.equal(modeOf(false, true, true), 'both')
  assert.equal(modeOf(false, true, false), 'auto')
  assert.equal(modeOf(false, false, true), 'manual')
  // Neither key allows it: the skill is unreachable, reported as manual because
  // that is the key actually set.
  assert.equal(modeOf(false, false, false), 'manual')
})

test('manual mode disables model invocation and keeps the / menu', () => {
  const f = fixture()
  try {
    setInvocation(f.skillDir, 'manual', f.roots)
    const text = frontmatterOf(f.skillDir)
    assert.match(text, /^disable-model-invocation: true$/mu)
    assert.match(text, /^user-invocable: true$/mu)
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'manual')
  } finally {
    f.dispose()
  }
})

test('auto mode enables the model and removes the / menu entry', () => {
  const f = fixture()
  try {
    setInvocation(f.skillDir, 'auto', f.roots)
    const text = frontmatterOf(f.skillDir)
    assert.match(text, /^disable-model-invocation: false$/mu)
    assert.match(text, /^user-invocable: false$/mu)
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'auto')
  } finally {
    f.dispose()
  }
})

test('both mode allows the model and the / menu', () => {
  const f = fixture()
  try {
    setInvocation(f.skillDir, 'both', f.roots)
    const text = frontmatterOf(f.skillDir)
    assert.match(text, /^disable-model-invocation: false$/mu)
    assert.match(text, /^user-invocable: true$/mu)
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'both')
  } finally {
    f.dispose()
  }
})

test('off archives the file and the mode survives the round trip', () => {
  const f = fixture()
  try {
    setInvocation(f.skillDir, 'manual', f.roots)
    const result = setInvocation(f.skillDir, 'off', f.roots)
    assert.equal(result.disabled, true)
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE + DISABLED_SUFFIX)))
    assert.ok(!existsSync(join(f.skillDir, SKILL_FILE)))

    // The archived file keeps its keys, so the pane can show what it will come
    // back as, and re-enabling restores the policy rather than a default.
    const archived = listSkills([f.workspace], { home: f.home })[0]
    assert.equal(archived.mode, 'off')

    setInvocation(f.skillDir, 'manual', f.roots)
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'manual')
  } finally {
    f.dispose()
  }
})

test('a write that changes a mode also promotes a disabled skill', () => {
  const f = fixture()
  try {
    setDisabled(f.skillDir, true, f.roots)
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'off')

    // Choosing an invocation mode implies wanting the skill available; leaving
    // it archived would make the choice look like it did nothing.
    const result = setInvocation(f.skillDir, 'both', f.roots)
    assert.equal(result.disabled, false)
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE)))
    assert.equal(listSkills([f.workspace], { home: f.home })[0].mode, 'both')
  } finally {
    f.dispose()
  }
})

test('turning a skill off twice is not an error', () => {
  const f = fixture()
  try {
    setInvocation(f.skillDir, 'off', f.roots)
    const again = setInvocation(f.skillDir, 'off', f.roots)
    // The UI's select can fire the same value on a re-render; a repeat must not
    // surface a failure the user cannot act on.
    assert.equal(again.changed, false)
    assert.equal(again.disabled, true)
  } finally {
    f.dispose()
  }
})

test('an unknown mode is refused before touching the file', () => {
  const f = fixture()
  try {
    const before = frontmatterOf(f.skillDir)
    assert.throws(() => setInvocation(f.skillDir, 'sometimes', f.roots),
      (error) => error.code === 'bad-mode')
    assert.equal(frontmatterOf(f.skillDir), before, 'the file is untouched')
  } finally {
    f.dispose()
  }
})

test('a mode change outside the managed roots is refused', () => {
  const f = fixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: x\n---\nbody\n')
    assert.throws(() => setInvocation(outside, 'manual', f.roots),
      (error) => error.code === 'protected-path')
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('a linked skill refuses a mode change', () => {
  const f = fixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: linked\n---\nbody\n')
    const link = join(f.workspace, '.dsh', 'skills', 'linked')
    symlinkSync(outside, link, 'junction')
    // Rewriting the target's frontmatter would edit the installing tool's copy.
    assert.throws(() => setInvocation(link, 'manual', f.roots),
      (error) => error.code === 'linked-skill')
    assert.ok(readFileSync(join(outside, SKILL_FILE), 'utf8').includes('name: linked'))
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('the legacy camelCase keys are replaced, not left beside the new ones', () => {
  // DSH's own parser throws on these names, so a file carrying one is broken
  // until a write replaces it.
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE),
      '---\nname: demo\ndescription: fixture\ndisableModelInvocation: true\nuserInvocable: false\n---\n\nbody\n')
    setInvocation(f.skillDir, 'both', f.roots)
    const text = frontmatterOf(f.skillDir)
    assert.ok(!text.includes('disableModelInvocation'), 'legacy key removed')
    assert.ok(!text.includes('userInvocable'), 'legacy key removed')
    assert.match(text, /^disable-model-invocation: false$/mu)
    assert.match(text, /^user-invocable: true$/mu)
  } finally {
    f.dispose()
  }
})

test('a mode write leaves every other frontmatter key alone', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE),
      '---\nname: demo\ndescription: >-\n  a folded\n  description\nmetadata:\n  version: "1.0"\n  owner: local\n---\n\nbody\n')
    setInvocation(f.skillDir, 'manual', f.roots)
    const text = frontmatterOf(f.skillDir)
    // Reflowing someone else's YAML would be an unasked-for edit to their file.
    assert.ok(text.includes('  a folded\n  description'), 'the folded scalar survives')
    assert.ok(text.includes('metadata:\n  version: "1.0"\n  owner: local'), 'nested keys survive')
    assert.ok(text.includes('name: demo'))
    assert.match(text, /^disable-model-invocation: true$/mu)
  } finally {
    f.dispose()
  }
})

test('rewriteFrontmatter adds keys a document did not declare', () => {
  const out = rewriteFrontmatter('---\nname: x\n---\nbody\n', [['user-invocable', 'false']])
  assert.match(out, /^user-invocable: false$/mu)
  assert.ok(out.endsWith('body\n'))
})

test('rewriteFrontmatter refuses a document with no frontmatter', () => {
  assert.throws(() => rewriteFrontmatter('just text\n', [['user-invocable', 'true']]),
    (error) => error.code === 'no-frontmatter')
})

test('rewriteFrontmatter keeps CRLF line endings', () => {
  const out = rewriteFrontmatter('---\r\nname: x\r\n---\r\nbody\r\n', [['user-invocable', 'true']])
  assert.ok(out.includes('\r\n'), 'the file keeps its own line endings')
  assert.ok(!/[^\r]\n/u.test(out.slice(0, out.indexOf('body'))), 'no bare LF creeps in')
})


/* ------------------------------------------------------------------ *
 * Moving and copying between roots
 * ------------------------------------------------------------------ */

/** A fixture with two registered workspaces, each with its own repository. */
function transferFixture() {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-transfer-'))
  const home = mkdtempSync(join(tmpdir(), 'owned-skills-th-'))
  const alpha = join(root, 'alpha')
  const beta = join(root, 'beta')
  for (const dir of [alpha, beta]) {
    mkdirSync(join(dir, '.git'), { recursive: true })
    mkdirSync(join(dir, '.dsh', 'skills'), { recursive: true })
  }
  const workspaces = [
    { path: alpha, id: 'ws-alpha', title: 'Alpha' },
    { path: beta, id: 'ws-beta', title: 'Beta' },
  ]
  const roots = managedRoots(workspaces, { home })
  const userRoot = roots.find((entry) => entry.scope === 'user').root
  const alphaRoot = roots.find((entry) => entry.workspaceId === 'ws-alpha').root
  const betaRoot = roots.find((entry) => entry.workspaceId === 'ws-beta').root

  const write = (dir, name, body = 'body\n') => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, SKILL_FILE), `---\nname: ${name}\ndescription: fixture\n---\n\n${body}`)
  }

  return {
    root,
    home,
    alpha,
    beta,
    roots,
    userRoot,
    alphaRoot,
    betaRoot,
    write,
    list: () => listSkills(workspaces, { home }),
    dispose() {
      rmSync(root, { recursive: true, force: true })
      rmSync(home, { recursive: true, force: true })
    },
  }
}

test('the project root is the nearest ancestor carrying a .git marker', () => {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-repo-'))
  try {
    const repo = join(root, 'repo')
    const nested = join(repo, 'packages', 'inner')
    mkdirSync(join(repo, '.git'), { recursive: true })
    mkdirSync(nested, { recursive: true })

    // DSH scans <projectRoot>/.dsh/skills, so a nested workspace must resolve
    // upward to the repository rather than to its own directory.
    assert.equal(resolveProjectRoot(nested), repo)
    assert.equal(resolveProjectRoot(repo), repo)

    const outside = join(root, 'loose')
    mkdirSync(outside, { recursive: true })
    assert.equal(resolveProjectRoot(outside), outside, 'no .git: the directory is the root')

    const workspace = mkdtempSync(join(root, 'ws-'))
    mkdirSync(join(root, 'wsx'), { recursive: true })
    assert.equal(resolveProjectRoot(workspace), workspace)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('two workspaces inside one repository collapse onto a single root', () => {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-repo2-'))
  try {
    const repo = join(root, 'repo')
    const left = join(repo, 'left')
    const right = join(repo, 'right')
    mkdirSync(join(repo, '.git'), { recursive: true })
    mkdirSync(left, { recursive: true })
    mkdirSync(right, { recursive: true })

    const roots = managedRoots([{ path: left, id: 'a', title: 'L' }, { path: right, id: 'b', title: 'R' }],
      { home: join(root, 'home') })
    const projects = roots.filter((entry) => entry.scope === 'project')
    assert.equal(projects.length, 1, 'the same repository is scanned once')
    assert.equal(projects[0].root, join(repo, '.dsh', 'skills'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('roots carry the workspace title and id the UI needs', () => {
  const f = transferFixture()
  try {
    const project = f.roots.find((entry) => entry.workspaceId === 'ws-alpha')
    assert.equal(project.title, 'Alpha')
    assert.equal(project.projectRoot, f.alpha)
    assert.equal(project.label, 'Alpha', 'the label names the project, not the scope')
    const user = f.roots.find((entry) => entry.scope === 'user')
    assert.equal(user.projectRoot, undefined, 'the user root has no project root')
  } finally {
    f.dispose()
  }
})

test('a move relocates the whole skill and leaves nothing behind', () => {
  const f = transferFixture()
  try {
    f.write(join(f.alphaRoot, 'demo'), 'demo')
    const source = join(f.alphaRoot, 'demo')
    const result = transferSkill(source, f.betaRoot, f.roots, 'move')

    assert.equal(result.kind, 'move')
    assert.equal(result.changed, true)
    assert.equal(result.path, join(f.betaRoot, 'demo'))
    assert.ok(!existsSync(source), 'the source directory is gone')
    assert.ok(existsSync(join(f.betaRoot, 'demo', SKILL_FILE)))

    const listed = f.list()
    assert.equal(listed.length, 1, 'still exactly one copy')
    assert.equal(listed[0].root, f.betaRoot)
  } finally {
    f.dispose()
  }
})

test('a copy leaves the source and produces an independent tree', () => {
  const f = transferFixture()
  try {
    f.write(join(f.userRoot, 'demo'), 'original\n')
    const source = join(f.userRoot, 'demo')
    const result = transferSkill(source, f.alphaRoot, f.roots, 'copy')

    assert.equal(result.changed, true)
    assert.ok(existsSync(join(source, SKILL_FILE)), 'the source survives')
    const copied = join(f.alphaRoot, 'demo', SKILL_FILE)
    assert.ok(existsSync(copied))

    // Independent means editing one does not touch the other.
    writeFileSync(copied, '---\nname: demo\ndescription: changed\n---\n\nother\n')
    assert.ok(readFileSync(join(source, SKILL_FILE), 'utf8').includes('original'))
  } finally {
    f.dispose()
  }
})

test('a transfer keeps the archived state and the invocation mode', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    setInvocation(source, 'manual', f.roots)
    setDisabled(source, true, f.roots)
    assert.ok(existsSync(join(source, SKILL_FILE + DISABLED_SUFFIX)))

    transferSkill(source, f.betaRoot, f.roots, 'copy')

    const copiedDir = join(f.betaRoot, 'demo')
    assert.ok(existsSync(join(copiedDir, SKILL_FILE + DISABLED_SUFFIX)),
      'a disabled skill stays disabled at the destination')
    const [skill] = f.list().filter((entry) => entry.root === f.betaRoot)
    assert.equal(skill.disabled, true)
    assert.equal(skill.mode, 'off')
  } finally {
    f.dispose()
  }
})

test('a copy keeps resource files beside SKILL.md', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    mkdirSync(join(source, 'templates'), { recursive: true })
    writeFileSync(join(source, 'templates', 'note.txt'), 'a resource\n')

    transferSkill(source, f.alphaRoot, f.roots, 'copy')
    assert.equal(readFileSync(join(f.alphaRoot, 'demo', 'templates', 'note.txt'), 'utf8'), 'a resource\n')
  } finally {
    f.dispose()
  }
})

test('a destination that already holds the name is refused, never overwritten', () => {
  const f = transferFixture()
  try {
    f.write(join(f.userRoot, 'demo'), 'user version\n')
    f.write(join(f.alphaRoot, 'demo'), 'project version\n')
    const before = readFileSync(join(f.alphaRoot, 'demo', SKILL_FILE), 'utf8')

    assert.throws(
      () => transferSkill(join(f.userRoot, 'demo'), f.alphaRoot, f.roots, 'copy'),
      (error) => error.code === 'target-exists',
    )
    assert.equal(readFileSync(join(f.alphaRoot, 'demo', SKILL_FILE), 'utf8'), before,
      'the existing skill is untouched')
    assert.ok(existsSync(join(f.userRoot, 'demo', SKILL_FILE)), 'the source is untouched')

    // A move over an occupied name is refused on the same terms.
    assert.throws(
      () => transferSkill(join(f.userRoot, 'demo'), f.alphaRoot, f.roots, 'move'),
      (error) => error.code === 'target-exists',
    )
    assert.ok(existsSync(join(f.userRoot, 'demo', SKILL_FILE)))
  } finally {
    f.dispose()
  }
})

test('a transfer to the root the skill already lives in changes nothing', () => {
  const f = transferFixture()
  try {
    f.write(join(f.alphaRoot, 'demo'), 'body\n')
    const source = join(f.alphaRoot, 'demo')
    const result = transferSkill(source, f.alphaRoot, f.roots, 'move')
    assert.equal(result.changed, false)
    assert.equal(result.alreadyThere, true)
    assert.ok(existsSync(join(source, SKILL_FILE)))
  } finally {
    f.dispose()
  }
})

test('a linked skill can neither be moved nor copied', (t) => {
  const f = transferFixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-ext-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: linked\ndescription: external\n---\n\nbody\n')
    const linkPath = join(f.alphaRoot, 'linked')
    try {
      symlinkSync(outside, linkPath, 'junction')
    } catch {
      t.skip('junction creation not permitted here')
      return
    }

    assert.throws(() => transferSkill(linkPath, f.betaRoot, f.roots, 'move'), /linked-skill/u)
    assert.throws(() => transferSkill(linkPath, f.betaRoot, f.roots, 'copy'), /linked-skill/u)

    // Defence in depth: even if a link reached the copy path, the target must
    // survive, because removeTree unlinks instead of descending.
    assert.ok(existsSync(join(outside, SKILL_FILE)), 'the link target is untouched')
    assert.ok(existsSync(linkPath), 'the link itself is untouched')
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('a path outside every managed root is refused', () => {
  const f = transferFixture()
  try {
    f.write(join(f.alphaRoot, 'demo'), 'body\n')
    assert.throws(() => transferSkill(f.alpha, f.betaRoot, f.roots, 'copy'), /protected-path/u)
    assert.throws(() => transferSkill(join(f.alphaRoot, 'demo'), tmpdir(), f.roots, 'copy'), /bad-scope/u)
  } finally {
    f.dispose()
  }
})

test('a staging directory left by an interrupted transfer is cleared on startup', () => {
  const f = transferFixture()
  try {
    const staged = join(f.alphaRoot, 'demo.moving-abc123')
    mkdirSync(staged, { recursive: true })
    writeFileSync(join(staged, SKILL_FILE), '---\nname: demo\ndescription: partial\n---\n')
    assert.equal(isStagingName('demo.moving-abc123'), true)
    assert.equal(isStagingName('demo'), false)

    // A half-written transfer must never be offered as a skill.
    assert.equal(f.list().filter((skill) => skill.name === 'demo').length, 0)

    cleanTemporaries(f.roots)
    assert.ok(!existsSync(staged), 'the staging directory is gone')
  } finally {
    f.dispose()
  }
})

test('removeTree unlinks a directory junction instead of deleting its target', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-rm-'))
  try {
    const target = join(root, 'target')
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, 'keep.txt'), 'keep me\n')
    const link = join(root, 'link')
    try {
      symlinkSync(target, link, 'junction')
    } catch {
      t.skip('junction creation not permitted here')
      return
    }

    removeTree(link)
    assert.ok(!existsSync(link), 'the link is removed')
    assert.ok(existsSync(join(target, 'keep.txt')), 'the target survives')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('removeTree deletes an ordinary tree completely', () => {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-rm2-'))
  try {
    const tree = join(root, 'tree')
    mkdirSync(join(tree, 'nested'), { recursive: true })
    writeFileSync(join(tree, 'a.txt'), 'a\n')
    writeFileSync(join(tree, 'nested', 'b.txt'), 'b\n')

    removeTree(tree)
    assert.ok(!existsSync(tree), 'the whole tree is gone')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a completed transfer leaves no staging directory behind', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    mkdirSync(join(source, 'resources'), { recursive: true })
    writeFileSync(join(source, 'resources', 'a.txt'), 'a\n')

    transferSkill(source, f.betaRoot, f.roots, 'copy')
    const leftovers = readdirSync(f.betaRoot).filter((name) => isStagingName(name))
    assert.deepEqual(leftovers, [], 'the staged tree was renamed, not left behind')
    assert.ok(existsSync(join(source, SKILL_FILE)), 'the source is intact')
  } finally {
    f.dispose()
  }
})

test('a refused transfer writes nothing at the destination', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    assert.throws(() => transferSkill(source, tmpdir(), f.roots, 'copy'), /bad-scope/u)

    const leftovers = readdirSync(f.betaRoot).filter((name) => isStagingName(name))
    assert.deepEqual(leftovers, [], 'nothing was staged')
    assert.equal(f.list().length, 1, 'only the original skill exists')
  } finally {
    f.dispose()
  }
})

test('a same-volume move whose rename fails leaves the source intact', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'precious\n')
    const before = readFileSync(join(source, SKILL_FILE), 'utf8')
    const io = {
      rename: () => { throw Object.assign(new Error('injected rename failure'), { code: 'EIO' }) },
    }
    assert.throws(() => transferSkill(source, f.betaRoot, f.roots, 'move', io),
      (error) => error.code === 'transfer-failed')
    assert.equal(readFileSync(join(source, SKILL_FILE), 'utf8'), before,
      'the only copy must not be deleted by a failed rename')
    assert.ok(!existsSync(join(f.betaRoot, 'demo')), 'nothing landed at the destination')
    const leftovers = readdirSync(f.betaRoot).filter((name) => isStagingName(name))
    assert.deepEqual(leftovers, [], 'no staging directory was left behind')
  } finally {
    f.dispose()
  }
})

test('a cross-device move copies, verifies, and only then removes the source', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    let calls = 0
    const io = {
      rename: (from, to) => {
        calls += 1
        // First rename: the source-to-destination attempt reports EXDEV, which
        // is what a move across volumes looks like. The second (staging to the
        // real destination name) is same-volume and succeeds.
        if (calls === 1) throw Object.assign(new Error('cross-device'), { code: 'EXDEV' })
        return renameSync(from, to)
      },
    }
    const result = transferSkill(source, f.betaRoot, f.roots, 'move', io)
    assert.equal(result.changed, true)
    assert.ok(!existsSync(source), 'the source is removed after the destination is in place')
    assert.ok(existsSync(join(f.betaRoot, 'demo', SKILL_FILE)))
  } finally {
    f.dispose()
  }
})

test('a cross-device move whose staging rename fails keeps the source', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    let calls = 0
    const io = {
      rename: () => {
        calls += 1
        if (calls === 1) throw Object.assign(new Error('cross-device'), { code: 'EXDEV' })
        throw Object.assign(new Error('injected second rename failure'), { code: 'EIO' })
      },
    }
    assert.throws(() => transferSkill(source, f.betaRoot, f.roots, 'move', io),
      (error) => error.code === 'transfer-failed')
    assert.ok(existsSync(join(source, SKILL_FILE)), 'the source survives')
    assert.ok(!existsSync(join(f.betaRoot, 'demo')), 'no half-built skill at the destination')
    const leftovers = readdirSync(f.betaRoot).filter((name) => isStagingName(name))
    assert.deepEqual(leftovers, [], 'the staging copy is cleaned up')
  } finally {
    f.dispose()
  }
})

test('a move to a project whose directory is gone is refused and not recreated', () => {
  const f = transferFixture()
  try {
    const source = join(f.userRoot, 'demo')
    f.write(source, 'body\n')
    rmSync(f.beta, { recursive: true, force: true })

    assert.throws(() => transferSkill(source, f.betaRoot, f.roots, 'move'),
      (error) => error.code === 'target-missing')
    assert.ok(!existsSync(f.beta), 'the deleted project is not resurrected')
    assert.ok(existsSync(join(source, SKILL_FILE)), 'the source is untouched')
  } finally {
    f.dispose()
  }
})

test('a linked intermediate directory is not a way out of the managed roots', (t) => {
  const f = fixture()
  const outside = mkdtempSync(join(tmpdir(), 'owned-skills-outside-'))
  try {
    writeFileSync(join(outside, SKILL_FILE), '---\nname: secret\ndescription: outside\n---\n\nsecret\n')
    const outerLink = join(f.workspace, '.dsh', 'skills', 'outer')
    try {
      symlinkSync(outside, outerLink, 'junction')
    } catch {
      t.skip('junction creation not permitted here')
      return
    }
    // A path THROUGH the link names the external tree; it must be refused just
    // like the external path itself.
    const throughLink = join(outerLink, 'inner')
    mkdirSync(join(outside, 'inner'), { recursive: true })
    writeFileSync(join(outside, 'inner', SKILL_FILE),
      '---\nname: secret\ndescription: outside\n---\n\nsecret\n')
    assert.throws(() => readSkillDocument(throughLink, f.roots),
      (error) => error.code === 'protected-path')
    assert.throws(() => setDisabled(throughLink, true, f.roots),
      (error) => error.code === 'protected-path')
  } finally {
    rmSync(outside, { recursive: true, force: true })
    f.dispose()
  }
})

test('a nested link inside a skill is not followed when measuring it', (t) => {
  const f = fixture()
  const big = mkdtempSync(join(tmpdir(), 'owned-skills-big-'))
  try {
    writeFileSync(join(big, 'data.bin'), Buffer.alloc(1024, 1))
    const nested = join(f.skillDir, 'linked-resources')
    try {
      symlinkSync(big, nested, 'junction')
    } catch {
      t.skip('junction creation not permitted here')
      return
    }
    const [skill] = f.list()
    assert.ok(skill.size < 1024, 'the external tree does not count toward the skill size')
  } finally {
    rmSync(big, { recursive: true, force: true })
    f.dispose()
  }
})

test('switching an archived skill on does not enable it when frontmatter is unusable', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, SKILL_FILE),
      '---\nname: demo\ndescription: fixture\n---\n\nbody\n')
    setDisabled(f.skillDir, true, f.roots)
    // Replace the archived file with one that has no frontmatter at all: the
    // mode write must fail, and the skill must stay archived rather than being
    // half-enabled with its old invocation keys.
    writeFileSync(join(f.skillDir, SKILL_FILE + DISABLED_SUFFIX), 'just text\n')
    assert.throws(() => setInvocation(f.skillDir, 'manual', f.roots),
      (error) => error.code === 'no-frontmatter')
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE + DISABLED_SUFFIX)),
      'the skill is still archived')
    assert.ok(!existsSync(join(f.skillDir, SKILL_FILE)), 'the skill was not enabled')
  } finally {
    f.dispose()
  }
})

test('a mode change rewrites an archived file before renaming it back', () => {
  const f = fixture()
  try {
    setDisabled(f.skillDir, true, f.roots)
    const result = setInvocation(f.skillDir, 'manual', f.roots)
    assert.equal(result.disabled, false)
    assert.ok(existsSync(join(f.skillDir, SKILL_FILE)))
    const text = readFileSync(join(f.skillDir, SKILL_FILE), 'utf8')
    assert.match(text, /^disable-model-invocation: true$/mu)
    assert.match(text, /^user-invocable: true$/mu)
  } finally {
    f.dispose()
  }
})

test('the list can skip the recursive size walk and the document reports it', () => {
  const f = fixture()
  try {
    writeFileSync(join(f.skillDir, 'extra.bin'), Buffer.alloc(2048, 2))
    const fast = listSkills([f.workspace], { home: f.home, sizes: false })
    assert.equal(fast.length, 1)
    assert.equal(fast[0].size, null, 'the fast listing does not measure the tree')
    assert.equal(fast[0].fileCount, null)

    const full = f.list()
    assert.ok(full[0].size >= 2048, 'the default listing still carries the size')
    assert.ok(full[0].fileCount >= 2, 'and the file count')

    const doc = readSkillDocument(f.skillDir, f.roots)
    assert.ok(doc.size >= 2048, 'the document carries its own size')
    assert.ok(doc.fileCount >= 2, 'and its file count')
  } finally {
    f.dispose()
  }
})
