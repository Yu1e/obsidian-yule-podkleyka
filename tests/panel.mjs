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
    this.extension = 'md'
  }
}
class MarkdownView {}
class TFolder {
  constructor(path) { this.path = path; this.children = [] }
  isRoot() { return this.path === '' }
}
class Modal {
  constructor() { this.titleEl = document.createElement('h2'); this.contentEl = document.createElement('div') }
  open() { document.body.append(this.titleEl, this.contentEl) }
  close() { this.titleEl.remove(); this.contentEl.remove() }
}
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
  TFolder,
  Modal,
  MarkdownView,
  editorInfoField,
  editorLivePreviewField,
  setTooltip(el, label, options) {
    el.setAttribute('aria-label', label)
    el.dataset.placement = options.placement
  },
  setIcon(el, icon) {
    el.dataset.icon = icon
  },
  Component: class {
    load() {}
    unload() {}
  },
  Notice: class {
    constructor(message) {
      if (message !== 'Каталог подклеек обновлён.') assert.fail(message)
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
  B = 'Роман/Часть 1/02 B.md',
  C = 'Роман/Часть 2/03 C.md'
const docA = 'Утро и тихая река.\n\nЗдесь никого.\n\nОблака плывут.'
const docB = 'Ветер за окном.'
const docC = 'Яблоки на ветру.\nТихий сад.'
const first = place(A, docA, 0, 4)
const point = place(A, docA, 14)
const third = place(B, docB, 0, 5)
async function setup(t, rows, deferred = false, settings = {}, silentFirst = false) {
  const plugin = new Margins()
  const files = new Map(rows.map((r) => [r.path, 'Заметка ' + r.path]))
  plugin.saved = { rows: structuredClone(rows), width: 320, managed: [], ...settings }
  const views = []
  let current, ready
  const identities = new Map()
  const dirs = new Map(['Роман', 'Роман/Часть 1', 'Роман/Часть 2'].map(p => [p, new TFolder(p)]))
  const getFile = (p) => {
    if (files.has(p) && !identities.has(p)) identities.set(p, new TFile(p))
    return views.find((v) => v.file.path === p)?.file ?? (files.has(p) ? identities.get(p) : dirs.get(p) ?? null)
  }
  const events = {}
  const ws = {
    getActiveViewOfType: () => current,
    getLeavesOfType: () => views.map((v) => v.leaf),
    setActiveLeaf(l) {
      current = l.view
    },
    on(name, fn) {
      events[name] = fn
    },
    onLayoutReady(fn) {
      ready = fn
      if (!deferred) fn()
    },
  }
  plugin.app = {
    workspace: ws,
    vault: {
      adapter: { list: async (dir) => ({
        files: [...files.keys()].filter(p => p.startsWith(dir + '/')),
        folders: [...dirs.keys()].filter(p => p.startsWith(dir + '/')),
      }) },
      on(name, fn) {
        events[name] = fn
      },
      getAbstractFileByPath: getFile,
      getMarkdownFiles: () => [...views.map((v) => v.file), ...[...files.keys()].map(getFile)],
      getAllLoadedFiles: () => [...dirs.values()],
      createFolder: async (path) => {
        const parts = path.split('/')
        for (let i=1; i<=parts.length; i++) {
          const p = parts.slice(0,i).join('/')
          if (!dirs.has(p)) dirs.set(p, new TFolder(p))
        }
      },
      rename: async (f, to) => {
        const from = f.path
        assert.ok(files.has(from)); assert.ok(!files.has(to))
        files.set(to, files.get(from)); files.delete(from)
        identities.delete(from); identities.set(to, f); f.path = to
        events.rename?.(f, from)
      },
      create: async (path, text) => {
        assert.ok(!files.has(path))
        files.set(path, text)
      },
      trash: async (file) => {
        if (file instanceof TFolder) dirs.delete(file.path)
        else files.delete(file.path)
      },
      process: async (f, fn) => files.set(f.path, fn(files.get(f.path))),
      read: async (f) => files.get(f.path) ?? (f.path === A ? docA : f.path === B ? docB : docC),
    },
  }
  await plugin.onload()
  if (deferred) {
    assert.equal(plugin.book, undefined)
    assert.equal(plugin.extension, undefined)
    ready()
  }
  await plugin.ready
  for (const [path, text] of [
    [A, docA],
    [B, docB],
    [C, docC],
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
  if (silentFirst) current = views[0]
  else open(0)
  await tick(1)
  t.after(async () => {
    plugin.onunload()
    await plugin.book.pending
    for (const v of views) {
      v.editor.cm.destroy()
      v.containerEl.remove()
    }
  })
  return { h: plugin, open, files, cm: plugin.cm, views, events }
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
    ['Подклейки главы (2)', 'Запчасти (1)', 'Подклейки к этой части (1)'],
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
  await tick(1)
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
  h.panel.message.querySelectorAll('button')[2].click()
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
  cm.dispatch({ userEvent: 'input', changes: { from: 0, to: docA.length, insert: revised } })
  await tick()
  assert.equal(a.places[0].quote, 'тихая')
  assert.equal(a.places[0].from, revised.indexOf('тихая'))
  assert.equal(b.places[0].from, revised.indexOf('река') + 2)
  open(1)
  await tick(1)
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
test('Боковой плюс не меняет область попадания при наведении', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
  const group = css.match(/\.mm-panel > \.mm-capture-tools \{([^}]+)\}/)?.[1]
  const outer = css.match(/\.mm-capture-tools \.mm-spare-tools > button\.clickable-icon \{([^}]+)\}/)?.[1]
  const inner = css.match(/\.mm-capture-tools button > svg \{([^}]+)\}/)?.[1]
  const hover = css.match(/\.mm-capture-tools button:hover > svg \{([^}]+)\}/)?.[1]
  assert.match(group ?? '', /transform: translateY\(-50%\);/)
  for (const prop of ['transform', 'translate', 'rotate', 'scale']) assert.match(outer ?? '', new RegExp(prop + ': none !important;'))
  assert.match(outer ?? '', /transition-property: color, background-color, box-shadow !important;/)
  assert.match(inner ?? '', /pointer-events: none;/)
  assert.match(hover ?? '', /transform: translateY\(2px\);/)
  assert.match(css, /:not\(\.mm-capture-spares\):not\(:hover\):not\(:focus-within\) \.mm-spare-tools/)

})
test('Готовность, боковой плюс, исходное выделение, фокус, цитата, свободное место', async (t) => {
  const { h, cm } = await setup(t, [], true)
  assert.ok(!h.panel.el.textContent.includes('Поставь курсор'))
  assert.equal(h.panel.el.querySelector('.mm-bar'), null)
  assert.equal(h.panel.el.querySelectorAll('.mm-tabs button').length, 6)
  assert.ok(h.panel.el.querySelector('.mm-tabs [title="Каталог подклеек"]'))
  assert.ok(h.panel.el.querySelector('.mm-tabs [title="Свернуть панель"]'))
  await at(cm, 7, 12)
  const plus = h.panel.plus
  const down = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
  plus.dispatchEvent(down)
  assert.ok(down.defaultPrevented)
  plus.click()
  const c = h.book.cards[0],
    r = h.panel.rows.get(c)
  assert.equal(c.places[0].quote, 'тихая')
  assert.equal(document.activeElement, r.input)
  assert.equal(cm.state.selection.main.from, 7)
  assert.equal(cm.state.selection.main.to, 12)
  r.input.value = 'Первая заметка'
  r.input.dispatchEvent(new Event('input'))
  r.input.blur()
  await h.book.flush()
  await at(cm, 25)
  r.title.click()
  await tick()
  assert.equal(cm.state.selection.main.from, 7)
  assert.equal(cm.state.selection.main.to, 12)
  assert.equal(r.other.title, 'Все привязки')
  assert.ok(r.rebind.querySelector('svg path'))
  assert.ok(!h.panel.el.querySelector('[title="Снять выбор"],[title="К месту в тексте"]'))
  h.panel.stage.click()
  assert.equal(h.selected, undefined)
})
test('Удаление без модального окна, Ctrl+Z только в панели, кнопка, команда и несколько отмен', async (t) => {
  const { h, files, cm } = await setup(t, [
    row('первый', [first, point, third]),
    row('следующий', [titlePlace(A)]),
  ])
  const old = new Map(files)
  const saved = structuredClone(h.book.cards[0].places)
  const del = (c) => h.panel.rows.get(c).el.querySelector('[title="Удалить подклейку"]').click()
  const key = (el) => {
    const e = new window.KeyboardEvent('keydown', {
      key: 'z',
      code: 'KeyZ',
      ctrlKey: true,
      cancelable: true,
      bubbles: true,
    })
    el.dispatchEvent(e)
    return e.defaultPrevented
  }
  const a = h.book.cards[0],
    b = h.book.cards[1]
  h.panel.rows.get(a).title.click()
  del(a)
  assert.ok(!h.panel.rows.has(a))
  assert.equal(document.activeElement, h.panel.el)
  await h.removals
  assert.equal(files.size, 1)
  assert.equal(h.panel.undo.hidden, false)
  assert.ok(!key(cm.contentDOM))
  assert.ok(key(h.panel.el))
  await tick()
  assert.deepEqual(files, old)
  assert.deepEqual(h.book.cards[0].places, saved)
  assert.equal(h.selected, h.book.cards[0])
  del(h.book.cards[0])
  await h.removals
  h.panel.rows.get(b).body.click()
  const input = h.panel.rows.get(b).input
  assert.ok(!key(input))
  input.blur()
  del(b)
  await h.removals
  assert.equal(files.size, 0)
  h.panel.undo.querySelector('button').click()
  await tick()
  assert.equal(files.size, 1)
  assert.equal(commands.get('restore').checkCallback(false), true)
  await tick()
  assert.deepEqual(files, old)
  assert.equal(h.panel.rows.size, 2)
  assert.equal(commands.get('restore').checkCallback(true), false)
  assert.deepEqual(h.book.cards[0].places, saved)
})
test('Полная длинная цитата и её контекст без обрезки', async (t) => {
  const { h, cm } = await setup(t, [])
  const text = 'Слева ' + 'длинное выделение '.repeat(15) + ' справа'
  cm.dispatch({ userEvent: 'input', changes: { from: 0, to: docA.length, insert: text } })
  await at(cm, 6, text.length - 7)
  h.add()
  const card = h.selected
  const row = h.panel.rows.get(card)
  row.input.value = 'Заметка'
  row.input.dispatchEvent(new Event('input'))
  row.input.blur()
  await h.book.flush()
  await at(cm, 1)
  h.link()
  row.other.click()
  await tick()
  const all = h.panel.upper.querySelectorAll('.mm-place-text')
  assert.equal(all.length, 2)
  assert.equal(all[1].querySelector('mark').textContent, text.slice(6, -7))
  assert.ok(all[1].querySelector('.mm-fragment').textContent.startsWith('Слева'))
  assert.ok(all[1].querySelector('.mm-fragment').textContent.endsWith('справа'))
})
test('Вырезание и вставка в соседнюю главу через CodeMirror', async (t) => {
  const p = place(A, docA, 0, 18)
  const { h, cm, open } = await setup(t, [row('перенос', [p])])
  const c = h.book.cards[0]
  cm.dispatch({ userEvent: 'delete.cut', changes: { from: 0, to: 18 } })
  assert.ok(c.places[0].lost)
  open(1)
  await tick(1)
  h.cm.dispatch({
    userEvent: 'input',
    changes: { from: docB.length, insert: '\n' + docA.slice(0, 18) },
  })
  await tick(700)
  assert.equal(c.places[0].path, B)
  assert.equal(c.places[0].id, p.id)
  assert.equal(c.places[0].from, docB.length + 1)
  assert.ok(h.panel.rows.has(c))
})

