import test from 'node:test'
import assert from 'node:assert/strict'
import { ChangeSet } from '@codemirror/state'
import { mkdtemp, readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { place, titlePlace } from '../anchors.ts'
import { Notebook } from '../store.ts'
import { Recovery } from '../recovery.ts'
import { Journal } from '../journal.ts'
globalThis.window = globalThis
const A = 'Книга/Глава A.md',
  B = 'Книга/Глава B.md'
const body = '☀️ С утра -- "синий кораблик" плыл...\nУ берега тихо.\nТам дремал маяк.'
const selection = (text, q, path = A, pos = text.indexOf(q)) => {
  assert.ok(pos >= 0)
  return place(path, text, pos, pos + q.length)
}
function run(doc, ps) {
  let r = new Recovery()
  r.observe(A, ps, doc)
  return {
    get r() {
      return r
    },
    get doc() {
      return doc
    },
    edit(from, to, insert = '') {
      const next = doc.slice(0, from) + insert + doc.slice(to)
      r.observe(A, ps, next, doc, ChangeSet.of({ from, to, insert }, doc.length))
      doc = next
    },
    external(next) {
      r.observe(A, ps, next)
      doc = next
    },
    restart() {
      r = new Recovery(structuredClone(r.memory))
      r.observe(A, ps, doc)
    },
  }
}
function check(p, doc, q, from = doc.indexOf(q)) {
  assert.equal(p.lost, false)
  assert.equal(p.from, from)
  assert.equal(doc.slice(p.from, p.to), q)
}
test('Длинная полная цитата, контекст, типограф, замена внутри и на краях, явная перепривязка', () => {
  const q = 'Слова на бумаге '.repeat(15) + 'конец'
  const text = body + '\n' + q + '\nСледующая строка.'
  const p = selection(text, q)
  const id = p.id
  const env = run(text, [p])
  const orig = structuredClone(env.r.memory.anchors[id].original)
  assert.equal(orig.quote, q)
  assert.ok(orig.left && orig.right)
  env.external(text.replace('--', '—').replace('"', '«').replace('"', '»').replace('...', '…'))
  check(p, env.doc, q)
  env.edit(p.from, p.from + 5, 'Буквы')
  env.edit(p.to - 5, p.to, 'финал')
  env.edit(p.from + 9, p.from + 15, 'листе')
  check(p, env.doc, q.replace('Слова на бумаге', 'Буквы на листе').replace('конец', 'финал'))
  const replacement = selection(env.doc, 'дремал')
  env.r.manual(p, replacement, env.doc)
  assert.equal(id, replacement.id)
  assert.deepEqual(env.r.memory.anchors[id].original, orig)
  assert.equal(env.r.memory.anchors[id].last.quote, 'дремал')
  assert.ok(env.r.memory.anchors[id].history.length)
})
test('Глобальная замена с разной длиной, две карточки в предложении и точка', () => {
  const d = 'В комнате старый стол и старый стул.'
  const ps = [
    selection(d, 'старый'),
    selection(d, 'старый стол'),
    selection(d, 'стул'),
    place(A, d, d.lastIndexOf('старый') + 2),
  ]
  const env = run(d, ps)
  env.external(d.replaceAll('старый', 'новый'))
  check(ps[0], env.doc, 'новый')
  check(ps[1], env.doc, 'новый стол')
  check(ps[2], env.doc, 'стул')
  check(ps[3], env.doc, '', env.doc.lastIndexOf('новый') + 2)
})
test('Сходные слова и неоднозначное сокращение двух одинаковых мест', () => {
  for (const [doc, q, next] of [
    ['В комнате старый стол и старый стул.', 'старый стол', 'В комнате старый стул.'],
    [
      'Арка. Тут новый мост. Тут новый мост. Конец.',
      'Тут новый мост.',
      'Арка. Тут новый мост. Конец.',
    ],
    [body, 'кораблик', body + '\n' + body],
    ['Дом у окна.', 'окна', 'Совсем иначе'],
  ]) {
    const p = selection(doc, q),
      env = run(doc, [p])
    env.external(next)
    assert.ok(p.lost, q)
    assert.equal(p.quote, q)
  }
})
test('Граница полного удаления, перезапуск, вставка, отмена и повтор удаления', () => {
  const q = 'синий кораблик',
    p = selection(body, q),
    env = run(body, [p]),
    at = p.from
  env.edit(p.from, p.to)
  const deleted = env.doc
  assert.equal(p.boundary, at)
  assert.ok(p.lost && p.removed)
  env.restart()
  assert.equal(p.boundary, at)
  env.edit(0, 0, 'Заголовок. ')
  assert.equal(p.boundary, at + 11)
  env.edit(env.doc.length, env.doc.length, ' ' + q)
  check(p, env.doc, q)
  env.external(deleted)
  assert.ok(p.lost)
  env.external(body)
  check(p, env.doc, q)
  env.external(deleted)
  assert.ok(p.lost)
  env.external(body)
  check(p, env.doc, q)
})
test('Одно совпадение уже было в главе до удаления второй цитаты', () => {
  const doc = 'Утро и облака, потом дождь и облака.'
  const p = selection(doc, 'облака', A, doc.lastIndexOf('облака')),
    env = run(doc, [p])
  env.edit(p.from, p.to)
  assert.ok(p.lost)
  env.restart()
  assert.ok(p.lost)
  env.edit(0, 0, 'Ветер. ')
  assert.ok(p.lost)
})
test('Перенос абзаца с точкой, перемещение фразы, частичное удаление', () => {
  const q = 'У берега тихо.',
    p = selection(body, q),
    point = place(A, body, p.from + 4)
  const env = run(body, [p, point])
  env.external(q + '\n' + body.replace(q + '\n', ''))
  check(p, env.doc, q)
  check(point, env.doc, '', 4)
  env.edit(2, 9)
  check(p, env.doc, 'У тихо.')
  const t = 'Свет мерцал. Стояла белая башня. И было тихо.',
    s = selection(t, 'белая башня')
  const second = run(t, [s])
  second.external('белая башня. ' + t.replace('белая башня', ''))
  check(s, second.doc, 'белая башня')
})
test('Межглавный перенос только при исчезновении, появлении и единственности, включая точку', () => {
  const q = 'Серебряная лодка на рассвете.',
    text = body + '\n' + q
  const ps = [selection(text, q), place(A, text, text.indexOf(q) + 3)]
  const env = run(text, ps),
    changed = 'Новое место.\n' + q
  const docs = new Map([
    [A, body],
    [B, changed],
  ])
  for (const p of ps) assert.equal(env.r.transfer(p, docs, new Set([B])), false)
  env.edit(body.length, text.length)
  env.restart()
  for (const p of ps) {
    assert.ok(p.lost && p.removed)
    assert.equal(env.r.transfer(p, docs, new Set()), false)
    assert.equal(env.r.transfer(p, new Map([...docs, ['Книга/C.md', q]]), new Set([B])), false)
    assert.equal(env.r.transfer(p, docs, new Set([B])), true)
    assert.equal(p.path, B)
    assert.equal(env.r.memory.anchors[p.id].original.path, A)
  }
  check(ps[0], changed, q)
  check(ps[1], changed, '', changed.indexOf(q) + 3)
})
test('Переименование, внешняя правка закрытой главы и перезапуск', () => {
  const q = 'дремал маяк',
    p = selection(body, q),
    r = new Recovery()
  r.observe(A, [p], body)
  r.rename(A, B)
  p.path = B
  const next = 'Новый абзац.\n' + body.replace('дремал', 'светился')
  const r2 = new Recovery(structuredClone(r.memory))
  r2.observe(B, [p], next)
  check(p, next, 'светился маяк')
  assert.equal(r2.memory.anchors[p.id].original.quote, q)
  assert.equal(r2.memory.anchors[p.id].last.path, B)
})
test('Глава удалена и возвращена, вторая привязка всё время доступна', async () => {
  const book = new Notebook({ index: async () => {} }, assert.fail)
  const c = book.add(selection(body, 'маяк'))
  c.places.push(titlePlace(B))
  const ids = c.places.map((p) => p.id)
  book.deleted(A)
  await book.pending
  assert.ok(c.places[0].missing)
  assert.equal(book.here(B)[0], c)
  book.reappeared(A)
  new Recovery().observe(A, c.places, body)
  check(c.places[0], body, 'маяк')
  assert.deepEqual(
    c.places.map((p) => p.id),
    ids,
  )
})
test('Журнал на диске, отмена по очереди после запуска, занятый путь, резервный индекс', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'pod-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = 'test-plugin'
  await mkdir(join(root, dir))
  const files = new Map(),
    errors = []
  const boot = async () => {
    const disk = new Journal(root, dir, root)
    const { index, undo, memory } = await disk.load()
    const book = new Notebook(
      {
        read: async (p) => files.get(p),
        exists: (p) => files.has(p),
        create: async (p, s) => {
          assert.ok(!files.has(p))
          files.set(p, s)
        },
        trash: async (p) => files.delete(p),
        index: async (rows, undo) =>
          disk.save({ index: { ...index, rows, custom: 42 }, undo, memory }),
      },
      (m) => errors.push(m),
    )
    await book.load(index.rows, undo)
    return { book, disk, memory }
  }
  const first = await boot()
  const a = first.book.add(selection(body, 'плыл'), 'Подклейки', '**А**  \r\n\r\nТекст')
  a.places.push(place(B, 'Снег', 2))
  const b = first.book.add(titlePlace(A), 'Подклейки', 'Б')
  const r = new Recovery(first.memory)
  r.observe(A, a.places, body)
  await first.book.flush()
  const original = new Map(files)
  await first.book.remove(a, { selected: true })
  await first.book.remove(b)
  assert.equal(files.size, 0)
  const second = await boot()
  assert.equal(second.memory.docs[A], body)
  assert.equal(second.book.undo.length, 2)
  files.set(b.path, 'чужая запись')
  await assert.rejects(second.book.restore(), /Путь занят/)
  assert.equal(files.get(b.path), 'чужая запись')
  files.delete(b.path)
  await second.book.restore()
  const third = await boot()
  const restored = await third.book.restore()
  assert.equal(restored.state.selected, true)
  assert.deepEqual(restored.card.places, a.places)
  assert.deepEqual(
    third.book.cards.map((c) => c.id),
    [a.id, b.id],
  )
  assert.deepEqual(files, original)
  assert.equal(await third.book.restore(), undefined)
  const raw = await readFile(third.disk.file, 'utf8')
  assert.equal(JSON.parse(raw).custom, 42)
  assert.equal(JSON.parse(raw).rows.length, 2)
  assert.ok(!(await readdir(third.disk.root)).some((n) => n.endsWith('.tmp')))
  await writeFile(third.disk.file, '{')
  const fourth = await boot()
  assert.equal(fourth.book.cards.length, 2)
  assert.deepEqual(files, original)
  assert.equal(errors.length, 1)
})
test('Временный отказ при запуске и недоступная карточка без записи пустоты', async () => {
  let count = 0,
    writes = 0
  const book = new Notebook(
    {
      read: async () => {
        if (++count < 3) throw Error('loading')
        return 'Целая заметка'
      },
      update: async () => {
        writes++
      },
      index: async () => {},
    },
    assert.fail,
  )
  const rows = [
    { path: 'note.md', home: A, kind: 'Подклейки', created: 1, places: [titlePlace(A)] },
  ]
  await book.load(rows)
  assert.equal(count, 3)
  assert.equal(book.cards[0].text, 'Целая заметка')
  book.io.read = async () => {
    throw Error('offline')
  }
  await book.load(rows)
  assert.ok(book.cards[0].problem)
  await book.flush()
  assert.equal(writes, 0)
  book.io.read = async () => 'Снова доступна'
  await book.refresh(book.cards[0])
  assert.equal(book.cards[0].text, 'Снова доступна')
})
test('Индексы 0.2.0 и 0.3.0, по 33 карточки, два запуска без записи в Markdown и настройки', async (t) => {
  for (const version of ['0.2.0', '0.3.0']) {
    const root = await mkdtemp(join(tmpdir(), 'pod-compat-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const dir = 'plugin'
    await mkdir(join(root, dir))
    const files = new Map()
    const records = Array.from({ length: 33 }, (_, i) => {
      const path = 'Пример. Подклейки/' + i + '.md'
      files.set(path, '**Тест** ' + i + '\n\n')
      return {
        kind: 'Подклейки',
        path,
        created: i,
        places: i === 32 ? [] : [selection(body, 'кораблик'), place(B, 'Дождь', 3)],
        home: i === 32 ? 'Книга' : A,
        ...(i === 32 ? { folder: true } : {}),
        mirrored: true,
      }
    })
    const raw = JSON.stringify({ rows: records, width: 285, managed: [], custom: version })
    await writeFile(join(root, dir, 'data.json'), raw)
    for (let i = 0; i < 2; i++) {
      const disk = new Journal(root, dir, root)
      const { index, undo, memory } = await disk.load()
      const r = new Recovery(memory)
      const book = new Notebook(
        {
          read: async (p) => files.get(p),
          create: assert.fail,
          update: assert.fail,
          trash: assert.fail,
          index: (rows, undo) => disk.save({ index: { ...index, rows }, undo, memory }),
        },
        assert.fail,
      )
      await book.load(index.rows, undo)
      const places = book.cards.flatMap((c) => c.places)
      r.observe(A, places, body)
      r.observe(B, places, 'Дождь')
      await book.flush()
      assert.equal(book.cards.length, 33)
      assert.equal(book.here(A).length, 32)
      assert.equal(book.here(B).length, 32)
      assert.equal(await readFile(disk.file, 'utf8'), raw)
      assert.ok(places.every((p) => !p.lost))
      assert.deepEqual(
        book.cards.map((c) => c.text),
        [...files.values()],
      )
    }
  }
})
test('Перезапуск после прерывания удаления до и после перемещения файла в корзину', async () => {
  const p = selection(body, 'берега'),
    row = { path: 'карточка.md', created: 10, kind: 'Подклейки', home: A, places: [p] }
  for (const exists of [true, false]) {
    const stored = new Map(exists ? [[row.path, 'Текст']] : [])
    const book = new Notebook(
      {
        exists: (path) => stored.has(path),
        read: async (path) => stored.get(path),
        index: async () => {},
        create: async (path, text) => {
          assert.ok(!stored.has(path))
          stored.set(path, text)
        },
      },
      assert.fail,
    )
    await book.load([row], [{ row, at: 0, text: 'Текст' }])
    assert.equal(book.undo.length, exists ? 0 : 1)
    await book.restore()
    assert.equal(stored.size, 1)
    assert.equal(book.cards.length, 1)
    assert.deepEqual(book.cards[0].places, [p])
  }
})

test('Точный снимок важнее пустого журнала, неверная цитата не чинится по одному stamp', () => {
  const doc = 'Утром ' + 'в поле летели искры. '.repeat(9)
  const long = place(A, doc, 6, doc.length)
  const bad = { ...place(A, doc, 0, 5), quote: 'Вечер', lost: true, boundary: 0 }
  const out = { ...place(A, doc, 0), from: doc.length + 1, to: doc.length + 1, lost: true }
  const r = new Recovery()
  r.observe(A, [long], doc)
  const old = structuredClone(long)
  const trace = r.memory.anchors[long.id]
  trace.history.push(structuredClone(trace.last))
  const history = structuredClone(trace.history)
  r.docs[A] = ''
  Object.assign(long, { lost: true, boundary: 0 })
  r.observe(A, [long, bad, out], doc)
  assert.deepEqual(long, old)
  assert.deepEqual(trace.history, history)
  assert.ok(bad.lost && out.lost)
  trace.last.quote = trace.last.quote.slice(0, -1) + '!'
  Object.assign(long, { lost: true, boundary: 0 })
  r.observe(A, [long], doc)
  assert.equal(long.lost, true)
})

test('Очистка поля во время создания файла не оставляет его без строки индекса', async () => {
  let finish, rows, file
  const book = new Notebook(
    {
      create: async (_, text) => {
        await new Promise((r) => {
          finish = r
        })
        file = text
      },
      update: async (_, base, text) => {
        assert.equal(base, file)
        file = text
      },
      index: async (data) => {
        rows = data
      },
    },
    assert.fail,
  )
  const c = book.add(place(A, body, 3), 'Подклейки', 'Первая запись')
  const first = book.save(c)
  await Promise.resolve()
  book.edit(c, '')
  const flush = book.flush()
  finish()
  await Promise.all([first, flush])
  assert.equal(file, '')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, c.id)
  assert.equal(book.cards[0], c)
})

test('Изменение во время записи журнала останавливает отправку в корзину', async () => {
  let trashed = false
  const book = new Notebook(
    {
      create: async () => {},
      index: async (_, undo) => {
        if (undo.length) book.edit(c, 'Последний вариант')
      },
      update: async () => {},
      trash: async () => {
        trashed = true
      },
    },
    () => {},
  )
  const c = book.add(place(A, body, 3), 'Подклейки', 'Первая запись')
  await book.save(c)
  await assert.rejects(book.remove(c), /изменилась/)
  await book.flush()
  assert.equal(trashed, false)
  assert.equal(book.undo.length, 0)
  assert.equal(book.cards[0].base, 'Последний вариант')
})
