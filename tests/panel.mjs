import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { place, titlePlace } from '../anchors.ts'
const require = createRequire(import.meta.url)
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true })
const { window } = dom
for (const key of [
  'window',
  'document',
  'HTMLElement',
  'HTMLTextAreaElement',
  'Window',
  'MutationObserver',
  'Node',
  'getComputedStyle',
  'DOMRect',
  'Range',
  'Event',
])
  globalThis[key] = window[key]
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window)
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window)
globalThis.ResizeObserver = window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Range.prototype.getClientRects = () => []
Range.prototype.getBoundingClientRect = () => new DOMRect()
Object.assign(HTMLElement.prototype, {
  createEl(tag, opt = {}) {
    const el = document.createElement(tag)
    if (typeof opt === 'string') opt = { cls: opt }
    el.className = opt.cls ?? ''
    el.textContent = opt.text ?? ''
    for (const [k, v] of Object.entries(opt.attr ?? {})) el.setAttribute(k, v)
    this.append(el)
    return el
  },
  createDiv(opt) {
    return this.createEl('div', opt)
  },
  createSpan(opt) {
    return this.createEl('span', opt)
  },
  addClass(...args) {
    this.classList.add(...args)
  },
  removeClass(...args) {
    this.classList.remove(...args)
  },
  toggleClass(cls, on) {
    this.classList.toggle(cls, on)
  },
  hasClass(cls) {
    return this.classList.contains(cls)
  },
  setText(t) {
    this.textContent = t
  },
  getText() {
    return this.textContent
  },
  empty() {
    this.replaceChildren()
  },
  appendText(s) {
    this.append(s)
  },
})
const { EditorView } = require('@codemirror/view')
const { EditorState, StateField } = require('@codemirror/state')
const editorInfoField = StateField.define({ create: () => null, update: (v) => v })
const editorLivePreviewField = StateField.define({ create: () => true, update: (v) => v })
class TFile {
  constructor(path) {
    this.path = path
  }
}
class MarkdownView {}
const commands = new Map()
class Plugin {
  async loadData() {
    return this.saved
  }
  async saveData(d) {
    this.saved = structuredClone(d)
  }
  registerEditorExtension(extension) {
    this.extension = extension
  }
  registerEvent() {}
  addCommand(c) {
    commands.set(c.id, c)
  }
}
const obsidian = {
  Plugin,
  TFile,
  MarkdownView,
  editorInfoField,
  editorLivePreviewField,
  setIcon(el, icon) {
    el.dataset.icon = icon
  },
  Component: class {
    load() {}
    unload() {}
  },
  Notice: class {
    constructor(message) {
      assert.fail(message)
    }
  },
  MarkdownRenderer: {
    render(app, text, el) {
      el.textContent = text
    },
  },
}
const mod = { exports: {} }
const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8')
new Function('module', 'require', source)(mod, (key) =>
  key === 'obsidian' ? obsidian : require(key),
)
const Margins = mod.exports.default
const tick = (ms = 55) => new Promise((resolve) => setTimeout(resolve, ms))
const A = 'Роман/Часть 1/01 A.md',
  B = 'Роман/Часть 1/02 B.md'