test('35 ложных потерь, три главы, CRLF, повторное открытие и точный индекс', async (t) => {
  const chapters = [
    [A, docA],
    [B, docB],
    [C, docC],
  ]
  const rows = Array.from({ length: 45 }, (_, i) => {
    const [path, text] = chapters[i % 3]
    return row('Пример ' + i, [place(path, text, 1, i % 4 ? 6 : 1)], path, { id: 'card-' + i })
  })
  rows.push(row('Название', [titlePlace(A)]))
  const damaged = structuredClone(rows)
  for (const r of damaged.slice(0, 35)) Object.assign(r.places[0], { lost: true, boundary: 0 })
  const { h, open, files, events } = await setup(t, damaged)
  const initial = new Map(files)
  const read = h.app.vault.read
  h.app.vault.read = async (f) => (await read(f)).replaceAll('\n', '\r\n')
  for (const i of [1, 2, 0, 2, 1, 0]) {
    open(i)
    events['file-open']()
    await tick(5)
    assert.equal(h.path, chapters[i][0])
    assert.equal(h.panel.el.querySelectorAll('.mm-warning:not(:empty)').length, 0)
    assert.equal(h.panel.rows.size, i === 0 ? 16 : 15)
    assert.equal(h.recovery.docs[h.path], chapters[i][1])
  }
  await h.book.flush()
  assert.deepEqual(h.saved.rows, rows)
  assert.deepEqual(files, initial)
})

