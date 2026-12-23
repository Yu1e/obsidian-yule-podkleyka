import test from 'node:test'
import assert from 'node:assert/strict'
import { Notebook } from '../store.ts'
import { titlePlace } from '../anchors.ts'
import { catalog, directory, ARCHIVE } from '../mirror.ts'
import { createHash } from 'node:crypto'

globalThis.window = globalThis
const root = 'Проекты/Черновики/Роман A', A = root + '/Текст.md', B = root + '/Часть 2/Глава.md'
const other = 'Проекты/Черновики/Роман B/Текст.md', dest = root + '/Подклейки'
const hash = (s) => createHash('sha256').update(s).digest('hex')
function fixture(sharedFiles = new Map(), initial = { rows: [], undo: [], locations: [], migration: undefined }) {
  const files = sharedFiles, errors = [], saved = structuredClone(initial), moves = []
  const io = {
    read: async (path) => { if (!files.has(path)) throw Error('missing'); return files.get(path) },
    create: async (path, text) => { assert.ok(!files.has(path)); files.set(path, text) },
    update: async (path, base, text) => { assert.equal(files.get(path), base); files.set(path, text) },
    trash: async (path, base) => { assert.equal(files.get(path), base); files.delete(path) },
    exists: (path) => files.has(path),
    move: async (from, to) => { await io.moveStrict(from, to, files.get(from)); return to },
    moveStrict: async (from, to, base) => {
      assert.equal(files.get(from), base); assert.ok(!files.has(to))
      files.set(to, base); files.delete(from); moves.push([from, to])
    },
    index: async (rows, undo, locations, migration) => Object.assign(saved, structuredClone({ rows, undo, locations, migration })),
  }
  const book = new Notebook(io, (error) => errors.push(error))
  return { book, files, saved, moves, io, errors }
}
async function add(book, path, text, kind) {
  const card = book.add(titlePlace(path), kind); book.edit(card, text); await book.save(card); return card
}
async function load(f) { await f.book.load(f.saved.rows, f.saved.undo, f.saved.locations, f.saved.migration) }

test('Настройка относительного пути сохраняет иерархию, архив и стандартный путь', () => {
  const locations = [{ source: root, target: dest }]
  assert.equal(directory(A, false, false, locations), dest + '/Текст')
  assert.equal(directory(B, false, false, locations), dest + '/Часть 2/Глава')
  assert.equal(directory(root, true, false, locations), dest)
  assert.equal(directory(B, false, true, locations), dest + '/' + ARCHIVE + '/Часть 2/Глава')
  assert.equal(directory(other, false, false, locations), directory(other))
  assert.equal(catalog('Проекты\\Роман\\Подклейки'), 'Проекты/Роман/Подклейки')
  for (const bad of ['../test', 'E:\\test', '/test', '.obsidian/plugins', 'test/../foo', 'test/CON.md', 'test/A.']) assert.throws(() => catalog(bad))
})