const docA = 'Утро и тихая река.\n\nЗдесь никого.\n\nОблака плывут.'
const docB = 'Ветер за окном.'
const first = place(A, docA, 0, 4)
const point = place(A, docA, 14)
const third = place(B, docB, 0, 5)
async function setup(t, rows) {
  const plugin = new Margins()
  const files = new Map(rows.map((r) => [r.path, 'Заметка ' + r.path]))
  plugin.saved = { rows: structuredClone(rows), width: 320, managed: [] }
  const views = []
  let current
  const getFile = (p) =>
    views.find((v) => v.file.path === p)?.file ?? (files.has(p) ? new TFile(p) : null)
  const ws = {
    getActiveViewOfType: () => current,
    getLeavesOfType: () => views.map((v) => v.leaf),
    setActiveLeaf(l) {
      current = l.view
    },
    on() {},
    onLayoutReady() {},
  }
  plugin.app = {
    workspace: ws,
    vault: {
      on() {},
      getAbstractFileByPath: getFile,
      process: async (f, fn) => files.set(f.path, fn(files.get(f.path))),
      read: async (f) => files.get(f.path),
    },
  }
  await plugin.onload()
  for (const [path, text] of [
    [A, docA],
    [B, docB],
  ]) {
    const view = new MarkdownView()
    view.file = new TFile(path)
    view.leaf = { view }
    view.getMode = () => 'source'
    view.containerEl = document.body.createDiv()
    view.contentEl = view.containerEl.createDiv('view-content')
    const cm = new EditorView({
      parent: view.contentEl,
      state: EditorState.create({
        doc: text,
        extensions: [editorInfoField.init(() => view), editorLivePreviewField, plugin.extension],
      }),
    })
    view.editor = { cm, getValue: () => cm.state.doc.toString() }
    views.push(view)
  }
  const open = (i) => {
    current = views[i]
    plugin.switchView()
  }
  open(0)
  plugin.toggle()
  t.after(async () => {
    plugin.onunload()
    await plugin.book.pending
    for (const v of views) {
      v.editor.cm.destroy()
      v.containerEl.remove()
    }
  })
  return { h: plugin, open, files, cm: plugin.cm }
}
function row(name, places, home = A, extra = {}) {
  return {
    path: name + '.md',
    kind: 'Подклейки',
    created: 123,
    places,
    home,
    mirrored: true,
    ...extra,
  }
}
const marks = (cm) => Array.from(cm.dom.querySelectorAll('.mm-highlight'), (m) => m.textContent)
const at = async (cm, anchor, head = anchor) => {
  cm.focus()
  cm.dispatch({ selection: { anchor, head } })
  await tick()
}
test('A и B. Панель, контекст, переход, подсветка, привязка и сохранение', async (t) => {
  const { h, open, files, cm } = await setup(t, [
    row('три', [third, point, first]),
    row('одна', [titlePlace(A)]),
    row('часть', [], 'Роман/Часть 1', { folder: true }),
    row('роман', [], 'Роман', { folder: true }),
    row('другая', [third], B),
    row('запас', [first], A, { kind: 'Запчасти' }),
  ])
  const [card, single, part] = h.book.cards
  const get = () => h.panel.rows.get(card)
  assert.deepEqual(
    [...h.panel.tabs.values()].map((b) => b.textContent),
    ['Подклейки главы', 'Запчасти', 'Подклейки всей части'],
  )
  assert.deepEqual([...h.panel.rows.keys()], [card, single])
  assert.ok(h.panel.rows.get(single).other.disabled)
  h.panel.rows.get(single).other.click()
  assert.ok(h.panel.upper.hidden)
  get().title.click()
  await tick()
  assert.deepEqual(marks(cm), ['Утро', 'река'])
  assert.equal(get().count.textContent, '3')
  get().other.click()
  await tick()
  const items = () => [...h.panel.upper.querySelectorAll('.mm-place')]
  assert.equal(items().length, 3)
  assert.deepEqual(
    items().map((e) => e.querySelector('mark').textContent),
    ['Утро', 'река', 'Ветер'],
  )
  assert.ok(items()[0].classList.contains('mm-origin'))
  assert.ok(get().el.classList.contains('mm-hit'))
  assert.equal(get().title.textContent, 'Утро')
  items()[1].querySelector('.mm-place-text').click()
  await tick()
  assert.equal(cm.state.selection.main.head, 14)
  assert.ok(items()[1].classList.contains('mm-origin'))
  assert.equal(get().title.textContent, 'река')
  items()[2].querySelector('.mm-place-text').click()
  await tick()
  assert.equal(h.path, A)
  assert.equal(h.preview.path, B)
  assert.equal(h.panel.rows.size, 2)
  items()[2].querySelector('[title="Открыть в редакторе"]').click()
  await tick()
  assert.equal(h.path, B)
  assert.deepEqual(marks(h.cm), ['Ветер'])
  open(0)
  get().title.click()
  await tick()
  assert.deepEqual(marks(cm), ['Утро', 'река'])
  await at(cm, 23)
  assert.deepEqual(marks(cm), [])
  assert.equal(h.selected, card)
  await at(cm, 1)
  assert.deepEqual(marks(cm), ['Утро', 'река'])
  await at(cm, 15)
  assert.equal(get().title.textContent, 'река')
  await at(cm, 22, 27)
  assert.equal(h.selected, card)
  commands.get('link').checkCallback(false)
  assert.equal(card.places.length, 4)
  assert.equal(h.book.cards.length, 6)
  get().body.click()
  const input = get().input
  input.value = 'Новый  \n\nтекст  \n\n'
  input.dispatchEvent(new Event('input'))
  await tick(380)
  assert.equal(files.get(card.path), 'Новый  \n\nтекст  \n')
  assert.ok(marks(cm).length >= 3)
  input.blur()
  h.panel.tabs.get('Часть').click()
  assert.deepEqual([...h.panel.rows.keys()], [part])
  assert.equal(h.saved.rows.find((r) => r.path === card.path).places.length, 4)
})
test('Совпадающие цели курсора сохраняют явный выбор, в том числе в другой главе', async (t) => {
  const { h, cm, open } = await setup(t, [
    row('один', [first]),
    row('два', [point]),
    row('три', [point]),
  ])
  const [one, two, three] = h.book.cards
  h.panel.rows.get(one).title.click()
  await at(cm, 15)
  assert.deepEqual([...h.highlights.keys()], [two, three])
  assert.equal(h.selected, one)
  open(1)
  await at(h.cm, 7)
  commands.get('link').checkCallback(false)
  assert.equal(one.places[1].path, B)
  assert.equal(two.places.length, 1)
  assert.equal(three.places.length, 1)
  assert.equal(h.book.cards.length, 3)
})
test('Две потерянные привязки. Без цели, отмена, диапазон, точка, независимые карточки', async (t) => {
  const lost = (i) => ({ ...place(A, 'утраченная строка ' + i, 0, 10), removed: true, lost: true })
  const { h, cm, files } = await setup(t, [
    row('одно', [lost(1), lost(2), third]),
    row('другое', [first]),
  ])
  const [card, second] = h.book.cards
  const original = structuredClone(card.places)
  const other = structuredClone(second.places)
  const rowA = h.panel.rows.get(card)
  const buttons = () => rowA.warning.querySelectorAll('button')
  const confirm = () => h.panel.message.querySelector('button')
  await at(cm, 3)
  assert.equal(buttons().length, 2)
  buttons()[0].click()
  assert.ok(confirm().disabled)
  confirm().click()
  assert.deepEqual(card.places, original)
  h.panel.message.querySelectorAll('button')[1].click()
  assert.equal(h.pending, undefined)
  assert.deepEqual(card.places, original)
  buttons()[0].click()
  await at(cm, 7, 12)
  assert.ok(!confirm().disabled)
  confirm().click()
  await tick()
  assert.equal(card.places[0].quote, 'тихая')
  assert.deepEqual(card.places.slice(1), original.slice(1))
  assert.equal(buttons().length, 1)
  assert.ok(rowA.el.isConnected)
  buttons()[0].click()
  cm.contentDOM.dispatchEvent(new Event('pointerdown'))
  await at(cm, 14)
  cm.contentDOM.dispatchEvent(new Event('pointerup'))
  await tick()
  confirm().click()
  await tick()
  assert.equal(buttons().length, 0)
  assert.equal(card.places[1].from, 14)
  assert.equal(card.places[1].to, 14)
  assert.deepEqual(marks(cm), ['тихая', 'река'])
  assert.deepEqual(other, second.places)
  assert.equal(files.size, 2)
  assert.equal(files.get(card.path), 'Заметка одно.md')
  assert.ok(rowA.el.isConnected)
})
test('Две карточки одного предложения. Перепривязка, массовая правка через CodeMirror и повторное открытие', async (t) => {
  const lost = (i) => ({ ...place(A, 'исходное ' + i, 0, 8), lost: true, removed: true })
  const { h, cm, files, open } = await setup(t, [row('слово', [lost(1)]), row('точка', [lost(2)])])
  const [a, b] = h.book.cards
  const before = new Map(files)
  const rebind = async (card, start, end) => {
    const row = h.panel.rows.get(card)
    row.warning.querySelector('button').click()
    if (end === undefined) cm.contentDOM.dispatchEvent(new Event('pointerdown'))
    await at(cm, start, end)
    if (end === undefined) {
      cm.contentDOM.dispatchEvent(new Event('pointerup'))
      await tick()
    }
    const button = h.panel.message.querySelector('button')
    assert.ok(!button.disabled)
    button.click()
    await tick()
    assert.equal(row.warning.children.length, 0)
  }
  await rebind(a, 7, 12)
  const valid = structuredClone(a.places[0])
  await rebind(b, 15)
  assert.deepEqual(a.places[0], valid)
  const revised = docA.replace('Утро и тихая река.', '«Утро» — и тихая река.')
  cm.dispatch({ changes: { from: 0, to: docA.length, insert: revised } })
  await tick()
  assert.equal(a.places[0].quote, 'тихая')
  assert.equal(a.places[0].from, revised.indexOf('тихая'))
  assert.equal(b.places[0].from, revised.indexOf('река') + 2)
  open(1)
  open(0)
  await tick()
  for (const c of [a, b]) assert.ok(!c.places[0].lost && !c.places[0].removed)
  const title = h.panel.rows.get(b).title
  title.click()
  await tick()
  assert.deepEqual(marks(cm), ['река'])
  await at(cm, revised.indexOf('Здесь') + 1)
  assert.equal(h.selected, b)
  assert.deepEqual(marks(cm), [])
  title.click()
  await tick()
  assert.deepEqual(marks(cm), ['река'])
  await h.book.flush()
  assert.deepEqual(files, before)
  assert.equal(h.saved.rows.length, 2)
})