test('Один редактор при смене файла, чужое содержимое, пустота и позднее чтение', async (t) => {
  const { h, views, events, cm } = await setup(t, [row('А', [first, third])])
  const original = structuredClone(h.book.cards[0].places)
  const swap = (insert) => cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert } })
  const read = h.app.vault.read
  let finish
  h.app.vault.read = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  swap('')
  h.app.vault.read = read
  const a = views[0].file
  views[0].file = views[1].file
  events['file-open']()
  swap(docA)
  await tick(60)
  finish('')
  await tick(5)
  assert.equal(h.current(), false)
  assert.equal(h.recovery.docs[A], docA)
  assert.equal(h.recovery.docs[B], undefined)
  assert.deepEqual(h.book.cards[0].places, original)
  swap(docB)
  await tick(5)
  assert.equal(h.current(), true)
  assert.equal(h.panel.rows.size, 1)
  assert.equal(h.recovery.docs[B], docB)
  views[0].file = a
  events['active-leaf-change']()
  swap('')
  await tick(80)
  swap(docA)
  await tick(10)
  assert.equal(h.current(), true)
  assert.deepEqual(h.book.cards[0].places, original)
  assert.equal(h.recovery.docs[A], docA)
})

test('Пустой или чужой редактор не подменяет текст в связанных местах', async (t) => {
  const { h, views, cm } = await setup(t, [row('места', [first, third])])
  const b = views[1].editor.cm
  b.dispatch({ changes: { from: 0, to: docB.length } })
  cm.dispatch({ changes: { from: 0, to: docA.length, insert: docC } })
  h.panel.rows.get(h.book.cards[0]).other.click()
  await tick(10)
  assert.deepEqual(
    [...h.panel.upper.querySelectorAll('mark')].map((m) => m.textContent),
    ['Утро', 'Ветер'],
  )
  assert.equal(h.here()[0].lost, false)
  assert.equal(h.recovery.docs[A], docA)
  assert.equal(h.current(), false)
})

test('Отсутствующее и чужое поле редактора блокируют правку даже при одинаковом пути', async (t) => {
  const { h, cm, views } = await setup(t, [row('защита', [first])])
  for (const info of [
    null,
    views[1],
    { file: new TFile(A) },
    { file: views[0].file, editor: views[1].editor },
  ]) {
    cm.setState(
      EditorState.create({
        doc: docA,
        extensions: [editorInfoField.init(() => info), h.extension],
      }),
    )
    h.resolvePlaces()
    cm.dispatch({ changes: { from: 0, to: docA.length }, userEvent: 'delete.selection' })
    await tick(5)
    assert.equal(h.current(), false)
    assert.deepEqual(h.here(), [first])
    assert.equal(h.recovery.docs[A], docA)
  }
})

test('Реальное удаление главы до пустого документа, Undo и внешнее сохранение', async (t) => {
  const { h, cm, events, views, files } = await setup(t, [row('текст', [first, titlePlace(A)])])
  const [p, title] = h.here()
  cm.dispatch({ changes: { from: 0, to: docA.length }, userEvent: 'delete.selection' })
  assert.ok(p.removed && p.lost)
  assert.equal(title.lost, false)
  assert.equal(h.recovery.docs[A], '')
  cm.dispatch({ changes: { from: 0, insert: docA }, userEvent: 'undo' })
  assert.deepEqual(p, first)
  cm.dispatch({ changes: { from: 0, to: docA.length } })
  await tick(15)
  assert.deepEqual(p, first)
  files.set(A, '')
  events.modify(views[0].file)
  await tick(15)
  assert.ok(p.removed && p.lost)
  assert.equal(h.recovery.docs[A], '')
  files.set(A, docA)
  cm.dispatch({ changes: { from: 0, insert: docA } })
  await tick(15)
  assert.deepEqual(p, first)
})

test('Щелчок по абзацу и фокус поля сохраняют выбор в общей области прокрутки', async (t) => {
  const { h, cm } = await setup(t, [row('абзац', [first])])
  const card = h.book.cards[0],
    r = h.panel.rows.get(card)
  const paragraph = r.body.createEl('p', { text: 'вложенный абзац' })
  paragraph.click()
  await tick()
  assert.equal(document.activeElement, r.input)
  assert.ok(r.input)
  assert.equal(h.selected, card)
  assert.ok(r.el.hasClass('is-active'))
  assert.deepEqual(marks(cm), ['Утро'])
  h.highlights.clear()
  r.input.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
  assert.equal(h.highlights.get(card), card.places[0])
  const list = h.panel.list
  assert.equal(h.panel.el.parentElement, cm.scrollDOM)
  assert.ok(cm.scrollDOM.contains(list))
  assert.ok(!cm.contentDOM.contains(list))
  let received = 0
  cm.scrollDOM.addEventListener('wheel', (e) => {
    received += e.deltaY
  })
  const wheel = new window.WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true })
  list.dispatchEvent(wheel)
  assert.equal(wheel.defaultPrevented, false)
  assert.equal(received, 120)
  const y = r.el.style.top
  for (const top of [122, 37, 310, 0]) {
    cm.scrollDOM.scrollTop = top
    cm.scrollDOM.dispatchEvent(new Event('scroll'))
    h.panel.layout()
    await tick()
    assert.equal(r.el.style.top, y)
    assert.equal(list.scrollTop, 0)
    assert.equal(cm.scrollDOM.scrollTop, top)
  }
  h.toggle()
  assert.equal(cm.scrollDOM.querySelector('.mm-panel'), null)
  assert.equal(cm.scrollDOM.style.getPropertyValue('--mm-width'), '')
  assert.ok(!cm.scrollDOM.hasClass('mm-scroll'))
})

test('Панель восстанавливается после позднего появления редактора без события переключения', async (t) => {
  const { h, views, files } = await setup(t, [row('заметка', [first])], false, { shown: true, compact: true }, true)
  assert.equal(h.panel, undefined)
  const before = new Map(files)
  await tick(350)
  assert.ok(h.panel)
  assert.equal(h.compact, true)
  assert.equal(h.panel.rail.hidden, false)
  assert.deepEqual(files, before)
  assert.equal(views[0].editor.cm.state.doc.toString(), docA)
})

test('Явно закрытая панель не открывается при позднем восстановлении редактора', async (t) => {
  const { h } = await setup(t, [], false, { shown: false }, true)
  await tick(350)
  assert.equal(h.panel, undefined)
  assert.equal(h.shown, false)
})

test('Проверка редактора продолжает ждать после прежнего предела повторов', async (t) => {
  const { h, cm, files } = await setup(t, [row('заметка', [first])])
  const before = new Map(files)
  h.panel.destroy()
  h.panel = undefined
  h.trusted.delete(cm)
  const read = h.app.vault.read
  let calls = 0
  h.app.vault.read = async f => f.path === A && ++calls === 1 ? 'ещё не загружено' : read(f)
  h.resolvePlaces(5)
  await tick(25)
  assert.equal(h.panel, undefined)
  await tick(600)
  assert.ok(h.panel)
  assert.equal(cm.state.doc.toString(), docA)
  assert.deepEqual(files, before)
})

