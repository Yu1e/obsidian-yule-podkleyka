import test from 'node:test'
import assert from 'node:assert/strict'
import { bands, previews, rowGap } from '../layout.ts'
import { Notebook } from '../store.ts'
import { place } from '../anchors.ts'

test('Семь подклеек на строке, три ширины панели и сохранение порядка слов', () => {
  const cards = Array.from({ length: 7 }, (_, i) => ({ line: 1, y: 120 + (i % 2), position: i }))
  for (const [width, expected] of [
    [302, [1, 1, 1, 1, 1, 1, 1]],
    [832, [3, 3, 1]],
    [1982, [7]],
  ]) {
    const rows = bands(cards, width, 240, 6)
    assert.deepEqual(
      rows.map((b) => b.items.length),
      expected,
    )
    assert.deepEqual(
      rows.flatMap((b) => b.items),
      cards,
    )
    assert.ok(rows.every((b) => (width + 8) / b.columns - 8 >= 240))
  }
})

test('Перенос строки, следующая строка и потерянные привязки не попадают в один ряд', () => {
  const items = [
    { line: 1, y: 100 },
    { line: 1, y: 124 },
    { line: 2, y: 125 },
    { line: null, y: Infinity },
    { line: null, y: Infinity },
  ]
  assert.equal(bands(items, 2000, 240, 6).length, 5)
})

test('Обновление категории сохраняет путь, запись и привязки старой версии', async () => {
  const old = {
    kind: 'Примечания',
    path: 'Поля рукописи/Примечания/A001.md',
    home: 'B001.md',
    created: 1,
    places: [place('B001.md', 'A001', 2)],
  }
  let written = []
  const book = new Notebook(
    {
      read: async (path) => {
        assert.equal(path, old.path)
        return 'A001'
      },
      index: async (rows) => {
        written = rows
      },
    },
    assert.fail,
  )
  await book.load([old])
  assert.equal(book.cards[0].text, 'A001')
  await book.sync()
  assert.deepEqual(written, [{ ...old, kind: 'Подклейки' }])
  const newCard = book.add(place('B001.md', 'A001', 0))
  assert.ok(newCard.path.startsWith('Поля рукописи/Подклейки/'))
})

test('Тесное место. Сначала две строки, затем одна, короткая соседняя карточка не сворачивается', () => {
  const long = { full: 175, two: 90, one: 70 }
  const short = { full: 65, two: 65, one: 65 }
  const rows = [[long, short]]
  assert.deepEqual(previews(rows, 175 + rowGap), [[0, 0]])
  assert.deepEqual(previews(rows, 90 + rowGap), [[2, 0]])
  assert.deepEqual(previews(rows, 89 + rowGap), [[1, 0]])
  assert.deepEqual(previews(rows, -10), [[1, 0]])
  assert.deepEqual(previews(rows, 200), [[0, 0]])
})

test('Семь карточек перестраиваются в 7, 4, 3 и 1 ряд. Высоты и сворачивание пересчитываются в обе стороны', () => {
  const items = Array.from({ length: 7 }, () => ({ y: 30, line: 3 }))
  for (const [width, count, clipped] of [
    [302, 7, 7],
    [690, 4, 7],
    [1000, 3, 3],
    [1982, 1, 0],
    [302, 7, 7],
  ]) {
    const rows = bands(items, width, 250, 6)
    assert.equal(rows.length, count)
    const sizes = rows.map((r) => r.items.map(() => ({ full: 130, two: 90, one: 70 })))
    const result = previews(sizes, 370)
    assert.equal(result.flat().filter(Boolean).length, clipped)
  }
})

test('Самая высокая карточка в каждом ряду задаёт высоту. Соседние ряды используют один интервал', () => {
  const tall = { full: 260, two: 90, one: 70 },
    ordinary = { full: 130, two: 90, one: 70 }
  const rows = [[tall, ordinary], [ordinary]]
  assert.deepEqual(previews(rows, 390 + 2 * rowGap), [[0, 0], [0]])
  assert.deepEqual(previews(rows, 220 + 2 * rowGap), [[2, 2], [0]])
  assert.deepEqual(previews(rows, 180 + 2 * rowGap), [[2, 2], [2]])
  assert.deepEqual(previews(rows, 140 + 2 * rowGap), [[1, 1], [1]])
})
