import test from 'node:test'
import assert from 'node:assert/strict'
import { ChangeSet } from '@codemirror/state'
import { place, follow, resolve, stamp } from '../anchors.ts'
import { Notebook } from '../store.ts'
globalThis.window = globalThis
function range(doc, word) {
  const start = doc.indexOf(word)
  assert.ok(start >= 0)
  return place('A', doc, start, start + word.length)
}
function change(places, doc, edits) {
  const cs = ChangeSet.of(edits, doc.length)
  let text = '',
    prev = 0
  cs.iterChanges((a, b, c, d, insert) => {
    text += doc.slice(prev, a) + insert.toString()
    prev = b
  })
  text += doc.slice(prev)
  follow(places, doc, text, cs)
  return text
}
const base = 'Слева -- "парус" и "маяк" - рядом.\n\nТихая бухта...'
const formatted = 'Слева — «парус» и «маяк» — рядом.\n\nТихая бухта…'
test('Форматирование целого документа, точки и две независимые карточки, отмена, перезапуск', () => {
  const a = range(base, '"парус"'),
    b = range(base, 'маяк'),
    c = place('A', base, base.indexOf('маяк') + 2)
  const end = range(base, 'бухта...')
  const points = [a, b, c, end]
  const original = structuredClone(points)
  change(points, base, { from: 0, to: base.length, insert: formatted })
  assert.equal(a.quote, '«парус»')
  assert.equal(b.quote, 'маяк')
  assert.equal(c.from, formatted.indexOf('маяк') + 2)
  assert.equal(end.quote, 'бухта…')
  for (const p of points) {
    assert.ok(!p.lost && !p.removed)
    assert.ok(resolve(structuredClone(p), formatted))
    assert.equal(p.stamp, stamp(formatted))
  }
  change(points, formatted, { from: 0, to: formatted.length, insert: base })
  assert.deepEqual(points, original)
})
test('Устаревший флаг удаления из 0.2.0 при однозначном контексте', () => {
  const p = range(base, '"маяк"')
  p.removed = p.lost = true
  assert.ok(resolve(p, formatted))
  assert.equal(p.quote, '«маяк»')
  assert.ok(!p.removed)
})
test('Замена кавычек, знака перед фрагментом и тире внутри', () => {
  const p = range(base, '"маяк" - рядом')
  const next = change([p], base, [
    { from: 6, to: 8, insert: '—' },
    ...Array.from(base.matchAll(/"/g), (m, i) => ({
      from: m.index,
      to: m.index + 1,
      insert: i % 2 ? '»' : '«',
    })),
    { from: base.lastIndexOf('-'), to: base.lastIndexOf('-') + 1, insert: '—' },
  ])
  assert.equal(p.quote, '«маяк» — рядом')
  assert.equal(p.from, next.indexOf('«маяк'))
})
test('Реальное удаление через замену всего текста и отмена', () => {
  const a = range(base, 'парус'),
    b = range(base, 'маяк')
  const next = change([a, b], base, { from: 0, to: base.length, insert: base.replace('парус', '') })
  assert.ok(a.lost && a.removed)
  assert.equal(b.quote, 'маяк')
  assert.ok(!b.lost)
  change([a, b], next, { from: 0, to: next.length, insert: base })
  assert.ok(!a.lost && !a.removed)
})
test('Не угадывать при двух одинаковых контекстах, включая массовую замену', () => {
  const p = range(base, 'маяк')
  assert.equal(resolve(structuredClone(p), formatted + formatted), false)
  change([p], base, { from: 0, to: base.length, insert: formatted + formatted })
  assert.ok(p.lost && !p.removed)
})
test('Курсор в соседнем слове и удаление нескольких букв не гасят вторую карточку', () => {
  const a = place('A', base, base.indexOf('маяк') + 2)
  const b = range(base, 'парус')
  const t = change([a, b], base, { from: b.from, to: b.to })
  assert.ok(b.removed && !a.lost)
  assert.equal(a.from, t.indexOf('маяк') + 2)
})
test('Длинное выделение и UTF-16 при независимых заменах', () => {
  const doc = '🖋️ ' + base.repeat(15)
  const p = place('A', doc, doc.indexOf('парус'), doc.lastIndexOf('маяк') + 4)
  const after = doc.replaceAll('--', '—')
  change([p], doc, { from: 0, to: doc.length, insert: after })
  assert.deepEqual([p.from, p.to], [after.indexOf('парус'), after.lastIndexOf('маяк') + 4])
})
test('Окончания Markdown, пробелы, чтение старых файлов без записи и запчасти', async () => {
  const writes = []
  const old = '**текст**  \r\n\r\n  \r\n'
  const book = new Notebook(
    {
      read: async () => old,
      index: async () => {},
      update: async (p, b, t) => writes.push(t),
      create: async (p, t) => writes.push(t),
    },
    assert.fail,
  )
  await book.load([{ kind: 'Подклейки', path: 'x.md', home: 'A', places: [], created: 1 }])
  await book.flush()
  assert.deepEqual(writes, [])
  const body = '*А*  \r\n\r\nБ  \r\n'
  book.edit(book.cards[0], body + '   \r\n\r\n')
  await book.flush()
  assert.equal(writes[0], body)
  const spare = book.add(place('A', '0123', 1), 'Запчасти', old)
  await book.save(spare)
  assert.equal(writes[1], old)
})
test('При полной смене содержания случайно уцелевшие буквы не подменяют место', () => {
  const old = 'Дом у окна.'
  const p = range(old, 'окна')
  change([p], old, { from: 0, to: old.length, insert: 'Совсем иначе' })
  assert.ok(p.lost && !p.removed)
})
test('Одинаковые абзацы вне замены и повторное открытие после типографа', () => {
  const paragraph = 'а'.repeat(60) + 'запись' + 'б'.repeat(60)
  const old = paragraph + paragraph + ' конец'
  const p = range(old, 'запись')
  const result = change([p], old, { from: old.length - 5, to: old.length, insert: 'начало' })
  assert.equal(p.from, 60)
  assert.ok(!p.lost && resolve(p, result))
  const q = place('A', base, base.indexOf('маяк') + 2)
  assert.ok(resolve(q, formatted))
  assert.equal(q.from, formatted.indexOf('маяк') + 2)
})
test('Индекс 0.2.0 из 33 вымышленных подклеек, переименование и второй запуск', async () => {
  const paths = ['Книга/Часть 1/01 A.md', 'Книга/Часть 1/02 B.md']
  let saved
  const files = new Map()
  const records = Array.from({ length: 33 }, (_, i) => {
    const home = i === 32 ? 'Книга' : paths[0]
    const path = 'Книга. Подклейки/' + (i === 32 ? 'Общая' : 'Часть 1/01 A/' + i) + '.md'
    files.set(path, 'заметка ' + i + '\n\n')
    return {
      kind: 'Подклейки',
      created: 500 + i,
      mirrored: true,
      home,
      path,
      ...(i === 32 ? { folder: true } : {}),
      places: i === 32 ? [] : [place(paths[0], base, 2), place(paths[1], formatted, 5, 7)],
    }
  })
  const io = {
    read: async (p) => files.get(p),
    index: async (data) => (saved = structuredClone(data)),
    move: async (a, b) => {
      files.set(b, files.get(a))
      files.delete(a)
      return b
    },
  }
  const book = new Notebook(io, assert.fail)
  await book.load(records)
  await book.flush()
  assert.deepEqual(saved, records)
  book.rename(paths[0], 'Книга/Часть 1/01 C.md')
  await book.flush()
  const second = new Notebook(io, assert.fail)
  await second.load(saved)
  assert.equal(second.here('Книга/Часть 1/01 C.md').length, 32)
  assert.equal(second.here(paths[1]).length, 32)
  assert.equal(second.inFolder('Книга').length, 1)
  assert.equal(files.size, 33)
  for (const [i, c] of second.cards.entries()) {
    assert.equal(c.text, 'заметка ' + i + '\n\n')
    assert.deepEqual(
      c.places.map((p) => p.id),
      records[i].places.map((p) => p.id),
    )
  }
})