test('Команда показа восстанавливает отсутствующую панель за одно нажатие', async (t) => {
  const { h } = await setup(t, [], false, { shown: true })
  h.panel.destroy()
  h.panel = undefined
  commands.get('toggle').checkCallback(false)
  assert.ok(h.panel)
  assert.equal(h.shown, true)
})

test('Ручное закрытие и повторное открытие панели сохраняются при перезапуске', async (t) => {
  const { h, open } = await setup(t, [])
  assert.ok(h.panel)
  h.panel.el.querySelector('.mm-tabs [title="Закрыть панель"]').click()
  open(1)
  await tick(5)
  await h.book.flush()
  assert.equal(h.panel, undefined)
  assert.equal(h.saved.shown, false)
  const { h: next } = await setup(t, [], false, h.saved)
  assert.equal(next.panel, undefined)
  commands.get('toggle').checkCallback(false)
  await next.book.flush()
  assert.ok(next.panel)
  const { h: last } = await setup(t, [], false, next.saved)
  assert.ok(last.panel)
})

test('Стрелка раскрывает подклейку до смены абзаца. Изменения карточек не прокручивают главу', async (t) => {
  const { h, cm, files } = await setup(t, [
    row('длинная', [first]),
    row('соседняя', [place(A, docA, 23)]),
  ])
  const [a, b] = h.book.cards
  const r = h.panel.rows.get(a),
    second = h.panel.rows.get(b)
  const before = structuredClone(h.book.cards.map((c) => c.places))
  const original = new Map(files)
  Object.defineProperty(cm.scrollDOM, 'clientHeight', { value: 600, configurable: true })
  cm.scrollDOM.scrollTop = 80
  let distance = 108
  cm.coordsAtPos = (pos) =>
    new DOMRect(10, (pos >= 23 ? distance : 0) + 40 - cm.scrollDOM.scrollTop, 1, 20)
  h.panel.el.getBoundingClientRect = () => new DOMRect(0, -cm.scrollDOM.scrollTop, 300, 800)
  r.measure = () => ({ full: 220, two: 90, one: 70 })
  second.measure = () => ({ full: 60, two: 60, one: 60 })
  h.panel.layout()
  await tick()
  assert.equal(r.expand.hidden, false)
  assert.equal(r.expand.getAttribute('aria-expanded'), 'false')
  assert.match(r.body.style.maxHeight, /2lh/)
  assert.equal(second.expand.hidden, true)
  const top = r.el.style.top
  r.expand.click()
  await tick()
  assert.equal(r.expand.getAttribute('aria-expanded'), 'true')
  assert.equal(r.body.style.maxHeight, '')
  await at(cm, 8)
  assert.equal(r.open, true)
  await at(cm, 24)
  assert.equal(r.open, false)
  assert.match(r.body.style.maxHeight, /2lh/)
  assert.equal(r.el.style.top, top)
  distance = 78
  h.panel.layout()
  await tick()
  assert.match(r.body.style.maxHeight, /1lh/)
  distance = 300
  h.panel.layout()
  await tick()
  assert.equal(r.expand.hidden, true)
  assert.equal(r.body.style.maxHeight, '')
  assert.equal(cm.scrollDOM.scrollTop, 80)
  assert.deepEqual(
    h.book.cards.map((c) => c.places),
    before,
  )
  assert.deepEqual(files, original)
})

test('При сворачивании последней подклейки место чтения сохраняется до прокрутки обратно', async (t) => {
  const { h, cm } = await setup(t, [row('последняя', [first])])
  const panel = h.panel
  Object.defineProperty(cm.scrollDOM, 'clientHeight', { value: 500, configurable: true })
  cm.scrollDOM.scrollTop = 940
  panel.setHeight(1230)
  assert.equal(panel.el.style.height, '1440px')
  cm.scrollDOM.scrollTop = 875
  cm.scrollDOM.dispatchEvent(new Event('scroll'))
  assert.equal(panel.el.style.height, '1375px')
  cm.scrollDOM.scrollTop = 620
  cm.scrollDOM.dispatchEvent(new Event('scroll'))
  assert.equal(panel.el.style.height, '1230px')
})

test('Запчасти движутся с главой, карточки части имеют собственный список', async (t) => {
  const { h, cm } = await setup(t, [
    row('деталь', [first], A, { kind: 'Запчасти' }),
    row('часть', [], 'Роман/Часть 1', { folder: true }),
  ])
  const panel = h.panel
  panel.tabs.get('Запчасти').click()
  assert.equal(panel.list.parentElement, panel.el)
  assert.equal(panel.el.parentElement, cm.scrollDOM)
  panel.tabs.get('Часть').click()
  assert.equal(panel.list.parentElement, panel.controls)
  const card = panel.rows.get(h.book.cards[1])
  assert.equal(card.expand.getAttribute('aria-expanded'), 'true')
  card.expand.click()
  assert.equal(card.expand.getAttribute('aria-expanded'), 'false')
  await at(cm, 25)
  assert.equal(card.expand.getAttribute('aria-expanded'), 'false')
  panel.tabs.get('Запчасти').click()
  assert.equal(panel.list.parentElement, panel.el)
})

