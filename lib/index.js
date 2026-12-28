/**
 * @module dsh-owned-skills
 *
 * Host half of the DSH owned-skills manager: lists, disables, and deletes the
 * skills DSH itself owns (user level and project level), and nothing else.
 *
 * Every route passes the DSH connection service's admission first
 * (`auth: 'required'`), so a request is only served when it carries a live
 * authenticated Peer. DSH resolves that policy itself, through
 * `webserver/authorize`, before the handler runs; this module does not ask the
 * Connection service directly, because 0.3 removed the imperative form of the
 * same question. A loopback-only check is kept as defence in depth, but it is
 * not the access boundary: any page open in the user's browser can reach
 * 127.0.0.1, and a `text/plain` POST is a CORS simple request, so the origin
 * never proves who is calling.
 *
 * Routes (loopback only, and admitted by the host):
 *   GET  /api/owned-skills/list     → { skills, roots, workspaces }
 *   GET  /api/owned-skills/document?path=…  → instructions for the detail pane
 *   POST /api/owned-skills/mode     { path, mode } → manual | auto | both | off
 *   POST /api/owned-skills/move     { path, target } → move into another root
 *   POST /api/owned-skills/copy     { path, target } → copy into another root
 *   POST /api/owned-skills/disable  { path } → archive SKILL.md
 *   POST /api/owned-skills/enable   { path } → restore SKILL.md
 *   POST /api/owned-skills/delete   { path } → move to session trash
 *   GET  /api/owned-skills/trash    → restorable deletions
 *   POST /api/owned-skills/restore  { id }
 *   POST /api/owned-skills/purge    { id }
 */
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  INVOCATION_MODES, cleanTemporaries, fail, listSkills, managedRoots, moveToTrash, purgeTrash,
  readSkillDocument, resolveProjectRoot, restoreFromTrash, rootFor, setDisabled, setInvocation,
  sweepTrash, transferSkill,
} from './roots.js'
import { Config } from './config.js'

export { Config }

export const name = 'owned-skills'
// This cordis only reads the array form: an object such as
// `{ required, optional }` is accepted without error but never applies the
// plugin, so `connection` is resolved per request with `ctx.get` instead. That
// is also the safer shape here — a host without the service must still load
// the plugin and then refuse its routes, not fail to mount.
export const inject = ['webServer']

const PREFIX = '/api/owned-skills'

/** Deletions that this run can still restore, newest first. */
const trash = new Map()

function send(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

/** Loopback-only: this plugin mutates the user's skill directories. */
function trusted(req) {
  const remote = String(req.socket?.remoteAddress ?? '')
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
}

/**
 * How this plugin asks the host to authenticate a request.
 *
 * DSH 0.3 replaced the imperative `connection.requestRejection(headers)` with
 * a declarative one: a route states an auth policy and the WebServer resolves
 * it before dispatch, asking Connection through `webserver/authorize`. The old
 * method no longer exists in 0.3, and calling it made every request 403.
 *
 * `required` is the WebServer default and exactly what this plugin wants: a
 * live authenticated Peer, with Connection's own Host/Origin fence applied
 * first. It is written out rather than omitted so the intent survives a change
 * of that default, and so a host that offers no decision at all answers 503
 * instead of quietly serving the routes anonymously.
 */
export const ROUTE_AUTH = 'required'

function readJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    let aborted = false
    req.on('data', (chunk) => {
      if (aborted) return
      size += chunk.length
      if (size > 1_000_000) {
        aborted = true
        // Drain the rest instead of destroying the request: destroying it makes
        // the response impossible to write, so the caller would get a dropped
        // connection rather than the 413 this code promises.
        const error = new Error('body-too-large')
        error.code = 'body-too-large'
        chunks.length = 0
        rejectBody(error)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (aborted) return
      const raw = Buffer.concat(chunks).toString('utf8')
      if (raw.trim() === '') return resolveBody({})
      try {
        resolveBody(JSON.parse(raw))
      } catch {
        const error = new Error('bad-json')
        error.code = 'bad-json'
        rejectBody(error)
      }
    })
    req.on('error', (error) => {
      if (!aborted) rejectBody(error)
    })
  })
}

