import test from 'node:test'
import assert from 'node:assert/strict'
import { ChangeSet } from '@codemirror/state'
import { place, titlePlace, follow, resolve, wordRanges } from '../anchors.ts'
import { Notebook } from '../store.ts'
globalThis.window = globalThis
test('Две главы, быстрый переход, удаление второй метки T001 и Undo', async () => {
  const files = new Map()
  let rows = []
  const io = {
    read: (k) => files.get(k),
    create: (k, v) => files.set(k, v),
    index: (v) => (rows = v),
    update: (k, old, v) => {
      assert.equal(files.get(k), old)
      files.set(k, v)
    },
  }
  const book = new Notebook(io, assert.fail)
  const a = 'Код TEST01, блок 002.',
    b = 'T001, затем T001.'
  const card = book.add(place('CaseA', a, 4))
  book.edit(card, 'проверить A001')
  await book.flush()
  const at = b.lastIndexOf('T001')
  const p = place('CaseB', b, at, at + 4)
  card.places.push(p)
  book.edit(card, 'проверить A001 и **B002**')
  const saving = book.flush()
  assert.equal(book.here('CaseA')[0], book.here('CaseB')[0])
  await saving
  assert.equal(files.size, 1)
  assert.equal(files.get(card.path), 'проверить A001 и **B002**')
  const cut = b.slice(0, at) + '.'
  follow([p], b, cut, ChangeSet.of({ from: at, to: at + 4 }, b.length))
  assert.equal(p.lost, true)
  await book.sync()
  await book.load(rows)
  const restored = book.here('CaseB')[0].places[1]
  follow([restored], cut, b, ChangeSet.of({ from: at, insert: 'T001' }, cut.length))
  assert.equal(restored.lost, false)
  assert.equal(restored.from, at)
  assert.equal(book.here('CaseA')[0].text, 'проверить A001 и **B002**')
})

test('Не переходить на дубль после внешней правки', () => {
  const para = 'а'.repeat(60) + 'Z001' + 'б'.repeat(60)
  const p = place('A', para + para, para.length + 60, para.length + 64)
  assert.equal(resolve(p, para), false)
  assert.equal(resolve(p, para + para), true)
  assert.equal(p.from, para.length + 60)
})
test('Актуальные координаты после вставки и частичной правки', () => {
  const x = '...Z002...Z002'
  const a = place('A', x, 3, 7),
    b = place('A', x, 10, 14),
    point = place('A', x, 9)
  const next = 'Test1. ' + x
  follow([a, b, point], x, next, ChangeSet.of({ from: 0, insert: 'Test1. ' }, x.length))
  assert.deepEqual([a.from, b.from, point.from], [10, 17, 16])
  follow(
    [a, b, point],
    next,
    next.slice(0, 18) + 'a' + next.slice(19),
    ChangeSet.of({ from: 18, to: 19, insert: 'a' }, next.length),
  )
  assert.deepEqual([a.quote, b.quote], ['Z002', 'Za02'])
})
test('Пустой ввод, отложенная запись, ручная правка при открытой карточке', async () => {
  let content,
    writes = 0
  const io = {
    read: () => content,
    create: (_, text) => {
      content = text
      writes++
    },
    update: () => {
      writes++
    },
    index: () => {},
  }
  const book = new Notebook(io, assert.fail)
  book.add(place('A', 'тест', 1))
  await book.flush()
  assert.equal(book.cards.length, 0)
  assert.equal(writes, 0)
  const card = book.add(place('A', 'тест', 1))
  book.edit(card, 'начало')
  await new Promise((r) => setTimeout(r, 370))
  assert.equal(content, 'начало')
  card.editing = true
  content = 'вручную'
  await book.refresh(card)
  book.edit(card, 'хвост')
  await book.flush()
  assert.ok(card.problem)
  assert.equal(content, 'вручную')
  assert.equal(writes, 1)
})

