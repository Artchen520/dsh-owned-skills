/**
 * @module dsh-owned-skills
 *
 * Host half of the DSH owned-skills manager: lists, disables, and deletes the
 * skills DSH itself owns (user level and project level), and nothing else.
 *
 * Every route passes the DSH connection service's admission first
 * (`connection.requestRejection`), so a request is only served when it carries
 * a live authenticated Peer. A loopback-only check is kept as defence in
 * depth, but it is not the access boundary: any page open in the user's
 * browser can reach 127.0.0.1, and a `text/plain` POST is a CORS simple
 * request, so the origin never proves who is calling.
 *
 * Routes (loopback only, and admitted by the host):
 *   GET  /api/owned-skills/list     → { skills, roots, workspaces }
 *   GET  /api/owned-skills/document?path=…  → instructions for the detail pane
 *   POST /api/owned-skills/mode     { path, mode } → manual | auto | both | off
 *   POST /api/owned-skills/disable  { path } → archive SKILL.md
 *   POST /api/owned-skills/enable   { path } → restore SKILL.md
 *   POST /api/owned-skills/delete   { path } → move to session trash
 *   GET  /api/owned-skills/trash    → restorable deletions
 *   POST /api/owned-skills/restore  { id }
 *   POST /api/owned-skills/purge    { id }
 */
import { statSync } from 'node:fs'
import {
  INVOCATION_MODES, listSkills, managedRoots, moveToTrash, purgeTrash, readSkillDocument,
  restoreFromTrash, rootFor, setDisabled, setInvocation, sweepTrash,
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
 * Ask the DSH connection service whether the request may proceed.
 *
 * `requestRejection` is the host's own Host/Origin fence plus a live
 * authenticated Peer: it answers 401 or 403 to refuse, and undefined to admit.
 * The service is read per request rather than injected — this cordis applies
 * only the array form of `inject`, and a host that does not expose the service
 * cannot authenticate a caller at all, so every request is refused instead of
 * falling back to the peer address, which is the very check that a page in the
 * user's browser can satisfy.
 *
 * @returns the status to refuse with, or undefined when the request is admitted.
 */
export function admissionRejection(ctx, req) {
  const connection = ctx.get?.('connection') ?? ctx.connection
  if (connection === undefined || typeof connection.requestRejection !== 'function') return 403
  try {
    // The service reads `headers` only; a node:http request satisfies that.
    return connection.requestRejection({ headers: req.headers ?? {} })
  } catch (error) {
    ctx.logger?.warn?.(error)
    return 403
  }
}

function readJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_000_000) {
        rejectBody(new Error('body-too-large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (raw.trim() === '') return resolveBody({})
      try {
        resolveBody(JSON.parse(raw))
      } catch {
        rejectBody(new Error('bad-json'))
      }
    })
    req.on('error', rejectBody)
  })
}

/** Registered workspace directories, used to find project-level skill roots. */
function workspaceDirectories(ctx) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return []
  try {
    return registry.list()
      .map((workspace) => workspace.path)
      .filter((path) => typeof path === 'string' && path !== '')
  } catch {
    return []
  }
}

function snapshot(ctx) {
  const workspaces = workspaceDirectories(ctx)
  const roots = managedRoots(workspaces).map((entry) => ({
    root: entry.root,
    scope: entry.scope,
    label: entry.label,
    exists: isDirectory(entry.root),
  }))
  return { skills: listSkills(workspaces), roots }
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
      return 404
    case 'target-exists':
    case 'already-disabled':
      return 409
    default:
      return 500
  }
}

function handler(ctx, route) {
  return async (req, res) => {
    // The peer address only proves the request came from this machine; the
    // host decides whether it carries a credential that may act.
    if (!trusted(req)) return send(res, 403, { error: 'forbidden' })
    const rejection = admissionRejection(ctx, req)
    if (rejection !== undefined) return send(res, rejection, { error: 'forbidden' })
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

export { INVOCATION_MODES, listSkills, managedRoots, readSkillDocument, rootFor, setInvocation }

// The loader's `unwrapExports` prefers `default`, so Config must ride this
// object too: it is the copy cordis validates with and the copy `dsh-settings`
// describes to the Plugins page.
export default { name, inject, apply, Config }