/**
 * Registered workspaces, used to find project-level skill roots.
 *
 * The record form keeps each workspace's id and title so the UI can name a
 * project instead of printing a path, and so a copy request can address a
 * project without the browser inventing a directory.
 *
 * DSH 0.4 made a workspace own an environment instead of a directory
 * (storage-domain v3): `Workspace.path` no longer exists, and the main
 * directory is read from the registry's environments by the workspace's
 * `defaultEnvironmentId`. A workspace whose environment cannot be resolved is
 * skipped rather than turned into a pathless record.
 */
function workspaceDirectories(ctx) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return []
  try {
    const environments = registry.environments
    if (environments === undefined || typeof environments.mainDirectory !== 'function') return []
    return registry.list()
      .filter((workspace) => typeof workspace?.defaultEnvironmentId === 'string'
        && workspace.defaultEnvironmentId !== '')
      .map((workspace) => {
        let path = null
        try {
          path = environments.mainDirectory(workspace.defaultEnvironmentId)
        } catch {
          return null
        }
        if (typeof path !== 'string' || path === '') return null
        return {
          path,
          id: typeof workspace.id === 'string' ? workspace.id : null,
          title: typeof workspace.title === 'string' && workspace.title !== ''
            ? workspace.title
            : path,
        }
      })
      .filter((entry) => entry !== null)
  } catch {
    return []
  }
}

function snapshot(ctx) {
  const workspaces = workspaceDirectories(ctx)
  const managed = managedRoots(workspaces)
  const roots = managed.map((entry) => ({
    root: entry.root,
    scope: entry.scope,
    label: entry.label,
    title: entry.title ?? entry.label,
    projectRoot: entry.projectRoot ?? null,
    workspaceId: entry.workspaceId ?? null,
    exists: rootIsUsable(entry),
  }))
  // The list skips per-skill directory sizing; /document computes it for the
  // one skill the detail pane is showing.
  return { skills: listSkills(workspaces, { roots: managed, sizes: false }), roots }
}

/**
 * Whether a managed root can receive a skill.
 *
 * This is deliberately NOT `exists(<root>)`. A project root is
 * `<projectRoot>/.dsh/skills`, and a project that has never held a skill does
 * not have that directory yet — a normal state, since the first copy creates
 * it. Marking those as missing warned about every registered project at once
 * and taught the user to ignore the warning.
 *
 * What actually blocks a transfer is the PROJECT directory being gone: a
 * workspace that was deleted, renamed, or moved. The directory skill roots
 * themselves are always writable — they are created on demand.
 */
function rootIsUsable(entry) {
  if (entry.scope === 'project') return isDirectory(entry.projectRoot ?? entry.root)
  return true
}

/** Whether a root directory is present and readable. */
function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function statusFor(error) {
  switch (error?.code) {
    case 'protected-path':
    case 'linked-skill':
      return 403
    case 'skill-not-found':
    case 'target-missing':
      return 404
    case 'method-not-allowed':
      return 405
    case 'target-exists':
    case 'already-disabled':
    case 'copy-incomplete':
      return 409
    case 'bad-scope':
    case 'bad-request':
    case 'bad-mode':
    case 'no-frontmatter':
    case 'bad-json':
      return 400
    case 'body-too-large':
      return 413
    case 'no-space':
      return 507
    default:
      return 500
  }
}

function handler(ctx, route) {
  return async (req, res, peer) => {
    // The WebServer has already resolved this route's `auth` policy before
    // dispatching, so `peer` is present exactly when the host admitted the
    // caller. Absent it, refuse rather than fall back to the peer address: a
    // page in the user's own browser can reach 127.0.0.1 too.
    if (peer === undefined) return send(res, 403, { error: 'forbidden' })
    // Kept as defence in depth: loopback agrees with the Host/Origin fence
    // Connection applied, and a mismatch means something forwarded the
    // request from elsewhere.
    if (!trusted(req)) return send(res, 403, { error: 'forbidden' })
    try {
      const result = await route(req)
      send(res, 200, result)
    } catch (error) {
      const status = statusFor(error)
      if (status === 500) ctx.logger?.warn?.(error)
      send(res, status, { error: error?.code ?? 'failed', detail: error?.detail ?? null })
    }
  }
}