test('Точечная подсветка внутри слова, включая дефис, ё и ударение', () => {
  const text = 'А001 чьё-то сло́во'
  const marks = (pos) =>
    wordRanges(text, 100 + pos, 100).map((r) => text.slice(r.from - 100, r.to - 100))
  assert.deepEqual(marks(8), ['чьё-то'])
  assert.deepEqual(marks(15), ['сло́во'])
  assert.deepEqual(marks(0), ['А001'])
  assert.deepEqual(marks(text.length), ['сло́во'])
})
test('На границе и между словами отмечаются оба слова без разделителей', () => {
  const text = 'А001, —  Б002!'
  for (const pos of [4, 5, 7, 9]) {
    assert.deepEqual(wordRanges(text, pos), [
      { from: 0, to: 4 },
      { from: 9, to: 13 },
    ])
  }
  assert.deepEqual(wordRanges('  —  ', 1), [])
  assert.deepEqual(wordRanges('тест тест', 7), [{ from: 5, to: 9 }])
})

test('Название не зависит от совпадений, правок и удаления всего текста', () => {
  const text = 'А001 А001'
  const title = titlePlace('А001.md')
  const body = place('А001.md', text, 1)
  follow([title, body], text, '', ChangeSet.of({ from: 0, to: text.length }, text.length))
  assert.equal(title.lost, false)
  assert.equal(body.lost, true)
  const saved = JSON.parse(JSON.stringify(title))
  saved.path = 'Б002.md'
  assert.equal(resolve(saved, 'Б002 Б002'), true)
  assert.deepEqual(saved, { ...title, path: 'Б002.md' })
  follow([title, body], '', text, ChangeSet.of({ from: 0, insert: text }, 0))
  assert.equal(body.lost, false)
  assert.equal(body.from, 1)
})

test('Стирание по буквам и одно Undo для выделения и точки внутри слова', () => {
  const text = 'А001 Б002 Б002'
  for (const back of [true, false]) {
    let before = text
    const selection = place('A', text, 5, 9),
      point = place('A', text, 7)
    for (let i = 0; i < 4; i++) {
      const from = back ? 8 - i : 5
      const after = before.slice(0, from) + before.slice(from + 1)
      follow([selection, point], before, after, ChangeSet.of({ from, to: from + 1 }, before.length))
      before = after
    }
    assert.ok(selection.lost && point.lost)
    follow(
      [selection, point],
      before,
      text,
      ChangeSet.of({ from: 5, insert: 'Б002' }, before.length),
    )
    assert.deepEqual(selection, place('A', text, 5, 9, selection.id))
    assert.deepEqual(point, place('A', text, 7, 7, point.id))
  }
})

test('Корзина получает последнюю правку и удаляет одну подклейку из всех глав', async () => {
  const files = new Map(),
    trash = new Map()
  let rows
  const book = new Notebook(
    {
      create: (path, text) => files.set(path, text),
      update: (path, base, text) => files.set(path, text),
      trash: (path, base) => {
        assert.equal(files.get(path), base)
        trash.set(path, base)
        files.delete(path)
      },
      index: (data) => (rows = data),
    },
    assert.fail,
  )
  const c = book.add(place('A', 'A001', 1))
  c.places.push(place('B', 'B002', 2))
  const other = book.add(place('A', 'A001', 3), 'Запчасти', 'A001')
  book.edit(c, '001')
  await book.flush()
  book.edit(c, '002')
  await book.remove(c)
  assert.equal(trash.get(c.path), '002')
  assert.equal(trash.size, 1)
  assert.equal(files.get(other.path), 'A001')
  assert.deepEqual(book.here('A'), [other])
  assert.deepEqual(book.here('B'), [])
  assert.deepEqual(
    rows.map((r) => r.path),
    [other.path],
  )
  await book.remove(other)
  assert.equal(trash.get(other.path), 'A001')
  assert.equal(book.cards.length, 0)
  assert.equal(book.undo.at(-1).row.kind, 'Запчасти')
  const result = await book.restore()
  assert.equal(result.card.kind, 'Запчасти')
  assert.deepEqual(result.card.places, other.places)
  assert.equal(files.get(other.path), 'A001')
})
test('Если корзина недоступна, карточка и связи остаются', async () => {
  const book = new Notebook(
    {
      create: () => {},
      index: () => {},
      trash: () => {
        throw Error('offline')
      },
    },
    () => {},
  )
  const c = book.add(place('A', 'A001', 2), 'Подклейки', 'A001')
  await assert.rejects(book.remove(c), /offline/)
  assert.deepEqual(book.here('A'), [c])
  assert.equal(c.places.length, 1)
})
