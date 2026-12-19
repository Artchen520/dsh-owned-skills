/**
 * The browser half decides which slots exist, and getting that wrong is not
 * visible in a syntax check: a slot that stops being registered simply
 * disappears from the UI. These tests run the real `lib/client.js` against a
 * stub cordis context so the registration rules stay pinned without a browser.
 *
 * Run with: node test/surfaces.test.mjs
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = join(here, '..', 'lib', 'client.js')
const PACKAGE_NAME = 'dsh-owned-skills'
const PANEL_ID = 'owned-skills'

/**
 * A React stand-in: enough for the bundle's hooks and for flattening a
 * rendered tree into a list of elements. No effects run and nothing mounts, so
 * this only proves that a component renders without throwing and with the
 * expected labels — not that it looks right.
 */
function createReact() {
  return {
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children } }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useCallback: (fn) => fn,
    useReducer: (reducer, initial) => [initial, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
  }
}

/** Flatten one rendered tree into every element it contains. */
function flatten(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) {
    for (const child of node) flatten(child, out)
    return out
  }
  if (typeof node !== 'object') return out
  out.push(node)
  if (typeof node.type === 'function') {
    flatten(node.type(node.props), out)
    return out
  }
  flatten(node.props.children, out)
  return out
}

/**
 * Execute the bundle the way `__ModuleLoader__` does and return its exports
 * plus the React stub it captured.
 */
async function loadBundle() {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const registrations = []
  const window = { __ModuleLoader__: { load: (entry) => registrations.push(entry) } }
  const navigator = { language: 'zh-CN' }

  // `document` stays undefined so ensureCss() takes its early return.
  const run = new Function('window', 'navigator', 'document', source)
  run(window, navigator, undefined)

  assert.equal(registrations.length, 1, 'the bundle registers exactly one factory')
  const registration = registrations[0]
  assert.equal(registration.id, PACKAGE_NAME)

  const react = createReact()
  const exports = registration.factory((specifier) => {
    assert.equal(specifier, 'react', 'the bundle only requires react')
    return react
  })
  return { exports, react }
}

/** A cordis context just large enough for the bundle's registration calls. */
function createContext() {
  const state = { slots: {}, effects: [], controller: undefined }

  const register = (options, component) => {
    const name = options.name
    state.slots[name] ??= []
    state.slots[name].push({ options, component })
    return () => {
      const list = state.slots[name] ?? []
      const index = list.findIndex((entry) => entry.options === options)
      if (index >= 0) list.splice(index, 1)
    }
  }

  const effect = (factory, label) => {
    const dispose = factory()
    state.effects.push({ label, dispose })
    return dispose
  }

  const ctx = {
    logger: { warn: () => {} },
    slots: {
      register,
      inject: (key, callback) => {
        const dispose = callback()
        state.effects.push({ label: `slot:${key}`, dispose })
        return dispose
      },
    },
    effect,
    inject: (names, callback) => {
      if (!names.includes('configForms')) return undefined
      const controller = state.controller
      if (controller === undefined) return undefined
      return callback({
        configForms: {
          get: (namespace) => {
            assert.equal(namespace, PANEL_ID, 'the settings namespace is the loader row id')
            return controller
          },
        },
        effect,
      })
    },
  }

  return { ctx, state }
}

/** A stand-in for the host's ConfigFormController, driven by the test. */
function createController() {
  const listeners = new Set()
  const writes = []
  let snapshot = { status: 'loading', value: undefined, writable: true, revision: 0 }
  return {
    writes,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (name, value) => {
      writes.push({ name, value })
      snapshot = {
        ...snapshot,
        status: 'ready',
        revision: snapshot.revision + 1,
        value: { ...snapshot.value, [name]: value },
      }
      for (const listener of [...listeners]) listener()
      return Promise.resolve(true)
    },
    emit: (next) => {
      snapshot = { ...snapshot, ...next }
      for (const listener of [...listeners]) listener()
    },
  }
}

const ids = (state, slot) => (state.slots[slot] ?? []).map((entry) => entry.options.id ?? entry.options.key)

test('the bundle exports a named plugin that only requires slots', async () => {
  const { exports } = await loadBundle()
  assert.equal(exports.name, PANEL_ID)
  assert.deepEqual(exports.inject, ['slots'])
  assert.equal(typeof exports.apply, 'function')
})