test('Переносит существующие, включая старые, архивные и общие подклейки; не трогает рукопись, соседние и запчасти', async () => {
  const f = fixture(); const { book, files, saved } = f
  files.set(A, 'Рукопись A'); files.set(B, 'Рукопись B'); files.set(other, 'Соседняя рукопись')
  files.set('Старое/Заметка.md', 'Старая')
  await book.load([{ path: 'Старое/Заметка.md', home: A, kind: 'Подклейки', created: 1, places: [titlePlace(A)] }])
  const main = await add(book, A, 'Одна подклейка'); main.places.push(titlePlace(other))
  const part = book.addFolder(root, 'Общее'); book.edit(part, 'Общая'); await book.save(part)
  const spare = await add(book, A, 'Запчасть', 'Запчасти')
  const unrelated = await add(book, other, 'Чужая')
  const archived = await add(book, B, 'Архив'); archived.archived = true; await book.sync()
  const old = [main.path, part.path, archived.path, 'Старое/Заметка.md']; const originalPlaces = structuredClone(main.places)
  const untouched = [spare.path, unrelated.path, A, B, other].map(p => [p, files.get(p)])
  await book.changeLocation(root, dest)
  assert.equal(saved.migration, undefined)
  assert.deepEqual(saved.locations, [{ source: root, target: dest }])
  assert.ok(book.cards.filter(c => c.kind === 'Подклейки' && c.home !== other).every(c => c.path.startsWith(dest + '/')))
  assert.ok(archived.path.includes('/' + ARCHIVE + '/'))
  assert.deepEqual(main.places, originalPlaces)
  for (const path of old) assert.equal(files.has(path), false)
  for (const [path, content] of untouched) assert.equal(files.get(path), content)
  await load(f); assert.deepEqual(book.locations, [{ source: root, target: dest }])
  assert.ok(book.here(other).some(c => c.id === main.id))
  const newCard = await add(book, A, 'Новая'); assert.ok(newCard.path.startsWith(dest + '/Текст/'))
  await book.changeLocation(root, null)
  assert.equal(book.locations.length, 0)
  assert.ok(book.cards.filter(c => c.kind === 'Подклейки' && c.home !== other).every(c => c.path.startsWith('Проекты. Подклейки/')))
  for (const [path, content] of untouched) assert.equal(files.get(path), content)
})

test('Проверяет все назначения перед началом и не трогает ни один файл при коллизии', async () => {
  const { book, files, saved, moves } = fixture()
  const x = await add(book, A, 'Одна'), y = await add(book, B, 'Другая')
  const conflict = directory(B, false, false, [{ source: root, target: dest }]) + '/' + y.path.split('/').at(-1)
  files.set(conflict, 'Не перезаписывать'); const before = [...files]
  await assert.rejects(book.changeLocation(root, dest), /занят/)
  assert.deepEqual([...files], before); assert.deepEqual(saved.locations, []); assert.equal(moves.length, 0)
  assert.equal(x.text, 'Одна'); assert.equal(saved.migration, undefined)
})

test('Отмена удаления после переноса возвращает файл в новый каталог', async () => {
  const { book, files } = fixture()
  const c = await add(book, A, 'Удалённая'); const oldPath = c.path; const places = structuredClone(c.places)
  await book.remove(c); await book.changeLocation(root, dest)
  const restored = await book.restore(); assert.ok(restored.card.path.startsWith(dest + '/Текст/'))
  assert.equal(files.get(restored.card.path), 'Удалённая'); assert.deepEqual(restored.card.places, places); assert.ok(!files.has(oldPath))
})

test('Более конкретная настройка не меняется вместе с родительской', async () => {
  const { book, files } = fixture(); const a = await add(book, A, 'A'), b = await add(book, B, 'B')
  const inner = root + '/Часть 2'; const innerDest = 'Отдельные/Часть 2'
  await book.changeLocation(inner, innerDest); const before = b.path
  await book.changeLocation(root, dest)
  assert.equal(b.path, before); assert.equal(files.get(before), 'B'); assert.ok(a.path.startsWith(dest + '/'))
})

test('После переименования произведения и главы новый путь и новые подклейки остаются рядом', async () => {
  const { book, files } = fixture(); const c = await add(book, A, 'Текст'); await book.changeLocation(root, dest)
  const nextRoot = 'Проекты/Черновики/Роман A новый', nextA = nextRoot + '/Текст.md'
  // The vault itself moves both the source and its nested catalog in one operation.
  const old = c.path; const moved = nextRoot + old.slice(root.length); files.set(moved, files.get(old)); files.delete(old)
  book.rename(root, nextRoot); await book.pending
  assert.equal(c.path, moved); assert.equal(c.home, nextA); assert.equal(book.locations[0].target, nextRoot + '/Подклейки')
  const nextChapter = nextRoot + '/Глава.md'; book.rename(nextA, nextChapter); await book.pending
  assert.ok(c.path.startsWith(nextRoot + '/Подклейки/Глава/')); assert.equal(files.get(c.path), 'Текст')
  const fresh = await add(book, nextChapter, 'Новая'); assert.ok(fresh.path.startsWith(nextRoot + '/Подклейки/Глава/'))
})