test('Запчасти до и после выделения. Копирование и перенос с проверкой записи, корзина и возврат', async (t) => {
  const { h, cm, files } = await setup(t, [row('маяк', [first])])
  const p = h.panel
  cm.coordsAtPos = () => new DOMRect(5, 150, 1, 20)
  p.tabs.get('Запчасти').click()
  await at(cm, docA.indexOf('\n\n') + 1)
  assert.ok(p.spareTools.hidden)
  await at(cm, 4, 0)
  assert.equal(h.kind, 'Запчасти')
  assert.equal(p.spareTools.hidden, false)
  const [cut, copy] = p.spareTools.querySelectorAll('button')
  assert.ok(cut.querySelector('svg path'))
  copy.click()
  copy.click()
  await tick()
  assert.equal(h.book.cards.length, 2)
  const card = h.book.cards.at(-1)
  assert.equal(files.get(card.path), 'Утро')
  assert.equal(cm.state.doc.toString(), docA)
  assert.equal(card.places.length, 1)
  const r = p.rows.get(card)
  assert.equal(r.other, undefined)
  assert.equal(r.rebind, undefined)
  assert.equal(card.spareMode, 'copy')
  assert.equal(r.badge.getAttribute('aria-label'), 'Скопировано')
  assert.equal(r.badge.dataset.icon, 'copy')
  assert.equal(r.el.querySelector('.mm-heading .mm-expand'), null)
  r.el.querySelector('[title="Удалить запчасть"]').click()
  await h.removals
  assert.ok(!files.has(card.path))
  assert.match(p.undo.textContent, /Запчасть удалена/)
  p.undo.querySelector('button').click()
  await tick()
  assert.equal(files.get(card.path), 'Утро')
  assert.equal(h.book.cards.at(-1).spareMode, 'copy')
  assert.deepEqual(h.book.cards.at(-1).places, card.places)
  p.tabs.get('Подклейки').click()
  await at(cm, 7, 12)
  p.tabs.get('Запчасти').click()
  await tick()
  assert.equal(p.spareTools.hidden, false)
  cut.click()
  await tick()
  assert.equal(files.get(h.book.cards.at(-1).path), 'тихая')
  assert.equal(h.book.cards.at(-1).spareMode, 'cut')
  assert.equal(h.saved.rows.at(-1).spareMode, 'cut')
  const badge = p.rows.get(h.book.cards.at(-1)).badge
  assert.equal(badge.getAttribute('aria-label'), 'Вырезано')
  assert.equal(
    badge.querySelector('path').getAttribute('d'),
    cut.querySelector('path').getAttribute('d'),
  )
  assert.equal(cm.state.doc.toString(), docA.slice(0, 7) + docA.slice(12))
  assert.equal(h.book.cards.at(-1).places.length, 1)
  assert.equal(p.spareTools.hidden, true)
})
test('Если между нажатием и отпусканием мыши выделение изменилось, вырезание отменяется', async (t) => {
  const { h, cm } = await setup(t, [])
  cm.coordsAtPos = () => new DOMRect(5, 150, 1, 20)
  h.panel.tabs.get('Запчасти').click()
  await at(cm, 0, 4)
  const cut = h.panel.spareTools.firstElementChild
  const down = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
  cut.dispatchEvent(down)
  assert.ok(down.defaultPrevented)
  await at(cm, 7, 12)
  cut.click()
  await tick()
  assert.equal(cm.state.doc.toString(), docA)
  assert.equal(h.book.cards.length, 0)
})
test('Повторный щелчок в поле сохраняет прокрутку. Переход на соседнюю вкладку записывает ввод', async (t) => {
  const { h, cm, files } = await setup(t, [row('деталь', [first], A, { kind: 'Запчасти' })])
  const p = h.panel
  p.tabs.get('Запчасти').click()
  const card = h.book.cards[0],
    r = p.rows.get(card)
  cm.scrollDOM.scrollTop = 725
  r.body.click()
  r.input.value = 'Дополненная деталь'
  r.input.dispatchEvent(new Event('input'))
  let editorClicks = 0
  cm.scrollDOM.addEventListener('click', () => editorClicks++)
  const hits = h.highlights
  r.input.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
  cm.scrollDOM.scrollTop = 0 // simulate a host focus scroll back to the caret
  r.input.click()
  await tick()
  assert.equal(h.highlights, hits)
  assert.equal(editorClicks, 0)
  assert.equal(cm.scrollDOM.scrollTop, 725)
  const tab = p.tabs.get('Подклейки')
  const down = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
  tab.dispatchEvent(down)
  assert.ok(down.defaultPrevented)
  assert.equal(document.activeElement, r.input)
  tab.click()
  await h.book.pending
  assert.equal(h.kind, 'Подклейки')
  assert.equal(files.get(card.path), 'Дополненная деталь')
  assert.equal(cm.scrollDOM.scrollTop, 725)
})
test('Открытие карточки справа или в новой вкладке использует файл после сохранения', async (t) => {
  const { h, files, views } = await setup(t, [row('карточка', [first])])
  const opened = []
  const target = { openFile: async (file) => opened.push([file.path, files.get(file.path)]) }
  h.app.workspace.createLeafBySplit = (leaf, dir) => {
    assert.equal(leaf, views[0].leaf)
    assert.equal(dir, 'vertical')
    return target
  }
  h.app.workspace.getLeaf = (mode) => {
    assert.equal(mode, 'tab')
    return target
  }
  const c = h.book.cards[0],
    r = h.panel.rows.get(c)
  r.body.click()
  r.input.value = 'Сохранено'
  r.input.dispatchEvent(new Event('input'))
  for (const name of ['Открыть в соседней панели', 'Открыть отдельной вкладкой']) {
    r.el.querySelector('[title="' + name + '"]').click()
    await tick()
  }
  assert.deepEqual(opened, [
    [c.path, 'Сохранено'],
    [c.path, 'Сохранено'],
  ])
})

test('Завершение записи запчасти не возвращает пользователя на закрытую вкладку', async (t) => {
  const { h, cm, files } = await setup(t, [])
  const p = h.panel
  await at(cm, 0, 4)
  p.tabs.get('Запчасти').click()
  const create = h.book.io.create
  let release, notify
  const started = new Promise((resolve) => {
    notify = resolve
  })
  const wait = new Promise((resolve) => {
    release = resolve
  })
  h.book.io.create = async (...args) => {
    notify()
    await wait
    await create(...args)
  }
  const job = h.spare(false)
  await started
  p.tabs.get('Подклейки').click()
  release()
  await job
  assert.equal(h.kind, 'Подклейки')
  assert.equal(files.get(h.book.cards[0].path), 'Утро')
  assert.equal(cm.state.doc.toString(), docA)
})

test('Вид старых запчастей по исходной привязке. Значки с подсказкой сверху не активируют карточку', async (t) => {
  const spare = (name, places, extra = {}) => row(name, places, A, { kind: 'Запчасти', ...extra })
  const { h, cm } = await setup(t, [
    spare('точка', [point]),
    spare('диапазон', [first]),
    spare('заголовок', [titlePlace(A)]),
    spare('изменена', [point], { spareMode: 'copy' }),
  ])
  h.panel.tabs.get('Запчасти').click()
  const [cut, copy, title, changed] = [...h.panel.rows.values()]
  assert.equal(cut.badge.dataset.mode, 'cut')
  assert.equal(copy.badge.dataset.mode, 'copy')
  assert.equal(title.badge.dataset.mode, 'cut')
  assert.equal(title.c.spareMode, undefined)
  assert.ok(title.c.places[0].title)
  assert.equal(changed.badge.dataset.mode, 'copy')
  const before = cm.state.selection
  for (const row of [cut, copy, title, changed]) {
    assert.equal(row.badge.dataset.placement, 'top')
    assert.equal(row.badge.closest('button'), null)
    row.badge.click()
    assert.equal(row.input, undefined)
    assert.equal(h.selected, undefined)
    assert.equal(cm.state.selection, before)
  }
  assert.equal(cut.c.spareMode, undefined)
  assert.equal(copy.c.spareMode, undefined)
})