test('both surfaces are registered by default', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)

  assert.deepEqual(ids(state, 'settings.section'), [PANEL_ID])
  assert.deepEqual(ids(state, 'main'), [PANEL_ID])
  assert.deepEqual(ids(state, 'sidebar.panellist'), [PANEL_ID])
})

test('the Plugins page configuration is always registered', async () => {
  // With both surfaces off, this is the only way back in, so it never depends
  // on a preference.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)
  assert.deepEqual(ids(state, 'plugins.bundle.config'), [PACKAGE_NAME])
})

test('the config key and the settings namespace are different ids', async () => {
  // plugins.bundle.config is keyed by package name, while dsh-settings keys a
  // namespace by the loader row id. They happen to differ here, which is why
  // the form reads its own configForms controller instead of the `form` prop
  // the Plugins page would only pass when the two matched.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  // createContext asserts the namespace the bundle asks for is PANEL_ID.
  exports.apply(ctx)
  assert.deepEqual(ids(state, 'plugins.bundle.config'), [PACKAGE_NAME])
  assert.notEqual(PACKAGE_NAME, PANEL_ID)
})

test('turning off the Settings page unregisters only that slot', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  controller.emit({ status: 'ready', value: { showInSettings: false, showInSidebar: true } })

  assert.deepEqual(ids(state, 'settings.section'), [])
  assert.deepEqual(ids(state, 'main'), [PANEL_ID])
  assert.deepEqual(ids(state, 'sidebar.panellist'), [PANEL_ID])
  assert.deepEqual(ids(state, 'plugins.bundle.config'), [PACKAGE_NAME])
})

test('turning off the sidebar unregisters both sidebar slots', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  controller.emit({ status: 'ready', value: { showInSettings: true, showInSidebar: false } })

  assert.deepEqual(ids(state, 'settings.section'), [PANEL_ID])
  assert.deepEqual(ids(state, 'main'), [])
  assert.deepEqual(ids(state, 'sidebar.panellist'), [])
})

test('both surfaces off still leaves the Settings page', async () => {
  // A hand-edited patch can hold this pair; without the backstop the user would
  // have no page left to turn either surface back on.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  controller.emit({ status: 'ready', value: { showInSettings: false, showInSidebar: false } })

  assert.deepEqual(ids(state, 'settings.section'), [PANEL_ID])
  assert.deepEqual(ids(state, 'main'), [])
})

test('a re-emitted identical preference does not re-register the slots', async () => {
  // The mirror also fires for write results; rebuilding the panel then would
  // remount the page and lose the user's search text.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  const before = state.slots.main[0]
  controller.emit({ status: 'ready', value: { showInSettings: true, showInSidebar: true } })
  controller.emit({ status: 'ready', value: { showInSettings: true, showInSidebar: true } })

  assert.equal(state.slots.main[0], before, 'the same registration survives')
})

test('the sidebar icon row sits beside the shipped panels', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)
  const [entry] = state.slots['sidebar.panellist']
  // Plugins is order 0 and Tasks is 10; a later order keeps Skills below both.
  assert.equal(entry.options.order, 20)
  assert.equal(typeof entry.options.label, 'function', 'the label is a thunk so it follows the locale')
  assert.equal(entry.options.label(), '技能管理')
})

test('the Settings section carries the same icon as the sidebar row', async () => {
  // Without this seat the Settings shell falls back to its generic glyph, so
  // the two entries would show different marks for the same page.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)

  assert.deepEqual(ids(state, 'settings.section.icon'), [PANEL_ID],
    'the icon id must equal the section id or the shell ignores it')
  const [sectionIcon] = state.slots['settings.section.icon']
  const [sidebarIcon] = state.slots['sidebar.panellist']
  assert.equal(sectionIcon.component, sidebarIcon.component, 'one component draws both')
})

test('the Settings icon is withdrawn with the Settings section', async () => {
  // A stale icon id would be harmless but misleading; withdrawing the pair
  // keeps the registration set honest when the surface is turned off.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  controller.emit({ status: 'ready', value: { showInSettings: false, showInSidebar: true } })

  assert.deepEqual(ids(state, 'settings.section'), [])
  assert.deepEqual(ids(state, 'settings.section.icon'), [])
  assert.deepEqual(ids(state, 'sidebar.panellist'), [PANEL_ID], 'the sidebar keeps its own icon')
})

