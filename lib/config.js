/**
 * @module dsh-owned-skills/config
 *
 * Live configuration for the plugin's two surfaces.
 *
 * The schema is written as schemastery's serialized node shape by hand rather
 * than built with `Schema.object(...)`. Three consumers read it, and each needs
 * something different:
 *
 *   - cordis calls `Config['~standard'].validate(raw)` before `apply` runs and
 *     again for every later update.
 *   - `dsh-settings` calls `Config.toJSON()`, rehydrates the result with its own
 *     bundled schemastery, and serves that envelope to the browser form.
 *   - the loader's `equalExceptVolatile` reads `Config['~standard'].vendor`,
 *     `Config.type`, `Config.dict` and each field's `meta.volatile` to decide
 *     whether an edit can update the running instance instead of restarting it.
 *
 * Writing the node shape directly keeps this bundle free of a schemastery
 * dependency, of which it would otherwise need the one exact copy the host
 * happens to load. The `schemastery` vendor string is deliberate rather than
 * cosmetic: it is the protocol identity that tells the loader these fields are
 * volatile, and the node shape matches everything the loader and the settings
 * service read from a real schema.
 *
 * Every field is volatile. Flipping one in the Plugins page updates the running
 * host plugin in place, so the browser keeps its session, the HTTP routes never
 * blink, and the run's trash survives the edit. `validate` therefore returns
 * live references rather than plain booleans — see `live()` below.
 */

/** The shared reference protocol symbol from `@deepseek-ai/cosmokit`. */
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

/** Field defaults, in the order the settings form renders them. */
export const PREFERENCE_DEFAULTS = {
  showInSettings: true,
  showInSidebar: true,
}

/** Per-field metadata, kept in one place so the live and JSON forms agree. */
const FIELD_META = {
  showInSettings: {
    default: true,
    volatile: true,
    description: 'Show the skill manager as a page in Settings.',
  },
  showInSidebar: {
    default: true,
    volatile: true,
    description: 'Show the skill manager as a panel in the left sidebar.',
  },
}

const FIELD_NAMES = Object.keys(PREFERENCE_DEFAULTS)

/**
 * Wrap a value as a cosmokit volatile reference.
 *
 * `volatileEntries` finds these by the write symbol and `updateVolatile`
 * rewrites them in place, which is how a saved edit reaches the running plugin
 * without a restart. Returning plain booleans instead makes `_commitVolatile`
 * see no references at all: it then reports the change as handled and the new
 * value is silently dropped.
 *
 * @param value - the validated plain value.
 * @returns a frozen reference whose `get()` always reads the newest value.
 */
function live(value) {
  let current = value
  return Object.freeze({
    get: () => current,
    [VOLATILE_WRITE]: (next) => { current = next },
  })
}

/** Serialize one field node the way schemastery's `toJSON()` would. */
function fieldJson(name) {
  return { type: 'boolean', meta: { ...FIELD_META[name] } }
}

/**
 * Build one field node.
 *
 * `dsh-settings` walks the live schema with `volatileForm`, which calls
 * `plainSchema` — `new Schema(node.toJSON())` — on every node carrying
 * `meta.volatile`. A node without `toJSON` therefore breaks the settings page,
 * so each field carries its own.
 */
function fieldNode(name) {
  return {
    type: 'boolean',
    meta: { ...FIELD_META[name] },
    toJSON: () => fieldJson(name),
  }
}

const FIELDS = Object.fromEntries(FIELD_NAMES.map((name) => [name, fieldNode(name)]))

/**
 * Normalize a raw config into the two live preferences.
 *
 * A hand-edited `cordis.patch.yml` can turn both surfaces off, which would leave
 * no way back to this plugin's page in the UI. The settings form prevents that
 * interactively; this is the backstop that also covers a hand-edited patch:
 * when both arrive off, the Settings page stays on.
 *
 * @param raw - the raw config handed to the plugin.
 * @returns the validated config, one live reference per field.
 */
export function validate(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const plain = {}
  for (const name of FIELD_NAMES) {
    const fallback = PREFERENCE_DEFAULTS[name]
    plain[name] = typeof input[name] === 'boolean' ? input[name] : fallback
  }
  if (!plain.showInSettings && !plain.showInSidebar) plain.showInSettings = true
  return { value: Object.fromEntries(Object.entries(plain).map(([name, value]) => [name, live(value)])) }
}

/**
 * The plugin's Config schema.
 *
 * The shape follows schemastery's serialized node form so the host's own copy
 * can rehydrate it; `~standard` follows the Standard Schema contract cordis
 * calls.
 */
export const Config = {
  type: 'object',
  meta: {},
  dict: FIELDS,
  toJSON: () => ({
    type: 'object',
    meta: {},
    dict: Object.fromEntries(FIELD_NAMES.map((name) => [name, fieldJson(name)])),
  }),
  '~standard': {
    version: 1,
    vendor: 'schemastery',
    validate,
  },
}

export default Config
