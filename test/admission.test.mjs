// The route auth contract, on throwaway contexts.
//
// DSH 0.3 moved admission from an imperative call inside the handler
// (`connection.requestRejection(headers)`) to a declarative policy resolved by
// the WebServer before dispatch. These tests pin the new shape, because getting
// it wrong is silent: the routes register, the UI loads, and every request
// answers 403 while the plugin still reports itself active.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { ROUTE_AUTH, apply } from '../lib/index.js'

const here = dirname(fileURLToPath(import.meta.url))
const INDEX_PATH = join(here, '..', 'lib', 'index.js')

test('the route auth policy is the authenticated one', () => {
  // `anonymous` would let any page on this machine drive the plugin;
  // `deny` would make every route unreachable.
  assert.equal(ROUTE_AUTH, 'required')
})

test('every registered route declares the auth policy on itself', async () => {
  const source = await readFile(INDEX_PATH, 'utf8')
  // There is exactly one registration call site (the `register` helper), and it
  // must carry `auth`. Counting call sites keeps this honest if a second one is
  // ever added without the field.
  const sites = [...source.matchAll(/ctx\.webServer\.register\(\{/gu)]
  assert.equal(sites.length, 1, 'one registration call site, so one place carries the policy')
  const helper = source.slice(source.indexOf('const register = (path, method, run)'))
  assert.ok(/auth:\s*ROUTE_AUTH/u.test(helper.slice(0, 600)),
    'the helper passes auth to the WebServer')
})

test('the removed imperative admission call is gone', async () => {
  // `connection.requestRejection` does not exist in DSH 0.3. Leaving the call in
  // place type-checks and runs, and refuses every request with 403.
  const source = await readFile(INDEX_PATH, 'utf8')
  // Strip comments first: the module names the removed API in prose to explain
  // why it is absent, and that mention must not read as a call.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '')
  assert.ok(!/requestRejection/u.test(code),
    'the handler must not call the removed requestRejection API')
  assert.ok(!/admissionRejection/u.test(code), 'the old wrapper is gone too')
})

test('a handler invoked without an admitted peer refuses', async () => {
  const routes = new Map()
  const ctx = {
    logger: { warn: () => {} },
    effect: (factory) => factory(),
    emit: () => {},
    get: () => undefined,
    webServer: { register: ({ path, handler, auth }) => { routes.set(path, { handler, auth }) } },
  }
  apply(ctx)

  const entry = routes.get('/api/owned-skills/trash')
  assert.ok(entry !== undefined, 'the trash route registers')
  assert.equal(entry.auth, 'required')

  const res = { status: 0, payload: null, writeHead(s) { this.status = s } }
  const done = new Promise((resolve) => {
    res.end = (text) => { res.payload = JSON.parse(text); resolve() }
  })
  // A request that reached the handler without a Peer means the host did not
  // admit it; serving it would defeat the whole fence.
  entry.handler({ method: 'GET', url: '/api/owned-skills/trash', headers: {}, socket: { remoteAddress: '127.0.0.1' } }, res)
  await done

  assert.equal(res.status, 403)
  assert.equal(res.payload.error, 'forbidden')
})

test('an admitted pair still refuses a non-loopback origin', async () => {
  const routes = new Map()
  const ctx = {
    logger: { warn: () => {} },
    effect: (factory) => factory(),
    emit: () => {},
    get: () => undefined,
    webServer: { register: ({ path, handler }) => { routes.set(path, { handler }) } },
  }
  apply(ctx)

  const entry = routes.get('/api/owned-skills/trash')
  const res = { status: 0, payload: null, writeHead(s) { this.status = s } }
  const done = new Promise((resolve) => {
    res.end = (text) => { res.payload = JSON.parse(text); resolve() }
  })
  const peer = { signal: { aborted: false } }
  // The loopback check is defence in depth behind the host's own fence: a
  // request forwarded from another machine must not act on the disk.
  entry.handler({
    method: 'GET',
    url: '/api/owned-skills/trash',
    headers: {},
    socket: { remoteAddress: '192.168.1.20' },
  }, res, peer)
  await done

  assert.equal(res.status, 403)
  assert.equal(res.payload.error, 'forbidden')
})

test('an admitted loopback request reaches the route', async () => {
  const routes = new Map()
  const ctx = {
    logger: { warn: () => {} },
    effect: (factory) => factory(),
    emit: () => {},
    get: () => undefined,
    webServer: { register: ({ path, handler }) => { routes.set(path, { handler }) } },
  }
  apply(ctx)

  const entry = routes.get('/api/owned-skills/trash')
  const res = { status: 0, payload: null, writeHead(s) { this.status = s } }
  const done = new Promise((resolve) => {
    res.end = (text) => { res.payload = JSON.parse(text); resolve() }
  })
  entry.handler({
    method: 'GET',
    url: '/api/owned-skills/trash',
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
  }, res, { signal: { aborted: false } })
  await done

  assert.equal(res.status, 200)
  assert.deepEqual(res.payload.deleted, [])
})
