// Admission rules for the HTTP routes, on throwaway contexts.
//
// These encode the contract the host asked for: a request is served only when
// the DSH connection service admits it, and a host that cannot answer that
// question gets a refusal rather than a fallback to the peer address.
import assert from 'node:assert/strict'
import test from 'node:test'

import { admissionRejection } from '../lib/index.js'

/** A context whose `get` resolves the given services, and records warnings. */
function fakeCtx(services = {}) {
  const warnings = []
  return {
    warnings,
    get: (name) => services[name],
    logger: { warn: (error) => warnings.push(error) },
  }
}

const req = { headers: { host: '127.0.0.1:3080', cookie: 'session=abc' } }

test('an admitted request passes no rejection back', () => {
  const ctx = fakeCtx({ connection: { requestRejection: () => undefined } })
  assert.equal(admissionRejection(ctx, req), undefined)
})

test('the host 403 is passed through unchanged', () => {
  const ctx = fakeCtx({ connection: { requestRejection: () => 403 } })
  assert.equal(admissionRejection(ctx, req), 403)
})

test('the host 401 is passed through unchanged', () => {
  const ctx = fakeCtx({ connection: { requestRejection: () => 401 } })
  assert.equal(admissionRejection(ctx, req), 401)
})

test('a host without the connection service refuses instead of trusting the address', () => {
  assert.equal(admissionRejection(fakeCtx({}), req), 403)
})

test('a connection service without requestRejection refuses', () => {
  assert.equal(admissionRejection(fakeCtx({ connection: {} }), req), 403)
})

test('a throwing service is refused and logged, never admitted', () => {
  const boom = new Error('disposed')
  const ctx = fakeCtx({
    connection: {
      requestRejection: () => {
        throw boom
      },
    },
  })
  assert.equal(admissionRejection(ctx, req), 403)
  assert.deepEqual(ctx.warnings, [boom])
})

test('the request headers reach the service, not a stripped copy', () => {
  let seen = null
  const ctx = fakeCtx({
    connection: {
      requestRejection: (request) => {
        seen = request.headers
        return undefined
      },
    },
  })
  admissionRejection(ctx, req)
  assert.equal(seen, req.headers)
  assert.equal(seen.cookie, 'session=abc')
})

test('a request without headers is still handled', () => {
  const ctx = fakeCtx({ connection: { requestRejection: () => undefined } })
  assert.equal(admissionRejection(ctx, {}), undefined)
  assert.equal(admissionRejection(fakeCtx({}), {}), 403)
})