function requirePath(body) {
  if (typeof body?.path !== 'string' || body.path === '') {
    const error = new Error('expected { path }')
    error.code = 'bad-request'
    throw error
  }
  return body.path
}

function requireId(body) {
  if (typeof body?.id !== 'string' || body.id === '') {
    const error = new Error('expected { id }')
    error.code = 'bad-request'
    throw error
  }
  return body.id
}

function requireMode(body) {
  const mode = body?.mode
  if (typeof mode !== 'string' || !INVOCATION_MODES.includes(mode)) {
    const error = new Error(`expected { mode: ${INVOCATION_MODES.join(' | ')} }`)
    error.code = 'bad-request'
    throw error
  }
  return mode
}

/**
 * Resolve the `target` of a move or copy request to one managed root.
 *
 * The browser names a scope, not a path: `{ scope: 'user' }` or
 * `{ scope: 'project', workspaceId }`. Accepting a raw directory would turn
 * this route into an arbitrary-location writer, so the target is always looked
 * up in the roots the host itself derived.
 *
 * @returns the managed root the skill should land in.
 */
function requireTarget(body, roots) {
  const target = body?.target
  if (target === null || typeof target !== 'object') {
    throw fail('bad-request', 'expected { target: { scope } }')
  }
  if (target.scope === 'user') {
    const user = roots.find((entry) => entry.scope === 'user')
    if (user === undefined) throw fail('bad-scope', 'user')
    return requireUsableTarget(user)
  }
  if (target.scope === 'project') {
    // A host whose workspace registry is missing publishes project roots with
    // no id. Such a root is still addressable by the exact path this host
    // derived — never by an arbitrary one, because the value is only ever
    // matched against, not used as a destination.
    const wanted = typeof target.root === 'string' && target.root !== ''
      ? resolve(target.root).toLowerCase()
      : null
    const project = roots.find((entry) => entry.scope === 'project' && (
      target.workspaceId !== undefined
        ? entry.workspaceId === target.workspaceId
        : wanted !== null
          ? entry.root.toLowerCase() === wanted
          : false
    ))
    if (project === undefined) throw fail('bad-scope', String(target.workspaceId ?? 'project'))
    return requireUsableTarget(project)
  }
  throw fail('bad-scope', String(target.scope))
}

/**
 * Refuse a destination root that cannot receive a skill.
 *
 * A project is usable when its PROJECT directory still exists; the skill root
 * below it is created on demand. `requireTarget` looks the root up in the
 * host-derived list, and this check keeps a deleted or renamed project from
 * being silently recreated by `mkdirSync(recursive)` inside a transfer.
 */
function requireUsableTarget(entry) {
  if (entry.scope === 'project' && !isDirectory(entry.projectRoot ?? entry.root)) {
    throw fail('target-missing', entry.projectRoot ?? entry.root)
  }
  return entry
}

/**
 * Read one query parameter off a request URL.
 *
 * The detail pane sends the skill path here rather than in a body: this is a
 * read, so it stays a GET, and the path is the only argument.
 */
function queryParam(req, name) {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const value = url.searchParams.get(name)
    return value === null ? undefined : value
  } catch {
    return undefined
  }
}

