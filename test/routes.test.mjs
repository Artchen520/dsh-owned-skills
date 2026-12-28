// The move and copy routes, driven end to end against a stub host.
//
// The unit tests in roots.test.mjs pin the filesystem behaviour; these pin the
// contract the browser relies on: which root a named scope resolves to, what a
// refused destination answers with, and that a caller cannot name a directory
// of its own choosing.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { EventEmitter } from 'node:events'

import { apply } from '../lib/index.js'

/**
 * What the WebServer passes a handler whose route policy was satisfied: a live
 * authenticated Peer. The stub only needs the cancellation signal the handler
 * never reads, because these tests exercise the filesystem contract rather than
 * the fence.
 */
const ADMITTED_PEER = { signal: { aborted: false } }

/**
 * A host stub with one registered workspace per project, plus a webServer that
 * records the handlers `apply` registers.
 */
function host() {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-routes-'))
  const home = join(root, 'home')
  const projects = {}
  const workspaces = []
  for (const [id, title] of [['ws-a', 'Alpha'], ['ws-b', 'Beta']]) {
    const path = join(root, title.toLowerCase())
    mkdirSync(join(path, '.git'), { recursive: true })
    mkdirSync(join(path, '.dsh', 'skills'), { recursive: true })
    projects[id] = join(path, '.dsh', 'skills')
    // DSH 0.4: a workspace owns an environment and carries no `path`; the main
    // directory is resolved through the registry's environments table.
    workspaces.push({ id, title, defaultEnvironmentId: `env-${id}` })
  }
  // The user root lives outside the projects, as it does in a real profile.
  mkdirSync(join(home, 'skills'), { recursive: true })

  const routes = new Map()
  const events = []
  const ctx = {
    logger: { warn: () => {} },
    effect: (factory) => factory(),
    emit: (name, payload) => { events.push({ name, payload }) },
    get: (name) => {
      if (name === 'workspaceRegistry') {
        return {
          list: () => workspaces,
          // DSH 0.4: the registry exposes an environments table; a workspace's
          // main directory is resolved through its defaultEnvironmentId.
          environments: {
            mainDirectory: (environmentId) => {
              const workspace = workspaces.find((w) => w.defaultEnvironmentId === environmentId)
              if (workspace === undefined) throw new Error('environment-unknown')
              return join(root, workspace.title.toLowerCase())
            },
          },
        }
      }
      return undefined
    },
    webServer: {
      // The WebServer records the declared policy and, in `dispatch` below,
      // passes the admitted Peer exactly as the real one does.
      register: ({ path, handler, auth }) => { routes.set(path, { handler, auth }) },
    },
  }

  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  apply(ctx)

  return {
    root,
    events,
    projects,
    userRoot: join(home, 'skills'),
    /** Create `<root>/<name>/SKILL.md`, the directory-bundle shape DSH reads. */
    write(root, name, body = 'body\n') {
      const dir = join(root, name)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: fixture\n---\n\n${body}`)
    },
    /** POST one route and return its status plus decoded body. */
    post(path, body) {
      const route = routes.get(`/api/owned-skills${path}`)
      assert.ok(route !== undefined, `route ${path} is registered`)
      assert.equal(route.auth, 'required', `${path} requires an admitted peer`)
      const handler = route.handler
      const req = new EventEmitter()
      req.method = 'POST'
      req.url = `/api/owned-skills${path}`
      req.headers = { host: '127.0.0.1:3080' }
      req.socket = { remoteAddress: '127.0.0.1' }
      const res = {
        status: 0,
        payload: null,
        writeHead(status) { this.status = status },
        end(text) { this.payload = text === undefined ? null : JSON.parse(text) },
      }
      const done = new Promise((resolve) => {
        res.end = (text) => {
          res.payload = text === undefined ? null : JSON.parse(text)
          resolve()
        }
      })
      handler(req, res, ADMITTED_PEER)
      // The body arrives after the handler attaches its listeners.
      process.nextTick(() => {
        const raw = JSON.stringify(body)
        req.emit('data', Buffer.from(raw, 'utf8'))
        req.emit('end')
      })
      return done.then(() => ({ status: res.status, body: res.payload }))
    },
    /** POST a raw (possibly invalid) body through the same handler. */
    postRaw(path, raw) {
      const route = routes.get(`/api/owned-skills${path}`)
      assert.ok(route !== undefined, `route ${path} is registered`)
      const req = new EventEmitter()
      req.method = 'POST'
      req.url = `/api/owned-skills${path}`
      req.headers = { host: '127.0.0.1:3080' }
      req.socket = { remoteAddress: '127.0.0.1' }
      const res = { status: 0, payload: null, writeHead(status) { this.status = status } }
      const done = new Promise((resolve) => {
        res.end = (text) => {
          res.payload = text === undefined ? null : JSON.parse(text)
          resolve()
        }
      })
      route.handler(req, res, ADMITTED_PEER)
      process.nextTick(() => {
        req.emit('data', Buffer.from(raw, 'utf8'))
        req.emit('end')
      })
      return done.then(() => ({ status: res.status, body: res.payload }))
    },
    /** GET one route and return its status plus decoded body. */
    get(path) {
      const route = routes.get(`/api/owned-skills${path}`)
      assert.ok(route !== undefined, `route ${path} is registered`)
      const handler = route.handler
      const req = new EventEmitter()
      req.method = 'GET'
      req.url = `/api/owned-skills${path}`
      req.headers = { host: '127.0.0.1:3080' }
      req.socket = { remoteAddress: '127.0.0.1' }
      const res = { status: 0, payload: null, writeHead(status) { this.status = status } }
      const done = new Promise((resolve) => {
        res.end = (text) => {
          res.payload = text === undefined ? null : JSON.parse(text)
          resolve()
        }
      })
      handler(req, res, ADMITTED_PEER)
      return done.then(() => ({ status: res.status, body: res.payload }))
    },
    dispose() {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      rmSync(root, { recursive: true, force: true })
    },
  }
}

test('moving to the user scope relocates the skill there', async () => {
  const h = host()
  try {
    h.write(h.projects['ws-a'], 'demo', 'alpha body\n')
    const result = await h.post('/move', {
      path: join(h.projects['ws-a'], 'demo'),
      target: { scope: 'user' },
    })

    assert.equal(result.status, 200)
    assert.equal(result.body.kind, 'move')
    assert.equal(result.body.path, join(h.userRoot, 'demo'))
    assert.ok(readFileSync(join(h.userRoot, 'demo', 'SKILL.md'), 'utf8').includes('alpha body'))
  } finally {
    h.dispose()
  }
})

test('copying to a named project lands in that project root', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.post('/copy', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'ws-b' },
    })

    assert.equal(result.status, 200)
    assert.equal(result.body.path, join(h.projects['ws-b'], 'demo'))
    assert.equal(result.body.target, h.projects['ws-b'])
  } finally {
    h.dispose()
  }
})

test('an occupied destination answers 409 and names the path in the way', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo', 'user\n')
    h.write(h.projects['ws-a'], 'demo', 'project\n')
    const result = await h.post('/copy', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'ws-a' },
    })

    assert.equal(result.status, 409)
    assert.equal(result.body.error, 'target-exists')
    assert.equal(result.body.detail, join(h.projects['ws-a'], 'demo'))
  } finally {
    h.dispose()
  }
})

test('a caller cannot name an arbitrary destination directory', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.post('/move', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'ws-a', root: tmpdir() },
    })
    // The id wins over the path, so the request is served against ws-a rather
    // than wherever the caller pointed.
    assert.equal(result.status, 200)
    assert.equal(result.body.path, join(h.projects['ws-a'], 'demo'))
  } finally {
    h.dispose()
  }
})

test('an unknown workspace id is a bad scope, not a silent no-op', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.post('/copy', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'nope' },
    })
    assert.equal(result.status, 400)
    assert.equal(result.body.error, 'bad-scope')
  } finally {
    h.dispose()
  }
})

test('an unknown scope kind is refused', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.post('/copy', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'somewhere' },
    })
    assert.equal(result.status, 400)
    assert.equal(result.body.error, 'bad-scope')
  } finally {
    h.dispose()
  }
})

test('a missing target object is a bad request', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.post('/copy', { path: join(h.userRoot, 'demo') })
    assert.equal(result.status, 400)
    assert.equal(result.body.error, 'bad-request')
  } finally {
    h.dispose()
  }
})

test('a skill outside the managed roots is refused with 403', async () => {
  const h = host()
  try {
    const result = await h.post('/copy', {
      path: join(h.root, 'nowhere'),
      target: { scope: 'user' },
    })
    assert.equal(result.status, 403)
    assert.equal(result.body.error, 'protected-path')
  } finally {
    h.dispose()
  }
})

test('the list route reports each root with a title and project root', async () => {
  const h = host()
  try {
    // The browser builds its scope filter out of these fields, so they have to
    // survive the JSON boundary rather than exist only inside the host.
    const list = await h.get('/list')
    const projects = list.body.roots.filter((root) => root.scope === 'project')
    assert.deepEqual(projects.map((root) => root.title).sort(), ['Alpha', 'Beta'])
    assert.deepEqual(projects.map((root) => root.workspaceId).sort(), ['ws-a', 'ws-b'])
    for (const root of projects) {
      assert.equal(root.projectRoot, dirname(root.root).replace(/[\\/]\.dsh$/u, ''))
      assert.equal(root.exists, true)
    }
    const user = list.body.roots.find((root) => root.scope === 'user')
    assert.equal(user.projectRoot, null, 'the user root has no project to name')
  } finally {
    h.dispose()
  }
})

test('workspaces resolve through environments, never through a path field', async () => {
  const root = mkdtempSync(join(tmpdir(), 'owned-skills-envs-'))
  const home = join(root, 'home')
  try {
    mkdirSync(join(home, 'skills'), { recursive: true })
    const legacy = join(root, 'legacy')
    const orphan = join(root, 'orphan')
    mkdirSync(join(legacy, '.dsh', 'skills'), { recursive: true })
    mkdirSync(join(orphan, '.dsh', 'skills'), { recursive: true })

    const workspaces = [
      // The 0.3 record shape: no environment, only a path. The host must not
      // read it, or a 0.4 registry that happens to carry a stale field would
      // resurrect a directory the registry no longer accounts.
      { id: 'ws-old', title: 'Legacy', path: legacy },
      // The 0.4 record shape with a resolvable environment.
      { id: 'ws-ok', title: 'Ok', defaultEnvironmentId: 'env-ok' },
      // The 0.4 record shape whose environment the registry no longer knows:
      // startup refuses this state, but a defensive host skips it instead of
      // crashing the whole listing.
      { id: 'ws-orphan', title: 'Orphan', defaultEnvironmentId: 'env-gone' },
    ]
    const environments = {
      mainDirectory: (environmentId) => {
        if (environmentId === 'env-ok') return join(root, 'ok-project')
        throw new Error('environment-unknown')
      },
    }

    const routes = new Map()
    const ctx = {
      logger: { warn: () => {} },
      effect: (factory) => factory(),
      emit: () => {},
      get: (name) => {
        if (name === 'workspaceRegistry') return { list: () => workspaces, environments }
        return undefined
      },
      webServer: { register: ({ path, handler }) => { routes.set(path, { handler }) } },
    }
    const previousHome = process.env.DSH_HOME
    process.env.DSH_HOME = home
    apply(ctx)
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome

    mkdirSync(join(root, 'ok-project', '.dsh', 'skills'), { recursive: true })

    const res = { status: 0, payload: null, writeHead(s) { this.status = s } }
    const done = new Promise((resolve) => {
      res.end = (text) => { res.payload = JSON.parse(text); resolve() }
    })
    const entry = routes.get('/api/owned-skills/list')
    entry.handler(
      { method: 'GET', url: '/api/owned-skills/list', headers: {}, socket: { remoteAddress: '127.0.0.1' } },
      res,
      ADMITTED_PEER,
    )
    await done

    const projects = res.payload.roots.filter((r) => r.scope === 'project')
    assert.deepEqual(projects.map((r) => r.workspaceId), ['ws-ok'],
      'legacy path records and unknown environments are skipped, only resolvable ones remain')
    assert.equal(projects[0].title, 'Ok')
    assert.equal(projects[0].projectRoot, join(root, 'ok-project'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a project without a skill directory yet is still a usable destination', async () => {
  const h = host()
  try {
    // The fixture creates `<project>/.dsh/skills` for both workspaces; remove
    // one so the project looks like one that has never held a skill. That is
    // the normal state and must not read as "directory missing": the first
    // copy creates the root.
    rmSync(h.projects['ws-b'], { recursive: true, force: true })

    const list = await h.get('/list')
    const beta = list.body.roots.find((root) => root.workspaceId === 'ws-b')
    assert.equal(beta.exists, true, 'an absent skill root is not a missing project')

    // And it really is a working destination.
    h.write(h.userRoot, 'demo')
    const result = await h.post('/copy', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'ws-b' },
    })
    assert.equal(result.status, 200)
  } finally {
    h.dispose()
  }
})

test('a project whose directory is gone is reported as unusable', async () => {
  const h = host()
  try {
    // A workspace record can outlive its directory — deleted, renamed, or moved
    // on disk. That is the one case worth warning about.
    rmSync(h.root ? join(h.root, 'beta') : '', { recursive: true, force: true })
    const list = await h.get('/list')
    const beta = list.body.roots.find((root) => root.workspaceId === 'ws-b')
    assert.equal(beta.exists, false)

    // And it cannot receive a skill: recreating the deleted project just to
    // hold the skill would be a silent write outside the user's live tree.
    h.write(h.userRoot, 'demo')
    const moved = await h.post('/move', {
      path: join(h.userRoot, 'demo'),
      target: { scope: 'project', workspaceId: 'ws-b' },
    })
    assert.equal(moved.status, 404)
    assert.equal(moved.body.error, 'target-missing')
    assert.ok(readFileSync(join(h.userRoot, 'demo', 'SKILL.md'), 'utf8').includes('body'),
      'the source is untouched')
  } finally {
    h.dispose()
  }
})

test('a body that is not JSON answers 400 with a stable code', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const result = await h.postRaw('/mode', 'not json')
    assert.equal(result.status, 400)
    assert.equal(result.body.error, 'bad-json')
  } finally {
    h.dispose()
  }
})

test('an oversized body answers 413 rather than dropping the connection', async () => {
  const h = host()
  try {
    h.write(h.userRoot, 'demo')
    const large = JSON.stringify({ path: 'x', mode: 'both', padding: 'x'.repeat(1_100_000) })
    const result = await h.postRaw('/mode', large)
    assert.equal(result.status, 413)
    assert.equal(result.body.error, 'body-too-large')
  } finally {
    h.dispose()
  }
})

test('a wrong HTTP method answers 405 rather than 500', async () => {
  const h = host()
  try {
    const result = await h.get('/mode')
    assert.equal(result.status, 405)
    assert.equal(result.body.error, 'method-not-allowed')
  } finally {
    h.dispose()
  }
})
