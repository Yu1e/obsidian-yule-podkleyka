import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { Journal } from '../journal.ts'
import { Notebook } from '../store.ts'
import { Recovery } from '../recovery.ts'
import { place } from '../anchors.ts'
globalThis.window = globalThis
const plugin = '.obsidian/plugins/yule-podkleyka'
const A = 'Book/A.md',
  B = 'Book/B.md'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const old = (profile, root) => join(profile, '.yule-podkleyka', hash(resolve(root)))
async function setup(t) {
  const base = await fs.mkdtemp(join(tmpdir(), 'pod-move-'))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const root = join(base, 'old', 'vault'),
    profile = join(base, 'user-One')
  await fs.mkdir(join(root, plugin), { recursive: true })
  return { base, root, profile }
}
async function put(file, text) {
  await fs.mkdir(dirname(file), { recursive: true })
  await fs.writeFile(file, text, { flag: 'wx' })
}
async function boot(root, profile) {
  const journal = new Journal(root, plugin, profile)
  const snapshot = await journal.load()
  const r = new Recovery(snapshot.memory)
  const io = {
    create: (p, s) => put(join(root, p), s),
    read: (p) => fs.readFile(join(root, p), 'utf8'),
    trash: (p) => fs.rename(join(root, p), join(root, 'trash-file.md')),
    index: (rows, undo) =>
      journal.save({ index: { ...snapshot.index, rows }, undo, memory: r.memory }),
  }
  const book = new Notebook(io, assert.fail)
  await book.load(snapshot.index.rows, snapshot.undo)
  return { journal, r, book, io }
}
test('Другое имя хранилища и другой профиль без доступа к старому диску, восстановление всей карточки и фрагмента', async (t) => {
  const { base, root, profile } = await setup(t)
  const { book, r, journal } = await boot(root, profile)
  assert.equal(journal.root, join(root, plugin, 'recovery'))
  const doc = 'За окном показался большой зелёный трамвай.',
    other = 'Звонок на остановке.'
  await put(join(root, A), doc)
  await put(join(root, B), other)
  const a = place(A, doc, doc.indexOf('большой'), doc.length - 1)
  const b = place(B, other, 3)
  const text = '**Трамвай**  \r\n\r\n[ссылка](A.md)'
  const c = book.add(a, 'Подклейки', text)
  c.places.push(b)
  const still = book.add(place(A, doc, a.from, a.to), 'Подклейки', 'Осталась')
  r.observe(A, [a, still.places[0]], doc)
  r.observe(B, [b], other)
  await book.flush()
  await book.remove(c, { selected: true, origin: b.id })
  const short = doc.slice(0, a.from) + '.'
  r.observe(A, [still.places[0]], short)
  assert.ok(still.places[0].lost)
  await fs.writeFile(join(root, A), short)
  await book.flush()
  await assert.rejects(fs.stat(profile), { code: 'ENOENT' })
  const copy = join(base, 'second-drive', 'my copied vault')
  const newProfile = join(base, 'user-Two')
  await fs.cp(root, copy, { recursive: true })
  await fs.rm(root, { recursive: true })
  await fs.rm(join(copy, 'trash-file.md'))
  const dest = await boot(copy, newProfile)
  assert.equal(dest.journal.root, join(copy, plugin, 'recovery'))
  assert.equal(dest.book.undo.length, 1)
  assert.equal(dest.r.docs[A], short)
  const p = dest.book.cards[0].places[0]
  assert.ok(p.lost && p.removed)
  await fs.writeFile(join(copy, A), doc)
  dest.r.observe(A, [p], doc)
  assert.equal(p.lost, false)
  assert.equal(p.quote, 'большой зелёный трамвай')
  const result = await dest.book.restore()
  assert.equal(result.card.id, c.id)
  assert.equal(result.state.origin, b.id)
  assert.deepEqual(result.card.places, c.places)
  assert.equal(await dest.io.read(c.path), text)
  const next = await boot(copy, newProfile)
  assert.equal(next.book.cards.length, 2)
  assert.equal(next.book.undo.length, 0)
  assert.equal(next.r.docs[A], doc)
  await assert.rejects(fs.stat(newProfile), { code: 'ENOENT' })
})
test('Два одноимённых хранилища, одинаковые пути глав, разные журналы и запрет подмены', async (t) => {
  const { base, root, profile } = await setup(t)
  const sibling = join(base, 'other', 'vault')
  await fs.mkdir(join(sibling, plugin), { recursive: true })
  for (const [vault, value] of [
    [root, 'Первый'],
    [sibling, 'Второй'],
  ]) {
    const { book, r } = await boot(vault, profile)
    const p = place(A, value, 1)
    const c = book.add(p, 'Подклейки', value)
    r.observe(A, [p], value)
    await book.flush()
    await book.remove(c)
  }
  for (const [vault, value] of [
    [root, 'Первый'],
    [sibling, 'Второй'],
  ]) {
    const { book, r } = await boot(vault, profile)
    assert.equal(book.undo[0].text, value)
    assert.equal(r.docs[A], value)
  }
  const prev = await fs.readFile(join(sibling, plugin, 'data.json'))
  await fs.cp(join(root, plugin, 'recovery'), join(sibling, plugin, 'recovery'), {
    recursive: true,
    force: true,
  })
  await assert.rejects(boot(sibling, profile), /разным копиям/)
  assert.deepEqual(await fs.readFile(join(sibling, plugin, 'data.json')), prev)
})
test('Однократный импорт 0.4.0 по точному пути и индексу, резервные версии и внешняя копия', async (t) => {
  const { root, profile } = await setup(t)
  const doc = 'Стеклянный шар',
    key = hash(doc)
  const anchor = place(A, doc, 0, 10)
  const row = { path: 'notes/one.md', kind: 'Подклейки', created: 1, places: [anchor], home: A }
  const index = { rows: [row], width: 306 }
  const undo = [
    {
      row: { ...row, path: 'notes/gone.md', places: [place(A, doc, 2)] },
      at: 0,
      text: 'Возвращаюсь',
    },
  ]
  const state = { index, undo, memory: { docs: { [A]: key }, anchors: {} } }
  const src = old(profile, root)
  await put(join(root, plugin, 'data.json'), JSON.stringify(index))
  await put(join(src, key + '.txt'), doc)
  for (const name of ['state', 'previous', 'older'])
    await put(join(src, name + '.json'), JSON.stringify(state))
  await put(join(src, 'other.txt'), 'Сторонний файл')
  const j = new Journal(root, plugin, profile)
  const data = await j.load()
  assert.equal(data.memory.docs[A], doc)
  assert.deepEqual(data.undo, undo)
  assert.deepEqual(
    (await fs.readdir(j.root)).sort(),
    [key + '.txt', 'state.json', 'previous.json', 'older.json'].sort(),
  )
  assert.equal(await fs.readFile(join(src, key + '.txt'), 'utf8'), doc)
  assert.equal(await fs.readFile(join(src, 'state.json'), 'utf8'), JSON.stringify(state))
  await fs.writeFile(join(src, 'state.json'), '{}')
  const again = await new Journal(root, plugin, profile).load()
  assert.deepEqual(again.undo, undo)
})
test('Повторное использование пути со старым чужим журналом не импортирует его', async (t) => {
  const { root, profile } = await setup(t)
  const current = { rows: [] }
  await put(join(root, plugin, 'data.json'), JSON.stringify(current))
  await put(
    join(old(profile, root), 'state.json'),
    JSON.stringify({
      index: { rows: [] },
      undo: [{ row: { places: [] }, text: 'Чужая карточка' }],
      memory: { docs: {}, anchors: {} },
    }),
  )
  const j = new Journal(root, plugin, profile)
  assert.deepEqual((await j.load()).undo, [])
  assert.deepEqual(await fs.readdir(j.root), [])
})
test('Повреждённый старый снимок не приводит к частичному импорту', async (t) => {
  const { root, profile } = await setup(t)
  const index = { rows: [{ path: 'note.md', places: [place(A, 'слово', 1)] }] }
  await put(join(root, plugin, 'data.json'), JSON.stringify(index))
  const src = old(profile, root),
    key = hash('текст')
  await put(
    join(src, 'state.json'),
    JSON.stringify({ index, undo: [], memory: { docs: { [A]: key }, anchors: {} } }),
  )
  await put(join(src, key + '.txt'), 'битая копия')
  const j = new Journal(root, plugin, profile)
  await assert.rejects(j.load(), /Повреждён снимок/)
  assert.deepEqual(await fs.readdir(join(root, plugin)), ['data.json'])
  await fs.writeFile(join(src, key + '.txt'), 'текст')
  assert.equal((await j.load()).memory.docs[A], 'текст')
})
test('Ссылка на каталог другого хранилища блокируется', async (t) => {
  const { root, profile, base } = await setup(t)
  const other = join(base, 'another')
  await fs.mkdir(other)
  await fs.symlink(other, join(root, plugin, 'recovery'), 'junction')
  await assert.rejects(new Journal(root, plugin, profile).load(), /ссылок/)
  assert.deepEqual(await fs.readdir(other), [])
})