test('Смена выделения во время записи сохраняет только копию и не вырезает текст', async (t) => {
  const { h, cm, files } = await setup(t, [])
  await at(cm, 0, 4)
  const create = h.book.io.create
  h.book.io.create = async (...args) => {
    await create(...args)
    cm.dispatch({ selection: { anchor: 7, head: 12 } })
  }
  // The fake Notice throws its message so unexpected failures cannot pass silently.
  await assert.rejects(h.spare(true), /Копия сохранена/)
  assert.equal(cm.state.doc.toString(), docA)
  assert.equal(h.saved.rows[0].spareMode, 'copy')
  assert.equal(files.get(h.saved.rows[0].path), 'Утро')
})


test('Шестерёнка в панели: выбираю каталог произведения, применяю путь, проверяю файлы и привязки', async (t) => {
  const { h, files, cm } = await setup(t, [row('старая', [first, third]), row('чужая', [titlePlace(C)], C)])
  const orig = h.book.cards.find(c => c.path === 'старая.md')
  const places = structuredClone(orig.places), manuscript = cm.state.doc.toString()
  const gear = h.panel.el.querySelector('button[aria-label="Каталог подклеек"]')
  assert.ok(gear); gear.click()
  const form = document.querySelector('.mm-location-form')
  assert.ok(form)
  assert.equal(form.querySelector('select').value, 'Роман/Часть 1')
  assert.equal(form.querySelector('input').value, 'Роман/Часть 1/Подклейки')
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  await tick(120); await h.book.pending
  const destination = 'Роман/Часть 1/Подклейки/01 A/старая.md'
  assert.equal(orig.path, destination); assert.equal(files.get(destination), 'Заметка старая.md')
  assert.equal(files.has('старая.md'), false); assert.equal(files.get('чужая.md'), 'Заметка чужая.md')
  assert.deepEqual(orig.places, places); assert.equal(cm.state.doc.toString(), manuscript)
  assert.equal(h.isRecord(destination), true)
  assert.equal(h.saved.locations[0].target, 'Роман/Часть 1/Подклейки')
  assert.equal(document.querySelector('.mm-location-form'), null)
})

test('Узкая полоса: отдельные свернуть, развернуть, закрыть, все привязки и группировка', async (t) => {
  const { h, cm, open, views, files } = await setup(t, [
    row('две привязки', [first, point, third]),
    row('ещё в этой строке', [place(A, docA, 7, 12)]),
    row('вторая строка', [place(A, docA, 23)]),
    row('деталь', [place(A, docA, 4)], A, { kind: 'Запчасти' }),
  ])
  const panel = h.panel
  const bindings = structuredClone(h.book.cards.map(c => c.places))
  const original = new Map(files)
  Object.defineProperty(cm.scrollDOM, 'clientWidth', { value: 1000, configurable: true })
  cm.coordsAtPos = pos => new DOMRect(10, pos >= 23 ? 120 : 60, 1, 16)
  panel.el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 800)
  const controls = panel.el.querySelector('.mm-tabs')
  assert.ok(controls.querySelector('[title="Каталог подклеек"]'))
  assert.ok(controls.querySelector('[title="Закрыть панель"]'))
  controls.querySelector('[title="Свернуть панель"]').click()
  panel.positionRows()
  assert.equal(h.panel, panel)
  assert.equal(h.compact, true)
  assert.equal(h.shown, true)
  assert.ok(panel.el.classList.contains('mm-compact'))
  assert.equal(panel.rail.hidden, false)
  assert.equal(cm.scrollDOM.style.getPropertyValue('--mm-width'), '48px')
  const marks = [...panel.railMarkers.querySelectorAll('.mm-rail-marker')]
  assert.equal(marks.length, 2)
  assert.equal(marks[0].querySelector('.mm-rail-count').textContent, '3')
  assert.equal(marks[1].querySelector('.mm-rail-count'), null)
  assert.equal(marks[0].style.top, '60px')
  assert.equal(marks[1].style.top, '120px')
  assert.ok(panel.railHeader.querySelector('[title="Закрыть панель"]'))
  assert.ok(panel.railHeader.querySelector('[title="Развернуть панель"]'))
  marks[1].click()
  assert.equal(h.compact, false)
  assert.equal(h.selected, h.book.cards[2])
  assert.equal(panel.rail.hidden, true)
  assert.equal(cm.scrollDOM.style.getPropertyValue('--mm-width'), '320px')
  assert.deepEqual(h.book.cards.map(c => c.places), bindings)
  assert.deepEqual(files, original)
  assert.equal(cm.state.doc.toString(), docA)
  controls.querySelector('[title="Свернуть панель"]').click()
  open(1)
  await tick()
  const b = h.panel
  assert.ok(h.compact)
  assert.equal(b.rail.hidden, false)
  assert.equal(b.railMarkers.querySelectorAll('.mm-rail-marker').length, 1)
  assert.equal(views[1].editor.cm.state.doc.toString(), docB)
  b.railHeader.querySelector('[title="Развернуть панель"]').click()
  assert.equal(h.compact, false)
  b.el.querySelector('.mm-tabs [title="Свернуть панель"]').click()
  b.railHeader.querySelector('[title="Закрыть панель"]').click()
  assert.equal(h.shown, false)
  assert.equal(h.panel, undefined)
  assert.equal(h.compact, false)
  commands.get('toggle').checkCallback(false)
  assert.ok(h.shown)
  assert.ok(!h.compact)
})

test('Узкая полоса сохраняет режим после перезапуска, но добавление раскрывает панель', async (t) => {
  const { h } = await setup(t, [row('заметка', [first])])
  commands.get('compact').checkCallback(false)
  assert.equal(h.compact, true)
  await h.book.flush()
  assert.equal(h.saved.compact, true)
  const { h: next, cm } = await setup(t, [row('заметка', [first])], false, h.saved)
  assert.equal(next.compact, true)
  assert.equal(next.panel.rail.hidden, false)
  commands.get('add').checkCallback(false)
  assert.equal(next.compact, false)
  assert.ok(next.panel.rows.get(next.selected).input)
  assert.equal(cm.state.doc.toString(), docA)
})

test('Сворачивание при вводе сохраняет последнюю правку и ширину, не меняет рукопись', async (t) => {
  const { h, cm, files } = await setup(t, [row('заметка', [first])])
  const card = h.book.cards[0]
  h.panel.edit(card)
  const input = h.panel.rows.get(card).input
  input.value = 'Сохранить эту строку'
  input.dispatchEvent(new Event('input'))
  h.width = 515
  h.panel.el.querySelector('.mm-tabs [title="Свернуть панель"]').click()
  await h.book.flush()
  assert.equal(card.text, 'Сохранить эту строку')
  assert.equal(files.get(card.path), 'Сохранить эту строку')
  assert.equal(cm.state.doc.toString(), docA)
  assert.equal(h.width, 515)
  h.panel.railHeader.querySelector('[title="Развернуть панель"]').click()
  assert.equal(h.width, 515)
  assert.equal(card.editing, false)
  assert.equal(h.panel.rows.get(card).body.textContent, 'Сохранить эту строку')
})