test('Запись намерения предшествует переносу; сбой диска оставляет журнал для безопасного продолжения', async () => {
  const f = fixture(); const { book, io, files, saved } = f
  const a = await add(book, A, 'Одна'), b = await add(book, B, 'Другая')
  const oldA = a.path, oldB = b.path, move = io.moveStrict; let count = 0
  io.moveStrict = async (...args) => { assert.ok(saved.migration); if (++count === 2) throw Error('disk error'); await move(...args) }
  await assert.rejects(book.changeLocation(root, dest), /disk error/)
  assert.equal(saved.migration.entries.length, 1); assert.ok(!files.has(oldA)); assert.equal(files.get(oldB), 'Другая')
  const fresh = fixture(files, saved); await load(fresh); await fresh.book.resumeLocationMove()
  assert.ok(fresh.book.cards.every(c => c.path.startsWith(dest + '/'))); assert.equal(fresh.saved.migration, undefined)
})

test('Восстанавливает прерванный перенос между переименованием файла и записью индекса', async () => {
  const f = fixture(); const c = await add(f.book, A, 'Не потерять'); const from = c.path, to = dest + '/Текст/' + from.split('/').at(-1)
  const interrupted = { ...f.saved, locations: [{ source: root, target: dest }], migration: { source: root, target: dest, entries: [{ from, to, hash: hash('Не потерять') }] } }
  f.files.set(to, 'Не потерять'); f.files.delete(from)
  const fresh = fixture(f.files, interrupted); await load(fresh); await fresh.book.resumeLocationMove()
  assert.equal(fresh.book.cards[0].path, to); assert.equal(fresh.book.cards[0].text, 'Не потерять'); assert.equal(fresh.saved.migration, undefined)
  assert.equal(f.files.size, 1)
})

test('Не начинает перенос при невозможности сохранить намерение', async () => {
  const { book, io, files, moves } = fixture(); const c = await add(book, A, 'Одна'); const original = c.path
  const index = io.index
  io.index = async (...args) => { if (args[3]) throw Error('write failure'); return index(...args) }
  await assert.rejects(book.changeLocation(root, dest), /write failure/)
  assert.deepEqual(book.locations, []); assert.equal(book.migration, undefined); assert.equal(moves.length, 0); assert.equal(files.get(original), 'Одна')
})

test('Не помещает каталог подклеек поверх другого произведения или каталога запчастей', async () => {
  const { book, files, moves } = fixture()
  await add(book, other, 'Чужие замечания'); await add(book, A, 'Своё'); await add(book, A, 'Запчасть', 'Запчасти')
  const before = [...files]
  await assert.rejects(book.changeLocation(root, 'Материалы/Запчасти'), /запчасти/)
  await assert.rejects(book.changeLocation(root, directory(other)), /другого произведения/)
  await assert.rejects(book.changeLocation(root, root), /пересекается/)
  assert.deepEqual([...files], before); assert.equal(moves.length, 0)
})

test('Новые правки в исходном файле сохраняются при продолжении прерванного переноса', async () => {
  const f = fixture(); const c = await add(f.book, A, 'До сбоя'); const from = c.path, to = dest + '/Текст/' + from.split('/').at(-1)
  const interrupted = {...f.saved, locations:[{source:root,target:dest}], migration:{source:root,target:dest,entries:[{from,to,hash:hash('До сбоя')}]}}
  f.files.set(from, 'После сбоя и новой правки')
  const fresh = fixture(f.files, interrupted); await load(fresh); await fresh.book.resumeLocationMove()
  assert.equal(fresh.files.get(to),'После сбоя и новой правки'); assert.ok(!fresh.files.has(from))
})
