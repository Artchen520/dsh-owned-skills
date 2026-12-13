/**
 * The detail pane renders SKILL.md through a small Markdown renderer that lives
 * inside the client bundle's factory, so it cannot be imported. These tests
 * pull that function out of the shipped source and run it against a stub React,
 * which keeps the assertions on the real implementation rather than a copy.
 *
 * Run with: node test/markdown.test.mjs
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = join(here, '..', 'lib', 'client.js')

/**
 * Extract `function renderMarkdown(...) { ... }` and its helper by brace
 * matching, then evaluate both against a stub `h`.
 */
async function loadRenderer() {
  const source = await readFile(CLIENT_PATH, 'utf8')

  const extract = (name) => {
    const start = source.indexOf(`    function ${name}(`)
    assert.ok(start >= 0, `could not find ${name} in the bundle`)
    const open = source.indexOf('{', source.indexOf(')', start))
    let depth = 0
    for (let index = open; index < source.length; index += 1) {
      if (source[index] === '{') depth += 1
      else if (source[index] === '}') {
        depth -= 1
        if (depth === 0) return source.slice(start, index + 1)
      }
    }
    throw new Error(`unterminated ${name}`)
  }

  const inline = extract('renderInline')
  const markdown = extract('renderMarkdown')

  const h = (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
  })

  const factory = new Function('h', `${inline}\n${markdown}\nreturn renderMarkdown`)
  return factory(h)
}

/** Flatten a rendered tree into `[tag, text]` pairs, depth first. */
function flatten(node, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) {
    for (const child of node) flatten(child, out)
    return out
  }
  if (typeof node !== 'object') {
    if (typeof node === 'string' && node !== '') out.push(node)
    return out
  }
  flatten(node.children, out)
  return out
}

/** Every element tag in render order, nested nodes included. */
function tags(node, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) {
    for (const child of node) tags(child, out)
    return out
  }
  if (typeof node !== 'object') return out
  if (typeof node.type === 'string') out.push(node.type)
  tags(node.children, out)
  return out
}

const textOf = (tree) => flatten(tree).join(' ').replace(/\s+/gu, ' ').trim()

test('headings map onto their levels', async () => {
  const render = await loadRenderer()
  const tree = render('# One\n\n## Two\n\n### Three\n')
  assert.deepEqual(tags(tree), ['h1', 'h2', 'h3'])
  assert.equal(textOf(tree), 'One Two Three')
})

test('a level deeper than the pane styles clamps to h4', async () => {
  // Styling stops at h4; an h5/h6 would render at browser defaults and break
  // the rhythm of the page.
  const render = await loadRenderer()
  const tree = render('##### Five\n\n###### Six\n')
  assert.deepEqual(tags(tree), ['h4', 'h4'])
})

test('fenced code keeps its text verbatim', async () => {
  const render = await loadRenderer()
  const tree = render('```js\nconst a = 1\n\nconst b = 2\n```\n')
  assert.deepEqual(tags(tree), ['pre', 'code'])
  const code = tree[0].children[0]
  assert.equal(code.children[0], 'const a = 1\n\nconst b = 2')
})

test('an unclosed fence still renders the block', async () => {
  // A truncated document is exactly what the read limit produces.
  const render = await loadRenderer()
  const tree = render('```\nstill going')
  assert.deepEqual(tags(tree), ['pre', 'code'])
  assert.equal(tree[0].children[0].children[0], 'still going')
})

test('unordered and ordered lists become the right tags', async () => {
  const render = await loadRenderer()
  const unordered = render('- a\n- b\n')
  assert.deepEqual(tags(unordered), ['ul', 'li', 'li'])
  const ordered = render('1. first\n2. second\n')
  assert.deepEqual(tags(ordered), ['ol', 'li', 'li'])
  assert.equal(textOf(ordered), 'first second')
})

test('a list item keeps inline code and bold', async () => {
  const render = await loadRenderer()
  const tree = render('- run `npm test` then **ship**\n')
  assert.deepEqual(tags(tree), ['ul', 'li', 'code', 'strong'])
  const item = tree[0].children[0]
  assert.deepEqual(item.children.map((node) => (typeof node === 'string' ? node : node.type)),
    ['run ', 'code', ' then ', 'strong'])
  assert.equal(item.children[1].children[0], 'npm test')
  assert.equal(item.children[3].children[0], 'ship')
})

test('a fenced block inside the document does not leak into the next block', async () => {
  const render = await loadRenderer()
  const tree = render('text\n\n```\ncode\n```\n\nafter\n')
  assert.deepEqual(tags(tree), ['p', 'pre', 'code', 'p'])
  assert.equal(textOf(tree), 'text code after')
})

test('a table becomes a header row and a body row', async () => {
  const render = await loadRenderer()
  const tree = render('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
  const table = tree[0]
  assert.equal(table.type, 'table')
  assert.deepEqual(tags(table.children), ['thead', 'tr', 'th', 'th', 'tbody', 'tr', 'td', 'td'])
})

test('a table without a divider row still renders', async () => {
  const render = await loadRenderer()
  const tree = render('| a | b |\n| 1 | 2 |\n')
  const table = tree[0]
  assert.equal(table.type, 'table')
  // Without a divider the first row is the header by convention.
  assert.equal(table.children[0].type, 'thead')
})

test('blockquotes and horizontal rules are recognised', async () => {
  const render = await loadRenderer()
  assert.deepEqual(tags(render('> quoted\n')), ['blockquote', 'p'])
  assert.deepEqual(tags(render('---\n')), ['hr'])
})

test('paragraph lines join into one block', async () => {
  const render = await loadRenderer()
  const tree = render('one\ntwo\n\nthree\n')
  assert.deepEqual(tags(tree), ['p', 'p'])
  assert.equal(tree[0].children[0], 'one two')
})

test('backticks inside a paragraph become code spans', async () => {
  const render = await loadRenderer()
  const tree = render('use `x` here\n')
  assert.deepEqual(tags(tree), ['p', 'code'])
  const paragraph = tree[0]
  assert.deepEqual(paragraph.children.map((node) => (typeof node === 'string' ? node : node.type)),
    ['use ', 'code', ' here'])
  assert.equal(paragraph.children[1].children[0], 'x')
})

test('unrecognised syntax degrades to text, never to nothing', async () => {
  // Whatever the parser does not understand must still reach the reader.
  const render = await loadRenderer()
  const tree = render('~~~\nodd but real\n~~~\n\n<div>tag</div>\n')
  const all = textOf(tree)
  assert.ok(all.includes('odd but real'))
  assert.ok(all.includes('<div>tag</div>'))
})

test('CRLF documents render the same as LF ones', async () => {
  const render = await loadRenderer()
  const crlf = render('# Title\r\n\r\n- a\r\n- b\r\n')
  assert.deepEqual(tags(crlf), ['h1', 'ul', 'li', 'li'])
})

test('an empty document renders no blocks', async () => {
  const render = await loadRenderer()
  assert.deepEqual(render(''), [])
  assert.deepEqual(render('\n\n\n'), [])
})
