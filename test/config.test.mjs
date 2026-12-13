/**
 * The Config schema is read by three host consumers that each need a different
 * part of it, and the plugin cannot import schemastery to get them for free.
 * These tests pin the shape those consumers rely on, so a refactor cannot
 * quietly break the Plugins page or turn a live preference into a restart.
 *
 * Run with: node test/config.test.mjs
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { Config, PREFERENCE_DEFAULTS, validate } from '../lib/config.js'

/** The reference protocol symbol cordis, cosmokit and dsh-settings all share. */
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

const FIELD_NAMES = Object.keys(PREFERENCE_DEFAULTS)

test('the config namespace is not the package name', () => {
  // dsh-settings keys every namespace by the loader entry id, which is the
  // row id in cordis.patch.yml, not the package name.
  assert.deepEqual(FIELD_NAMES, ['showInSettings', 'showInSidebar'])
})

test('both surfaces default to on', () => {
  for (const name of FIELD_NAMES) assert.equal(PREFERENCE_DEFAULTS[name], true)
})

test('the schema advertises the schemastery protocol', () => {
  // The loader's equalExceptVolatile only treats fields as volatile when the
  // schema claims this vendor; any other string makes every edit a restart.
  assert.equal(Config['~standard'].vendor, 'schemastery')
  assert.equal(Config['~standard'].version, 1)
})

test('the schema exposes the node shape the loader walks', () => {
  assert.equal(Config.type, 'object')
  assert.deepEqual(Object.keys(Config.dict), FIELD_NAMES)
  for (const name of FIELD_NAMES) {
    const node = Config.dict[name]
    assert.equal(node.type, 'boolean', `${name} must be boolean`)
    assert.equal(node.meta.volatile, true, `${name} must be volatile`)
    assert.equal(node.meta.default, PREFERENCE_DEFAULTS[name])
  }
})

test('every field node serializes for the settings service', () => {
  // plainSchema does `new Schema(node.toJSON())` for each volatile node, so a
  // field without toJSON throws before the form can render.
  for (const name of FIELD_NAMES) {
    const node = Config.dict[name]
    assert.equal(typeof node.toJSON, 'function', `${name} needs toJSON`)
    const json = node.toJSON()
    assert.equal(json.type, 'boolean')
    assert.equal(json.meta.volatile, true)
    // The host rehydrates with its own schemastery, which cannot resolve refs
    // back into our object, so the envelope must be a single plain node.
    assert.equal(json.uid, undefined)
    assert.equal(json.refs, undefined)
    assert.deepEqual(Object.keys(json).sort(), ['meta', 'type'])
  }
})

test('the root schema serializes without reference envelopes', () => {
  const json = Config.toJSON()
  assert.equal(json.type, 'object')
  assert.equal(json.uid, undefined)
  assert.equal(json.refs, undefined)
  assert.deepEqual(Object.keys(json.dict), FIELD_NAMES)
  assert.deepEqual(JSON.parse(JSON.stringify(json)), json)
})

test('validate returns live references, not plain booleans', () => {
  // Returning booleans makes the loader's _commitVolatile find no references:
  // it reports the change as handled and the new value never reaches the
  // running plugin.
  const { value } = validate({})
  for (const name of FIELD_NAMES) {
    const field = value[name]
    assert.equal(typeof field, 'object', `${name} must be a reference`)
    assert.equal(typeof field.get, 'function')
    assert.equal(typeof field[VOLATILE_WRITE], 'function')
    assert.equal(Object.isFrozen(field), true)
  }
})

test('a live reference is rewritten in place', () => {
  const { value } = validate({})
  const field = value.showInSidebar
  assert.equal(field.get(), true)
  field[VOLATILE_WRITE](false)
  assert.equal(field.get(), false)
})

test('validate keeps explicit values', () => {
  const { value } = validate({ showInSettings: false, showInSidebar: true })
  assert.equal(value.showInSettings.get(), false)
  assert.equal(value.showInSidebar.get(), true)
})

test('validate falls back to defaults for missing or mistyped values', () => {
  for (const raw of [undefined, null, {}, 'nope', 42]) {
    const { value } = validate(raw)
    for (const name of FIELD_NAMES) assert.equal(value[name].get(), PREFERENCE_DEFAULTS[name])
  }
  const { value } = validate({ showInSettings: 'yes', showInSidebar: 0 })
  assert.equal(value.showInSettings.get(), true)
  assert.equal(value.showInSidebar.get(), true)
})

test('both surfaces off is refused, keeping Settings reachable', () => {
  // With both off there is no page left to turn either one back on, so the
  // hand-edited-patch case resolves to Settings.
  const { value } = validate({ showInSettings: false, showInSidebar: false })
  assert.equal(value.showInSettings.get(), true)
  assert.equal(value.showInSidebar.get(), false)
})

test('the backstop survives a round trip through the form envelope', () => {
  // The browser form re-validates what the host sends. Both off must already be
  // repaired before it arrives, or the page would render two inactive surfaces.
  const { value } = validate({ showInSettings: false, showInSidebar: false })
  const hosted = JSON.parse(JSON.stringify({ showInSettings: value.showInSettings.get(), showInSidebar: value.showInSidebar.get() }))
  const again = validate(hosted)
  assert.equal(again.value.showInSettings.get(), true)
  assert.equal(again.value.showInSidebar.get(), false)
})

test('the settings form sees every field as editable', () => {
  // volatileForm keeps a field only when its nearest volatile ancestor makes it
  // editable; a field without meta.volatile is dropped from the form silently.
  const form = {}
  for (const name of FIELD_NAMES) {
    const node = Config.dict[name]
    if (node.meta.volatile) form[name] = node
  }
  assert.deepEqual(Object.keys(form), FIELD_NAMES)
})