export function apply(ctx) {
  const rootsNow = () => managedRoots(workspaceDirectories(ctx))

  // A fresh host run starts with an empty trash: leftover directories from the
  // previous run cannot be restored through this UI anyway.
  sweepTrash(rootsNow())
  // A transfer interrupted by a crash or a killed host would leave its staging
  // directory behind; it is never a real skill, so clear it on startup.
  cleanTemporaries(rootsNow())

  /**
   * Tell connected browsers the skill catalog moved under them.
   *
   * `skills/change` is not a forwarded event, so the browser's `/` menu cache
   * never hears it and would keep showing a disabled or deleted skill until a
   * manual reload. `plugin-manager/changed` IS forwarded, and ui-skill already
   * drops every cached catalog when it arrives — so announcing the change there
   * refreshes the picker without a page reload.
   */
  const announce = () => {
    try {
      ctx.emit('plugin-manager/changed', { reason: 'install' })
    } catch (error) {
      ctx.logger?.warn?.(error)
    }
  }

  const register = (path, method, run) => {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path,
      // Declared on the route, not negotiated inside the handler: DSH 0.3
      // resolves authentication before dispatch and passes the admitted Peer
      // through, which is also what makes a host without a decision answer 503
      // rather than treat the route as public.
      auth: ROUTE_AUTH,
      handler: handler(ctx, async (req) => {
        if (req.method !== method) {
          const error = new Error('method not allowed')
          error.code = 'method-not-allowed'
          throw error
        }
        return await run(req)
      }),
    }), `owned-skills: ${method} ${path}`)
  }

  register(`${PREFIX}/list`, 'GET', async () => snapshot(ctx))

  register(`${PREFIX}/document`, 'GET', async (req) => {
    const target = queryParam(req, 'path')
    if (target === undefined || target === '') {
      const error = new Error('expected ?path=')
      error.code = 'bad-request'
      throw error
    }
    return readSkillDocument(target, rootsNow())
  })

  register(`${PREFIX}/mode`, 'POST', async (req) => {
    const body = await readJson(req)
    const target = requirePath(body)
    const mode = requireMode(body)
    const result = setInvocation(target, mode, rootsNow())
    announce()
    return result
  })

  /*
   * Moving and copying are deliberately narrow: a destination that already
   * holds the same name is refused, never merged or overwritten. The user
   * deletes that skill first, in this same UI, where they can see what it is.
   */
  for (const kind of ['move', 'copy']) {
    register(`${PREFIX}/${kind}`, 'POST', async (req) => {
      const body = await readJson(req)
      const source = requirePath(body)
      const destination = requireTarget(body, rootsNow())
      const result = transferSkill(source, destination.root, rootsNow(), kind)
      announce()
      return { ...result, target: destination.root }
    })
  }

  register(`${PREFIX}/disable`, 'POST', async (req) => {
    const body = await readJson(req)
    const target = requirePath(body)
    const result = setDisabled(target, true, rootsNow())
    announce()
    return result
  })

  register(`${PREFIX}/enable`, 'POST', async (req) => {
    const body = await readJson(req)
    const target = requirePath(body)
    const result = setDisabled(target, false, rootsNow())
    announce()
    return result
  })

  register(`${PREFIX}/delete`, 'POST', async (req) => {
    const body = await readJson(req)
    const target = requirePath(body)
    const entry = moveToTrash(target, rootsNow())
    trash.set(entry.id, entry)
    announce()
    return { ok: true, id: entry.id, name: entry.name, path: entry.originalPath }
  })

  register(`${PREFIX}/trash`, 'GET', async () => ({
    deleted: [...trash.values()].sort((a, b) => b.deletedAt - a.deletedAt),
  }))

  register(`${PREFIX}/restore`, 'POST', async (req) => {
    const body = await readJson(req)
    const id = requireId(body)
    const entry = trash.get(id)
    if (entry === undefined) {
      const error = new Error('unknown id')
      error.code = 'skill-not-found'
      throw error
    }
    restoreFromTrash(entry)
    trash.delete(id)
    announce()
    return { ok: true, name: entry.name, path: entry.originalPath }
  })

  register(`${PREFIX}/purge`, 'POST', async (req) => {
    const body = await readJson(req)
    const id = requireId(body)
    const entry = trash.get(id)
    if (entry === undefined) {
      const error = new Error('unknown id')
      error.code = 'skill-not-found'
      throw error
    }
    purgeTrash(entry)
    trash.delete(id)
    announce()
    return { ok: true, id }
  })
}

/**
 * Re-publish the root-level helpers this module has always exported.
 *
 * They ride the import above rather than a second `export … from` line:
 * re-exporting the same names twice makes every importer see a duplicate
 * export, and the plugin would still load while those symbols read as
 * undefined through some bundlers.
 */
export {
  INVOCATION_MODES, listSkills, managedRoots, readSkillDocument, resolveProjectRoot, rootFor,
  setInvocation, transferSkill,
}

// The loader's `unwrapExports` prefers `default`, so Config must ride this
// object too: it is the copy cordis validates with and the copy `dsh-settings`
// describes to the Plugins page.
export default { name, inject, apply, Config }
