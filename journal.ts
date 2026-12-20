import { promises as fs } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { RecordData, Removed } from './store.ts'
import type { Memory } from './recovery.ts'

export interface Index {
  rows: RecordData[]
  width?: number
  managed?: string[]
  [key: string]: unknown
}
export type Snapshot = { index: Index; undo: Removed[]; memory: Memory; previous?: string }
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
async function read(path: string) {
  try {
    return await fs.readFile(path, 'utf8')
  } catch (e: any) {
    if (e.code === 'ENOENT') return ''
    throw e
  }
}
async function atomic(path: string, text: string) {
  const temp = path + '.' + randomUUID() + '.tmp'
  const handle = await fs.open(temp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(text)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.rename(temp, path)
  } catch (e) {
    await fs.unlink(temp).catch(() => {})
    throw e
  }
}
function valid(value: any): value is Index {
  return (
    Array.isArray(value?.rows) &&
    value.rows.every((r: any) => typeof r.path === 'string' && Array.isArray(r.places))
  )
}
function parse(s: string) {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

// The vault only contains the compatible index. Full context, undo history and
// chapter snapshots stay in the local OS profile, outside the synced vault.
export class Journal {
  root: string
  file: string
  private disk = ''
  private saved = ''
  private docs = new Map<string, string>()
  constructor(vault: string, pluginDir: string, profile = homedir()) {
    this.file = join(vault, pluginDir, 'data.json')
    this.root = join(profile, '.yule-podkleyka', hash(resolve(vault)))
  }
  async load(): Promise<Snapshot> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 })
    this.disk = await read(this.file)
    let index = parse(this.disk)
    if (index && typeof index === 'object' && !Array.isArray(index) && !('rows' in index))
      index.rows = []
    let found: Snapshot | undefined
    for (const name of ['state', 'previous', 'older']) {
      const raw = await read(join(this.root, name + '.json'))
      if (!raw) continue
      const s = parse(raw)
      if (valid(s?.index) && Array.isArray(s.undo) && s.memory?.anchors && s.memory.docs) {
        found = s
        this.saved = raw
        break
      }
    }
    if (!found) {
      if (this.disk && !valid(index)) throw Error('Повреждён индекс подклеек. Запись остановлена.')
      return { index: index ?? { rows: [] }, undo: [], memory: { docs: {}, anchors: {} } }
    }
    // Recover the write-ahead snapshot after interruption between the two renames.
    if (valid(index) && found.previous !== hash(this.disk)) found.index = index
    for (const [path, key] of Object.entries(found.memory.docs)) {
      delete found.memory.docs[path]
      if (!/^[a-f0-9]{64}$/.test(key)) continue
      const text = await read(join(this.root, key + '.txt'))
      if (hash(text) === key) {
        this.docs.set(path, text)
        found.memory.docs[path] = text
      }
    }
    return found
  }
  async save(state: Snapshot) {
    const current = parse(this.disk)
    const json =
      valid(current) && isDeepStrictEqual(current, state.index)
        ? this.disk
        : JSON.stringify(state.index, null, 2)
    if ((await read(this.file)) !== this.disk)
      throw Error('Индекс изменён извне. Перезагрузи плагин перед записью.')
    const refs: Record<string, string> = {}
    for (const [path, text] of Object.entries(state.memory.docs)) {
      const key = hash(text)
      if (this.docs.get(path) !== text) {
        await atomic(join(this.root, key + '.txt'), text)
        this.docs.set(path, text)
      }
      refs[path] = key
    }
    const file = join(this.root, 'state.json'),
      prev = join(this.root, 'previous.json')
    const raw = JSON.stringify({
      ...state,
      previous: hash(this.disk),
      memory: { ...state.memory, docs: refs },
    })
    if (raw === this.saved && json === this.disk) return
    const older = await read(prev)
    if (this.saved) {
      if (valid(parse(older)?.index)) await atomic(join(this.root, 'older.json'), older)
      await atomic(prev, this.saved)
    } else if (valid(parse(this.disk))) {
      await atomic(
        prev,
        JSON.stringify({ index: parse(this.disk), undo: [], memory: { anchors: {}, docs: {} } }),
      )
    }
    await atomic(file, raw)
    this.saved = raw
    if (json !== this.disk) {
      if ((await read(this.file)) !== this.disk)
        throw Error('Индекс изменён извне. Запись остановлена.')
      await atomic(this.file, json)
      this.disk = json
    }
    // Only transient chapter snapshots that no retained index uses can expire.
    const keep = new Set(Object.values(refs))
    for (const name of ['previous', 'older']) {
      const s = parse(await read(join(this.root, name + '.json')))
      for (const k of Object.values(s?.memory?.docs ?? {})) keep.add(k as string)
    }
    for (const name of await fs.readdir(this.root)) {
      if (/^[a-f0-9]{64}\.txt$/.test(name) && !keep.has(name.slice(0, -4)))
        await fs.unlink(join(this.root, name)).catch(() => {})
    }
  }
}