test('the main panel is keyed by the same id the sidebar row selects', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)
  // A mismatch here renders an empty main column: the sidebar hands the row id
  // to layout.selectPanel and the frame dispatches that key.
  assert.deepEqual(ids(state, 'main'), ids(state, 'sidebar.panellist'))
})

test('a missing configForms service leaves both surfaces on', async () => {
  // The service is optional; the plugin must still appear rather than throw or
  // register nothing.
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  state.controller = undefined
  exports.apply(ctx)

  assert.deepEqual(ids(state, 'settings.section'), [PANEL_ID])
  assert.deepEqual(ids(state, 'main'), [PANEL_ID])
})

test('an unavailable namespace keeps the surfaces registered', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  controller.emit({ status: 'unavailable', writable: true })

  assert.deepEqual(ids(state, 'settings.section'), [PANEL_ID])
  assert.deepEqual(ids(state, 'main'), [PANEL_ID])
})

test('unloading the plugin removes every slot', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  for (const effect of [...state.effects].reverse()) {
    if (typeof effect.dispose === 'function') effect.dispose()
  }

  assert.deepEqual(state.slots['settings.section'] ?? [], [])
  assert.deepEqual(state.slots.main ?? [], [])
  assert.deepEqual(state.slots['sidebar.panellist'] ?? [], [])
})

test('the skills view renders its empty state without throwing', async () => {
  const { exports, react } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)

  const [section] = state.slots['settings.section']
  // The section component is the page body; rendering it exercises the real
  // JSX path, the label lookup and every className the CSS relies on.
  const elements = flatten(section.component({}))
  const html = elements.map((node) => node.props.className).filter(Boolean)
    .flatMap((name) => name.split(/\s+/u))
  assert.ok(html.includes('skh-root'), 'the section renders the shared body')
  assert.ok(html.includes('skh-root-settings'), 'the section uses the always-stacked layout')

  // The panel wraps the same body with its own scroll container and title.
  const [panel] = state.slots.main
  const panelElements = flatten(panel.component({}))
  const panelClasses = panelElements.map((node) => node.props.className).filter(Boolean)
  assert.ok(panelClasses.includes('skh-page'), 'the panel renders its own scroll container')
  assert.ok(panelClasses.includes('skh-page-inner'))
  assert.ok(react, 'the stub was used')
})

test('the list row carries a switch, not the mode selector', async () => {
  // The sidebar row only has room for on/off. The four-way choice belongs in
  // the detail pane, which can explain what the other two states do.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const rowStart = source.indexOf('const rowOf = (skill) =>')
  const rowEnd = source.indexOf('const trashRowOf', rowStart)
  const row = source.slice(rowStart, rowEnd)

  assert.ok(/h\(Switch,/.test(row), 'the row renders the switch')
  assert.ok(!/ModeSelect/.test(row), 'the row must not render the selector')
  assert.ok(/modeOfSkill\(skill\)/.test(row), 'the row derives its state through the fallback')
})

test('the detail pane hosts the mode selector', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const detailStart = source.indexOf("detail = h('div', { className: 'skh-detail' }", source.indexOf("} else if (current === null)"))
  const detailEnd = source.indexOf("return h('div', { className: 'skh-view' }", detailStart)
  const detail = source.slice(detailStart, detailEnd)

  assert.ok(/h\(ModeSelect,/.test(detail), 'the detail pane renders the selector')
  // The old shape printed the label twice: once as its own row and once as the
  // fallback hint. The selector carries its own aria-label instead.
  assert.ok(!/skh-mode-row-label/.test(detail), 'no duplicated label beside the selector')
})

test('a host that sends no mode still renders a usable state', async () => {
  // A running host from before this feature sends only the two booleans.
  // Reading `mode` alone would leave the switch neither on nor off.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('const modeOfSkill = (skill) => {')
  assert.ok(start >= 0, 'the fallback helper exists')
  let depth = 0
  let end = -1
  for (let index = source.indexOf('{', start); index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) { end = index; break }
    }
  }
  const helper = source.slice(start, end + 1)
  const modeOfSkill = new Function(`${helper}\nreturn modeOfSkill`)()

  assert.equal(modeOfSkill({ mode: 'manual' }), 'manual', 'an explicit mode wins')
  assert.equal(modeOfSkill({ disabled: true }), 'off')
  assert.equal(modeOfSkill({ disabled: false, modelInvocable: false }), 'manual')
  assert.equal(modeOfSkill({ disabled: false, modelInvocable: true }), 'both')
  assert.equal(modeOfSkill({}), 'both', 'an empty record is a plain skill')
})