test('Возврат главы на прежний путь после ротации снимков сохраняет её текст в журнале', async (t) => {
  const { root, profile } = await setup(t)
  const j = new Journal(root, plugin, profile)
  const state = await j.load()
  const doc = 'Там, где растут ледяные цветы.'
  state.memory.docs[A] = doc
  await j.save(state)
  delete state.memory.docs[A]
  for (let i = 0; i < 4; i++) {
    state.memory.docs[B] = 'Глава с часами ' + i
    await j.save(state)
  }
  state.memory.docs[A] = doc
  await j.save(state)
  const fresh = await new Journal(root, plugin, profile).load()
  assert.equal(fresh.memory.docs[A], doc)
})

test('Настройка каталога и прерванный перенос живут в журнальных данных конкретного хранилища', async (t) => {
  const { base, root, profile } = await setup(t)
  const sibling = join(base, 'second-vault')
  await fs.mkdir(join(sibling, plugin), { recursive: true })
  async function start(vault, crash = false) {
    const journal = new Journal(vault, plugin, profile), snap = await journal.load()
    const { existsSync } = await import('node:fs')
    const io = {
      exists: p => existsSync(join(vault,p)),
      read: p => fs.readFile(join(vault,p),'utf8'),
      create: (p,s) => put(join(vault,p),s),
      moveStrict: async (from,to,text) => {
        assert.equal(await io.read(from), text); assert.ok(!io.exists(to))
        await fs.mkdir(dirname(join(vault,to)),{recursive:true}); await fs.rename(join(vault,from),join(vault,to))
        if (crash) throw Error('interrupted after disk rename')
      },
      index: async (rows,undo,locations,locationMove) => {
        const index={...snap.index,rows,locations}; if(locationMove) index.locationMove=locationMove; else delete index.locationMove
        await journal.save({index,undo,memory:snap.memory})
      },
    }
    const book = new Notebook(io, () => {})
    await book.load(snap.index.rows,snap.undo,snap.index.locations,snap.index.locationMove)
    return {book,io}
  }
  const a=await start(root,true), b=await start(sibling)
  await put(join(root,A),'Рукопись A'); await put(join(sibling,A),'Рукопись B')
  const ca=a.book.add(place(A,'Рукопись A',0,8),'Подклейки','Свой текст')
  const cb=b.book.add(place(A,'Рукопись B',0,8),'Подклейки','Чужой текст')
  await a.book.save(ca); await b.book.save(cb)
  await assert.rejects(a.book.changeLocation('Book','Book/Подклейки'),/interrupted/)
  // Copy the entire vault with its interrupted migration to another path.
  const copy=join(base,'copy'); await fs.cp(root,copy,{recursive:true})
  const reboot=await start(copy); await reboot.book.resumeLocationMove()
  assert.ok(reboot.book.cards[0].path.startsWith('Book/Подклейки/A/'))
  assert.equal(await reboot.io.read(reboot.book.cards[0].path),'Свой текст')
  assert.deepEqual(reboot.book.cards[0].places,ca.places)
  assert.equal(await reboot.io.read(A),'Рукопись A')
  const unchanged=await start(sibling); assert.equal(unchanged.book.locations.length,0)
  assert.equal(unchanged.book.cards[0].path,cb.path); assert.equal(await unchanged.io.read(cb.path),'Чужой текст')
  const again=await start(copy); assert.equal(again.book.migration,undefined)
  assert.deepEqual(again.book.locations,[{source:'Book',target:'Book/Подклейки'}])
})