test('Перепривязка по перемещению одного курсора без pointerup на contentDOM', async (t) => {
  const { h, cm, files } = await setup(t, [row('курсор', [first])])
  const card = h.book.cards[0], rowA = h.panel.rows.get(card)
  const before = structuredClone(card.places), original = new Map(files)
  await at(cm, 3)
  rowA.rebind.click()
  const confirm = () => h.panel.message.querySelector('button')
  assert.ok(confirm().disabled)
  // Focus-only/same-position transaction is not an explicit new location.
  await at(cm, 3)
  assert.ok(confirm().disabled)
  // This can be the only editor event when an extension consumes mouseup.
  await at(cm, 15)
  assert.ok(!confirm().disabled)
  assert.equal(h.pending.candidate.from, 15)
  assert.equal(h.pending.candidate.to, 15)
  assert.deepEqual(card.places, before)
  confirm().click()
  await tick()
  assert.equal(card.places[0].from, 15)
  assert.equal(card.places[0].to, 15)
  assert.equal(files.get(A), original.get(A))
  assert.equal(files.get(card.path), original.get(card.path))
  assert.ok(rowA.el.isConnected)
})

test('Повторный щелчок в той же позиции, отменённый pointer и старая задача не подтверждают новую привязку автоматически', async (t) => {
  const { h, cm } = await setup(t, [row('курсор', [first])])
  const card = h.book.cards[0], rowA = h.panel.rows.get(card)
  const confirm = () => h.panel.message.querySelector('button')
  await at(cm, 15)
  rowA.rebind.click()
  assert.ok(confirm().disabled)
  cm.contentDOM.dispatchEvent(new Event('pointerdown'))
  cm.contentDOM.dispatchEvent(new Event('pointercancel'))
  cm.contentDOM.dispatchEvent(new Event('pointerup'))
  await tick()
  assert.ok(confirm().disabled)
  cm.contentDOM.dispatchEvent(new Event('pointerdown'))
  cm.contentDOM.dispatchEvent(new Event('pointerup'))
  await tick()
  assert.ok(!confirm().disabled)
  assert.equal(h.pending.candidate.from, 15)
  assert.equal(h.pending.candidate.to, 15)
  await at(cm, 15)
  assert.ok(!confirm().disabled)
  h.panel.message.querySelectorAll('button')[2].click()
  cm.contentDOM.dispatchEvent(new Event('pointerdown'))
  cm.contentDOM.dispatchEvent(new Event('pointerup'))
  rowA.rebind.click()
  await tick()
  assert.ok(confirm().disabled)
  await at(cm, 7)
  assert.ok(!confirm().disabled)
  cm.dispatch({ userEvent: 'input', changes: { from: 0, insert: '!' } })
  await tick()
  assert.ok(confirm().disabled)
})

test('Единая тройка: копия и перенос из подклеек, плюс из запчастей, без двух подсказок', async (t) => {
  const { h, cm, files } = await setup(t, [])
  const p = h.panel
  cm.coordsAtPos = () => new DOMRect(5, 150, 1, 20)
  await at(cm, 0, 4)
  assert.equal(p.captureTools.hidden, false)
  assert.equal(p.spareTools.hidden, false)
  assert.equal(p.plus.hasAttribute('title'), false)
  assert.equal(p.plus.hasAttribute('aria-label'), false)
  assert.equal(document.getElementById(p.plus.getAttribute('aria-labelledby')).textContent, 'Добавить подклейку')
  assert.equal(p.captureTools.hasClass('mm-capture-spares'), false)
  const [cut, copy] = p.spareTools.querySelectorAll('button')
  copy.click()
  await tick()
  assert.equal(h.kind, 'Запчасти')
  assert.equal(p.captureTools.hasClass('mm-capture-spares'), true)
  assert.equal(files.get(h.book.cards[0].path), 'Утро')
  assert.equal(cm.state.doc.toString(), docA)
  const blank = docA.indexOf('\n\n') + 1
  await at(cm, blank)
  assert.equal(p.spareTools.hidden, true)
  assert.equal(p.captureTools.hidden, false)
  assert.equal(p.plus.hidden, false)
  p.plus.click()
  assert.equal(h.kind, 'Подклейки')
  const note = h.book.cards.at(-1), r = p.rows.get(note)
  assert.equal(note.places[0].from, blank)
  assert.equal(note.places[0].to, blank)
  r.input.value = 'Примечание'
  r.input.dispatchEvent(new Event('input'))
  r.input.blur()
  await h.book.flush()
  // Cut directly from the chapter tab, preserving the copy-first contract.
  await at(cm, 7, 12)
  assert.equal(p.spareTools.hidden, false)
  cut.click()
  await tick()
  assert.equal(h.kind, 'Запчасти')
  const spare = h.book.cards.at(-1)
  assert.equal(spare.spareMode, 'cut')
  assert.equal(files.get(spare.path), 'тихая')
  assert.equal(cm.state.doc.toString(), docA.slice(0, 7) + docA.slice(12))
})

test('Добавить привязку через несколько глав: курсор, искать дальше, подтверждение, без изменения рукописи', async (t) => {
  const { h, cm, open, views, files } = await setup(t, [
    row('исходная', [first, point]), row('чужая', [third], B),
  ])
  const [card, unrelated] = h.book.cards
  const old = structuredClone(card.places), other = structuredClone(unrelated.places)
  const rowA = h.panel.rows.get(card)
  const add = rowA.el.querySelector('[title="Добавить привязку"]')
  assert.ok(add && !rowA.rebind.hidden)
  add.click()
  const badge = document.querySelector('.mm-binding-cursor')
  assert.ok(badge?.querySelector('svg'))
  assert.match(h.panel.message.textContent, /Добавить привязку/)
  const move = new window.MouseEvent('pointermove', { bubbles: true, clientX: 43, clientY: 61 })
  document.body.dispatchEvent(move)
  assert.equal(badge.style.left, '57px')
  assert.equal(badge.style.top, '75px')
  const buttons = () => [...h.panel.message.querySelectorAll('button')]
  assert.deepEqual(buttons().map(b=>b.textContent), ['Подтвердить','Искать дальше','Отмена'])
  assert.ok(buttons()[0].disabled)
  await at(cm, 7, 12)
  assert.ok(!buttons()[0].disabled)
  buttons()[1].click()
  assert.ok(buttons()[0].disabled)
  assert.equal(h.pending.card, card)
  assert.deepEqual(card.places, old)
  open(1)
  await tick()
  assert.equal(h.pending.card, card)
  assert.ok(buttons()[0].disabled)
  assert.equal(document.querySelector('.mm-binding-cursor'), badge)
  await at(views[1].editor.cm, 0, 5)
  assert.ok(!buttons()[0].disabled)
  open(2)
  await tick()
  assert.ok(buttons()[0].disabled)
  assert.equal(h.pending.card, card)
  await at(views[2].editor.cm, 0, 6)
  buttons()[0].click()
  await tick()
  assert.equal(h.pending, undefined)
  assert.equal(document.querySelector('.mm-binding-cursor'), null)
  assert.deepEqual(card.places.slice(0,2), old)
  assert.equal(card.places[2].path, C)
  assert.equal(card.places[2].quote, 'Яблоки')
  assert.deepEqual(unrelated.places, other)
  assert.equal(h.panel.rows.has(card), true)
  assert.equal(files.get(card.path), 'Заметка исходная.md')
  assert.deepEqual(views.map(v=>v.editor.cm.state.doc.toString()), [docA,docB,docC])
})