test('the sidebar icon renders an svg sized by the host', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)

  const [icon] = state.slots['sidebar.panellist']
  const elements = flatten(icon.component({ size: 18 }))
  const svg = elements.find((node) => node.type === 'svg')
  assert.ok(svg !== undefined, 'the row renders an svg')
  assert.equal(svg.props.width, 18)
  assert.equal(svg.props.height, 18)
  assert.equal(svg.props['aria-hidden'], 'true')
  // The collapsed rail is 18px; the expanded row is 16px.
  const small = flatten(icon.component({ size: 16 })).find((node) => node.type === 'svg')
  assert.equal(small.props.width, 16)
})

test('the Plugins page form renders both surface rows', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  const [entry] = state.slots['plugins.bundle.config']
  const elements = flatten(entry.component({}))
  const checkboxes = elements.filter((node) => node.type === 'input')
  assert.equal(checkboxes.length, 2, 'one checkbox per surface')
  assert.deepEqual(
    checkboxes.map((node) => node.props.id),
    ['skh-surface-showInSettings', 'skh-surface-showInSidebar'],
  )
})

test('the last remaining surface cannot be turned off from the form', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  const controller = createController()
  state.controller = controller
  exports.apply(ctx)

  // Sidebar off, so the Settings row is the last one and must be stuck on.
  controller.emit({ status: 'ready', value: { showInSettings: true, showInSidebar: false } })

  const [entry] = state.slots['plugins.bundle.config']
  const elements = flatten(entry.component({}))
  const checkboxes = elements.filter((node) => node.type === 'input')
  const byId = Object.fromEntries(checkboxes.map((node) => [node.props.id, node.props]))
  assert.equal(byId['skh-surface-showInSettings'].disabled, true, 'the last surface stays on')
  assert.equal(byId['skh-surface-showInSidebar'].disabled, false, 'the other one can be turned on')
})

