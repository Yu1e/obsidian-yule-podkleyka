import test from 'node:test'
import assert from 'node:assert/strict'
import { bands } from '../layout.ts'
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
