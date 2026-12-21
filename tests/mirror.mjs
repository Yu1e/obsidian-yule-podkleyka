import test from 'node:test'
import assert from 'node:assert/strict'
import { Notebook } from '../store.ts'
import { titlePlace } from '../anchors.ts'
import { directory, safeName, folders, ARCHIVE } from '../mirror.ts'

globalThis.window = globalThis
const a = 'Почта/Часть 1/01 Марка.md'
const b = 'Почта/Часть 2/02 Конверт.md'
const mirror = 'Почта. Подклейки'
function fixture() {
  const files = new Map()
  const rows = []
  const book = new Notebook(
    {
      read: (path) => files.get(path),
      create: (path, text) => {
        assert.ok(!files.has(path))
        files.set(path, text)
      },
      update: (path, base, text) => {
        assert.equal(files.get(path), base)
        files.set(path, text)
      },
      exists: (path) => files.has(path),
      move: (from, to) => {
        assert.ok(files.has(from))
        assert.ok(!files.has(to))
        files.set(to, files.get(from))
        files.delete(from)
        return to
      },
      index: (values) => rows.splice(0, rows.length, ...values),
    },
    assert.fail,
  )
  return { book, files, rows }
}

test('Вложенные папки, глава без части и корень хранилища', () => {
  assert.deepEqual(folders(a), ['Почта', 'Почта/Часть 1'])
  assert.equal(directory(a), mirror + '/Часть 1/01 Марка')
  assert.equal(directory('Почта/01.md'), mirror + '/01')
  assert.equal(directory('Почта', true), mirror)
  assert.equal(directory('01.md'), 'Поля рукописи/Подклейки/01')
  assert.equal(safeName(' ../A:*? /B. '), 'A B')
  assert.equal(safeName('CON.md'), '_CON')
})

test('Уровни считаются отдельно, черновик не создаёт файла, совпадение имён безопасно', async () => {
  const { book, files, rows } = fixture()
  book.addFolder('Почта', '')
  await book.flush()
  assert.equal(files.size, 0)
  for (const name of ['Сроки', 'Сроки', '']) {
    const card = book.addFolder('Почта/Часть 1', name)
    book.edit(card, 'А'.repeat(25000))
    await book.save(card)
  }
  assert.ok(files.has(mirror + '/Часть 1/Сроки (2).md'))
  await book.load(rows)
  assert.equal(book.inFolder('Почта').length, 0)
  assert.equal(book.inFolder('Почта/Часть 1').length, 3)
  assert.deepEqual(book.here(a), [])
})

test('Переименование и перенос во время правки сохраняют один файл и связи', async () => {
  const { book, files, rows } = fixture()
  const c = book.add(titlePlace(a))
  c.places.push(titlePlace(b), titlePlace(b))
  book.edit(c, 'Один')
  await book.save(c)
  book.edit(c, 'Два')
  book.rename('Почта/Часть 1', 'Почта/Введение')
  book.rename('Почта/Введение/01 Марка.md', 'Почта/Часть 2/03 Марка.md')
  await book.flush()
  assert.equal(files.size, 1)
  assert.ok(c.path.startsWith(mirror + '/Часть 2/03 Марка/'))
  assert.equal(files.get(c.path), 'Два')
  assert.deepEqual(book.here(b), [c])
  book.deleted(c.home)
  await book.pending
  assert.ok(c.path.startsWith(mirror + '/Часть 2/02 Конверт/'))
  assert.equal(c.home, b)
  book.deleted('Почта/Часть 2')
  await book.pending
  await book.load(rows)
  assert.ok(book.cards[0].path.startsWith(mirror + '/' + ARCHIVE + '/'))
  assert.deepEqual(book.here(b), [])
  assert.equal(book.cards[0].text, 'Два')
})

test('Переименование романа не затрагивает соседний и старые файлы', async () => {
  const { book, files } = fixture()
  const path = 'Поля рукописи/Подклейки/001.md'
  files.set(path, 'Прежняя')
  await book.load([{ home: a, path, kind: 'Подклейки', created: 1, places: [titlePlace(a)] }])
  for (const dir of ['Почта', 'Почта 2']) {
    const c = book.addFolder(dir, 'План')
    book.edit(c, dir)
    await book.save(c)
  }
  book.rename('Почта', 'Письма')
  await book.pending
  assert.equal(files.get(path), 'Прежняя')
  assert.equal(files.get('Письма. Подклейки/План.md'), 'Почта')
  assert.equal(files.get('Почта 2. Подклейки/План.md'), 'Почта 2')
})

test('Новые запчасти попадают в Материалы, старые открываются по прежнему пути', async () => {
  const { book, files, rows } = fixture()
  const path = 'Поля рукописи/Запчасти/001.md'
  files.set(path, 'До обновления')
  await book.load([{ kind: 'Запчасти', home: a, path, created: 1, places: [titlePlace(a)] }])
  const card = book.add(titlePlace(a), 'Запчасти', 'После обновления')
  await book.save(card)
  assert.match(card.path, /^Материалы\/Запчасти\/[^/]+\.md$/)
  assert.equal(files.get(card.path), 'После обновления')
  assert.equal(files.get(path), 'До обновления')
  await book.load(rows)
  assert.deepEqual(book.here(a).map(c => [c.path, c.text]), [
    [path, 'До обновления'],
    [card.path, 'После обновления'],
  ])
})