test('Перепривязка активной цитаты из многоточечной подклейки, отмена Esc и только одна изменённая связь', async(t) => {
  const {h, cm, open, views} = await setup(t,[row('две', [first, point, third])])
  const card = h.book.cards[0], saved = structuredClone(card.places)
  await at(cm, 14)
  const r = h.panel.rows.get(card)
  assert.equal(h.panel.primary(card).id, point.id)
  assert.equal(r.rebind.hidden,false)
  r.rebind.click()
  assert.equal(h.pending.old.id,point.id)
  open(2)
  await tick()
  await at(views[2].editor.cm,0,6)
  const escape = new window.KeyboardEvent('keydown',{key:'Escape', bubbles:true,cancelable:true})
  views[2].editor.cm.contentDOM.dispatchEvent(escape)
  assert.equal(escape.defaultPrevented,true)
  assert.equal(h.pending,undefined)
  assert.equal(document.querySelector('.mm-binding-cursor'),null)
  assert.deepEqual(card.places,saved)
  open(0)
  await tick()
  await at(cm,14)
  h.panel.rows.get(card).rebind.click()
  open(2)
  await tick()
  const cmC = views[2].editor.cm
  cmC.contentDOM.dispatchEvent(new Event('pointerdown'))
  await at(cmC,0,6)
  cmC.contentDOM.dispatchEvent(new Event('pointerup'))
  await tick()
  assert.ok(!h.panel.message.querySelector('button').disabled)
  h.panel.message.querySelector('button').click()
  await tick()
  assert.equal(card.places.length,3)
  assert.deepEqual(card.places[0],saved[0])
  assert.deepEqual(card.places[2],saved[2])
  assert.equal(card.places[1].id,saved[1].id)
  assert.equal(card.places[1].path,C)
  assert.equal(card.places[1].quote,'Яблоки')
  assert.equal(card.home,A)
})

test('Единственная привязка переносится к другой главе с прежним ID и единственным файлом', async(t) => {
  const {h, open, views, files} = await setup(t,[row('одна', [first])])
  const card = h.book.cards[0], saved = structuredClone(card.places[0])
  const text = files.get(card.path)
  h.panel.rows.get(card).rebind.click()
  open(2)
  await tick()
  await at(views[2].editor.cm,0,6)
  assert.ok(!h.panel.message.querySelector('button').disabled)
  h.panel.message.querySelector('button').click()
  await tick()
  await h.book.flush()
  assert.equal(card.places.length,1)
  assert.equal(card.places[0].id,saved.id)
  assert.equal(card.places[0].path,C)
  assert.equal(card.home,C)
  assert.equal(files.size,1)
  assert.equal(files.get(card.path),text)
  assert.equal(views[0].editor.cm.state.doc.toString(),docA)
  assert.equal(views[2].editor.cm.state.doc.toString(),docC)
  open(0)
  await tick()
  assert.equal(h.panel.rows.has(card),false)
  open(2)
  await tick()
  assert.ok(h.panel.rows.has(card))
})

test('Запчасти без выделения: слово внутри, на границе, сложное слово, пробелы, оба режима', async(t) => {
  const {h, cm, files} = await setup(t,[])
  const p=h.panel
  cm.coordsAtPos=()=>new DOMRect(5,150,1,20)
  await at(cm,2) // Утро, inside
  const [cut,copy]=p.spareTools.querySelectorAll('button')
  assert.equal(copy.disabled,false)
  copy.click()
  await tick()
  const a=h.book.cards.at(-1)
  assert.equal(h.kind,'Запчасти')
  assert.equal(files.get(a.path),'Утро')
  assert.equal(a.places[0].quote,'Утро')
  assert.equal(cm.state.selection.main.empty,true)
  assert.equal(cm.state.doc.toString(),docA)
  await at(cm,docA.indexOf('тихая'))
  assert.equal(cut.disabled,false)
  cut.click()
  await tick()
  const b=h.book.cards.at(-1)
  assert.equal(files.get(b.path),'тихая')
  assert.equal(b.spareMode,'cut')
  assert.equal(cm.state.doc.toString(),docA.replace('тихая',''))
  assert.equal(cm.state.selection.main.empty,true)
  // End of a word is also a valid caret; punctuation stays outside.
  const text='дхарма-кше́тра,  — ночь.'
  cm.dispatch({userEvent:'input', changes:{from:0,to:cm.state.doc.length,insert:text}})
  await at(cm,text.indexOf(','))
  assert.deepEqual(h.spareRange(),{from:0,to:text.indexOf(',')})
  copy.click()
  await tick()
  assert.equal(files.get(h.book.cards.at(-1).path),'дхарма-кше́тра')
  assert.equal(cm.state.doc.toString(),text)
  await at(cm,text.indexOf('—'))
  assert.equal(h.spareRange(),undefined)
  assert.ok(cut.disabled && copy.disabled)
  const count=h.book.cards.length
  cut.click()
  copy.click()
  await tick()
  assert.equal(h.book.cards.length,count)
  assert.equal(cm.state.doc.toString(),text)
  await at(cm,text.indexOf('ночь')+4)
  assert.deepEqual(h.spareRange(),{from:text.indexOf('ночь'),to:text.indexOf('.')})
  cut.click()
  await tick()
  assert.equal(files.get(h.book.cards.at(-1).path),'ночь')
  assert.equal(cm.state.doc.toString(),text.replace('ночь',''))
})
test('Смена курсора между нажатием и отпусканием не вырезает другое слово', async(t) => {
  const {h, cm}=await setup(t,[])
  cm.coordsAtPos=()=>new DOMRect(5,150,1,20)
  await at(cm,2)
  const cut=h.panel.spareTools.firstElementChild
  const down=new window.MouseEvent('mousedown',{bubbles:true,cancelable:true})
  cut.dispatchEvent(down)
  assert.ok(down.defaultPrevented)
  await at(cm,9)
  cut.click()
  await tick()
  assert.equal(h.book.cards.length,0)
  assert.equal(cm.state.doc.toString(),docA)
})
