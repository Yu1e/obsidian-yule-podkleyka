// Run "create" and "restore" on separate machines with only the test vault in common.
import { promises as fs } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import assert from 'node:assert/strict'
import { Journal } from '../journal.ts'
import { Notebook } from '../store.ts'

globalThis.window = globalThis
const [, , mode, location] = process.argv
assert.ok(location && ['create', 'restore'].includes(mode))
const vault = resolve(location)
const dir = '.obsidian/plugins/yule-podkleyka'
const chapter = 'Book/01 Sample.md'
const body = 'A small blue balloon.'
const note = '**Blue** balloon\r\n\r\nTest note'
const marker = 'synthetic-attachment-id'
if (mode === 'create') {
  await fs.mkdir(vault)
  await fs.mkdir(join(vault, dir), { recursive: true })
  await fs.mkdir(join(vault, 'Book'))
  await fs.writeFile(join(vault, chapter), body, { flag: 'wx' })
}
async function boot() {
  const disk = new Journal(vault, dir)
  const { index, undo, memory } = await disk.load()
  assert.equal(disk.root, join(vault, dir, 'recovery'))
  const book = new Notebook({
    read: (path) => fs.readFile(join(vault, path), 'utf8'),
    create: async (path, text) => {
      await fs.mkdir(dirname(join(vault, path)), { recursive: true })
      await fs.writeFile(join(vault, path), text, { flag: 'wx' })
    },
    trash: async (path) => {
      assert.equal(mode, 'create')
      assert.equal(await fs.readFile(join(vault, path), 'utf8'), note)
      await fs.unlink(join(vault, path))
    },
    index: (rows, undo) => disk.save({ index: { rows }, undo, memory }),
  }, assert.fail)
  await book.load(index.rows, undo)
  return { book, memory }
}
const { book, memory } = await boot()
if (mode === 'create') {
  memory.docs[chapter] = body
  const card = book.add({
    id: marker, path: chapter, from: 8, to: 12, quote: 'blue',
    left: 'A small ', right: ' balloon.', stamp: 'synthetic', lost: false,
  }, 'Подклейки', note)
  await book.flush()
  await book.remove(card)
  assert.equal(book.cards.length, 0)
  assert.equal(book.undo.length, 1)
} else {
  assert.equal(memory.docs[chapter], body)
  assert.equal(book.undo.length, 1)
  const saved = structuredClone(book.undo[0].row)
  const { card } = await book.restore()
  assert.equal(card.id, saved.id)
  assert.deepEqual(card.places, saved.places)
  assert.equal(card.places[0].id, marker)
  assert.equal(await fs.readFile(join(vault, chapter), 'utf8'), body)
  assert.equal(await fs.readFile(join(vault, card.path), 'utf8'), note)
  const fresh = await boot()
  assert.equal(fresh.book.undo.length, 0)
  assert.equal(fresh.book.cards.length, 1)
  assert.equal(fresh.book.cards[0].id, saved.id)
  assert.equal(fresh.book.cards[0].text, note)
}
console.log(mode, process.platform, 'OK')