test('the main panel two-column layout responds to its own width, not the window', async () => {
  // The sidebar main panel can be narrowed by the surrounding columns. A
  // viewport media query cannot see that width, so the fixed list pane once
  // squeezed the detail column to about ten pixels — one character per line.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('const CSS = `')
  const css = source.slice(start, source.indexOf('\n`', start))

  assert.ok(!/@media\s*\(\s*width/u.test(css),
    'a viewport width media query cannot see the main panel width')
  assert.ok(/container:\s*skh-root\s*\/\s*inline-size/u.test(css),
    'the root must be a size container')
  assert.ok(/@container\s+skh-root/u.test(css),
    'the layout rules must query that container')
  assert.ok(/@container\s+skh-root[^{]*\{[^@]*\.skh-root-panel\s+\.skh-pane-list/u.test(css),
    'only the main panel takes part in the adaptive layout')
})

test('the main panel stacked layout keeps a single scrollbar', async () => {
  // Stacking list above detail inside the main panel: letting each pane keep
  // its own overflow would nest two scroll regions in one section.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('@container skh-root (width < 560px)')
  assert.ok(start >= 0, 'the stacked breakpoint exists')
  const block = source.slice(start, source.indexOf('\n}', start) + 2)

  assert.ok(/\.skh-root-panel\s+\.skh-detail\s*\{[^}]*flex:\s*none/u.test(block),
    'the detail keeps its natural height')
  assert.ok(/\.skh-root-panel\s+\.skh-detail-scroll\s*\{[^}]*overflow:\s*visible/u.test(block),
    'the detail pane must not trap its own scrollbar')
})

test('the Settings section always stacks the list above the detail', async () => {
  // Settings used to inherit the main panel's container queries: above 560px
  // it flipped to the old two-column mode, while narrower dialogs showed the
  // stacked layout. Settings is now stacked at every width, unconditionally.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('.skh-root-settings .skh-head,')
  assert.ok(start >= 0, 'the Settings-specific layout rules exist')
  const firstContainerQuery = source.indexOf('@container skh-root', start)
  assert.ok(firstContainerQuery > start, 'they live outside the container queries')
  const block = source.slice(start, firstContainerQuery)

  const rule = (selector) => {
    const at = block.indexOf(selector)
    assert.ok(at >= 0, `missing rule: ${selector}`)
    return block.slice(at, block.indexOf('}', at))
  }

  const headAndTabs = rule('.skh-root-settings .skh-head,')
  assert.ok(/\.skh-root-settings\s+\.skh-tabs\s*\{[^}]*padding-inline:\s*16px/u.test(block),
    'both the heading and tabs use the compact inline padding')
  assert.ok(/padding-inline:\s*16px/u.test(headAndTabs), 'the heading uses the compact inline padding')

  const body = rule('.skh-root-settings .skh-body {')
  assert.ok(/flex-direction:\s*column/u.test(body), 'the list sits above the detail')
  assert.ok(/flex:\s*none/u.test(body), 'the body keeps its natural height')

  const list = rule('.skh-root-settings .skh-pane-list {')
  assert.ok(/width:\s*auto/u.test(list), 'the list fills the dialog column')
  assert.ok(/min-width:\s*0/u.test(list), 'the list can shrink to the dialog width')
  assert.ok(/max-height:\s*268px/u.test(list), 'the list stays bounded')
  assert.ok(/border-right:\s*0/u.test(list), 'there is no divider between columns')
  assert.ok(/border-bottom:/u.test(list), 'a horizontal divider separates list and detail')

  const detail = rule('.skh-root-settings .skh-detail {')
  assert.ok(/flex:\s*none/u.test(detail), 'the detail keeps its natural height')
  const detailScroll = rule('.skh-root-settings .skh-detail-scroll {')
  assert.ok(/overflow:\s*visible/u.test(detailScroll), 'the dialog owns the scrollbar')
  assert.ok(/padding:\s*16px 16px 32px/u.test(detailScroll), 'the detail uses the stacked spacing')
})

test('both seats mark their root for the container query', async () => {
  const { exports } = await loadBundle()
  const { ctx, state } = createContext()
  exports.apply(ctx)

  const [section] = state.slots['settings.section']
  const sectionRoot = flatten(section.component({})).find((node) =>
    typeof node.props.className === 'string' && node.props.className.split(/\s+/u).includes('skh-root'))
  assert.ok(sectionRoot !== undefined, 'the Settings section carries the container')
  assert.ok(sectionRoot.props.className.split(/\s+/u).includes('skh-root-settings'),
    'the Settings section opts into the always-stacked layout')

  const [panel] = state.slots.main
  const panelClasses = flatten(panel.component({})).map((node) => node.props.className).filter(Boolean)
  const panelNames = panelClasses.flatMap((name) => name.split(/\s+/u))
  assert.ok(panelNames.includes('skh-root'), 'the panel carries the container too')
  assert.ok(panelNames.includes('skh-root-panel'),
    'the panel variant fills the main column height')
  assert.ok(!panelNames.includes('skh-root-settings'),
    'the main panel keeps the adaptive layout instead of the fixed Settings one')
})


/* ------------------------------------------------------------------ *
 * Moving and copying: the view side
 * ------------------------------------------------------------------ */

test('the list filters by scope without another request', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  // The host already sends every root; narrowing must be view state, because a
  // request-level filter would hide skills the host still considers present.
  const filter = source.slice(source.indexOf('const inScope ='), source.indexOf('const visible ='))
  assert.ok(/scopeFilter === 'all'/u.test(filter), 'the default shows everything')
  assert.ok(/skill\.root === scopeFilter/u.test(filter), 'a project is matched by its root')
  assert.ok(!/call\(/u.test(filter), 'the filter never calls the host')
})

test('the scope filter offers global and every registered project', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf("className: 'skh-scope-filter'")
  assert.ok(start >= 0, 'the filter control exists')
  const block = source.slice(start, source.indexOf('t(\'refresh\')', start))
  assert.ok(/value: 'all'/u.test(block), 'an all-scopes option')
  assert.ok(/value: 'user'/u.test(block), 'a global-only option')
  assert.ok(/root\.scope === 'project'/u.test(block), 'one option per project root')
})

test('the search box and the scope filter sit on separate rows', async () => {
  // Three controls in one 300px row squeezed the input to a few dozen pixels
  // and left the search glyph touching the dropdown.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const head = source.slice(source.indexOf("h('div', { className: 'skh-list-head' }"))
  const row = head.slice(0, head.indexOf("className: 'skh-scope-filter'"))

  assert.ok(/className: 'skh-list-row'/u.test(row), 'the search box owns its own row')
  assert.ok(/className: 'skh-search-wrap'/u.test(row), 'the search box lives in that row')
  assert.ok(/t\('refresh'\)/u.test(row), 'refresh shares the row with the search box')

  const cssStart = source.indexOf('.skh-list-head {')
  const css = source.slice(cssStart, source.indexOf('}', cssStart))
  assert.ok(/flex-direction:\s*column/u.test(css), 'the head stacks its rows')

  const filterCssStart = source.indexOf('.skh-scope-filter {')
  const filterCss = source.slice(filterCssStart, source.indexOf('}', filterCssStart))
  assert.ok(/width:\s*100%/u.test(filterCss), 'the filter fills the row it sits on')
  assert.ok(!/max-width:\s*132px/u.test(filterCss), 'the old cramped cap is gone')
})

test('an absent skill root is not reported as a missing project', async () => {
  // `<project>/.dsh/skills` does not exist until the first skill is copied in;
  // flagging it marked every registered project on a fresh profile.
  const source = await readFile(join(here, '..', 'lib', 'index.js'), 'utf8')
  const helper = source.slice(source.indexOf('function rootIsUsable(entry)'),
    source.indexOf('/** Whether a root directory is present and readable. */'))
  assert.ok(/entry\.scope === 'project'/u.test(helper), 'the check branches on scope')
  assert.ok(/isDirectory\(entry\.projectRoot/u.test(helper),
    'a project is judged by its own directory, not by its skill root')
  assert.ok(!/isDirectory\(entry\.root\)/u.test(helper),
    'the skill root must not decide usability')
})

test('the row and the detail pane both offer move and copy', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')

  const rowStart = source.indexOf('const rowOf = (skill) =>')
  const row = source.slice(rowStart, source.indexOf('const trashRowOf', rowStart))
  assert.ok(/onTransfer\('move', skill\)/u.test(row), 'the row opens the move dialog')
  assert.ok(/disabled: skill\.linked/u.test(row), 'a linked skill cannot be moved from the row')

  const detailStart = source.indexOf("detail = h('div', { className: 'skh-detail' }", source.indexOf("} else if (current === null)"))
  const detail = source.slice(detailStart, source.indexOf("return h('div', { className: 'skh-view' }", detailStart))
  assert.ok(/onTransfer\('move', current\)/u.test(detail))
  assert.ok(/onTransfer\('copy', current\)/u.test(detail))
})

test('a name already at the destination asks for a delete, never a merge', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('const runTransfer =')
  const block = source.slice(start, source.indexOf('/** Close the dialog', start))

  assert.ok(/e\.code === 'target-exists'/u.test(block), 'the refusal is recognised by code')
  assert.ok(!/\/delete/u.test(block), 'the dialog never deletes the blocking skill itself')
  assert.ok(/setTransferConflict/u.test(block), 'the refusal keeps the dialog open with guidance')

  const title = source.slice(source.indexOf("targetExistsTitle:"))
  assert.ok(/请先删除目标位置的同名技能/u.test(title) || /Delete the skill at the destination first/u.test(title),
    'the guidance tells the user to delete first')
})

test('the transfer dialog selects the skill that blocked the transfer', async () => {
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('const openConflict =')
  const block = source.slice(start, source.indexOf('const skills = (data && data.skills)', start))
  assert.ok(/setSelected\(path\)/u.test(block), 'the blocker becomes the selected skill')
  assert.ok(/setScopeFilter\('all'\)/u.test(block), 'the view widens so the blocker is visible')
})

test('the empty detail prompt fills and centers in the pane beside the list', async () => {
  // .skh-empty is a child of the row-flex .skh-body. Without flex-grow it only
  // took its text width and hugged the list border; with content-box sizing
  // its padding also made it taller than the pane, shifting it below center.
  const source = await readFile(CLIENT_PATH, 'utf8')
  const start = source.indexOf('.skh-empty {')
  assert.ok(start >= 0, 'the empty-state rule exists')
  const rule = source.slice(start, source.indexOf('}', start))
  assert.ok(/flex:\s*1\s+1\s+auto/u.test(rule), 'the empty state grows across the remaining pane')
  assert.ok(/box-sizing:\s*border-box/u.test(rule), 'padding stays inside the pane height')
  assert.ok(/justify-content:\s*center/u.test(rule), 'content is centered vertically')
  assert.ok(/align-items:\s*center/u.test(rule), 'content is centered horizontally')
  assert.ok(/text-align:\s*center/u.test(rule), 'multi-line copy is centered')
})
