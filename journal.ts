import { promises as fs } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { homedir } from 'node:os'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { RecordData, Removed, LocationMove } from './store.ts'
import type { Location } from './mirror.ts'
import type { Memory } from './recovery.ts'

export interface Index {
  rows: RecordData[]
  recoveryId?: string
  width?: number
  shown?: boolean
  compact?: boolean
  managed?: string[]
  locations?: Location[]
  locationMove?: LocationMove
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

const versions = ['state', 'previous', 'older']
function snapshot(s: any): s is Snapshot {
  return valid(s?.index) && Array.isArray(s.undo) && !!s.memory?.anchors && !!s.memory.docs
}
async function ordinaryDir(path: string) {
  const stat = await fs.lstat(path).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink()))
    throw Error('Для журнала нужен отдельный каталог без ссылок.')
  return !!stat
}
async function localRead(path: string) {
  const stat = await fs.lstat(path).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (!stat) return ''
  if (!stat.isFile() || stat.isSymbolicLink())
    throw Error('В журнале обнаружена ссылка или подменённый файл.')
  return read(path)
}
function within(base: string, child: string) {
  const rel = relative(base, child)
  return rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

// All live recovery data travels with the plugin directory. The old profile
// location is read only for a verified one-time import from version 0.4.0.
export class Journal {
  root: string
  file: string
  private disk = ''
  private saved = ''
  private docs = new Map<string, string>()
  private vault: string
  private legacy: string
  private owner?: string
  constructor(vault: string, pluginDir: string, profile = homedir()) {
    this.vault = resolve(vault)
    const dir = resolve(vault, pluginDir)
    if (!within(this.vault, dir)) throw Error('Каталог плагина должен находиться в хранилище.')
    this.file = join(dir, 'data.json')
    this.root = join(dir, 'recovery')
    this.legacy = join(profile, '.yule-podkleyka', hash(this.vault))
  }
  private async checkRoot() {
    const base = await fs.realpath(this.vault)
    if (!(await ordinaryDir(this.root)) || !within(base, await fs.realpath(this.root)))
      throw Error('Журнал недоступен в этом хранилище.')
  }
  private async identified(index: Index, s: Snapshot) {
    if (!isDeepStrictEqual(index, s.index)) return false
    if (index.rows.some((r) => r.id || r.places.some((p) => p.id))) return true
    // An empty index alone cannot establish ownership after a path is reused.
    // Require a matching document of a deleted card in this vault.
    for (const entry of s.undo) {
      for (const p of entry.row.places) {
        const key = s.memory.docs[p.path]
        if (!/^[a-f0-9]{64}$/.test(key) || !p.path.endsWith('.md')) continue
        const file = resolve(this.vault, p.path)
        if (!within(this.vault, file)) continue
        const actual = await fs.realpath(file).catch(() => null)
        if (!actual || !within(await fs.realpath(this.vault), actual)) continue
        const text = (await localRead(file)).replace(/\r\n?/g, '\n')
        if (text && hash(text) === key) return true
      }
    }
    return false
  }
  private async importLegacy(index: Index) {
    if (!valid(index) || index.recoveryId || !(await ordinaryDir(this.legacy))) return
    const entries = new Map<string, string>()
    const references = new Set<string>()
    let identified = false
    for (const name of versions) {
      const raw = await localRead(join(this.legacy, name + '.json'))
      const s = parse(raw)
      if (!snapshot(s)) continue
      if (!identified) {
        if (!(await this.identified(index, s))) return
        identified = true
      }
      entries.set(name + '.json', raw)
      for (const key of Object.values(s.memory.docs)) {
        if (!/^[a-f0-9]{64}$/.test(key)) throw Error('Неверная ссылка в прежнем журнале.')
        references.add(key)
      }
    }
    if (!identified) return
    const stage = await fs.mkdtemp(this.root + '.import-')
    try {
      for (const key of references) {
        const text = await localRead(join(this.legacy, key + '.txt'))
        if (hash(text) !== key)
          throw Error('Повреждён снимок прежнего журнала. Исходные файлы сохранены.')
        await atomic(join(stage, key + '.txt'), text)
      }
      for (const [name, raw] of entries) await atomic(join(stage, name), raw)
      if ((await localRead(this.file)) !== this.disk || (await ordinaryDir(this.root)))
        throw Error('Данные изменились во время переноса журнала.')
      await fs.rename(stage, this.root)
    } finally {
      await fs.rm(stage, { recursive: true, force: true })
    }
  }
  async load(): Promise<Snapshot> {
    const dir = resolve(this.root, '..')
    if (!within(await fs.realpath(this.vault), await fs.realpath(dir)))
      throw Error('Каталог плагина находится вне хранилища.')
    this.disk = await localRead(this.file)
    if (!(await ordinaryDir(this.root))) await this.importLegacy(parse(this.disk))
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 })
    await this.checkRoot()
    let index = parse(this.disk)
    if (index && typeof index === 'object' && !Array.isArray(index) && !('rows' in index))
      index.rows = []
    let found: Snapshot | undefined
    for (const name of versions) {
      const raw = await localRead(join(this.root, name + '.json'))
      if (!raw) continue
      const s = parse(raw)
      if (snapshot(s)) {
        found = s
        this.saved = raw
        break
      }
    }
    this.owner = found?.index.recoveryId ?? index?.recoveryId
    if (found && valid(index) && found.previous !== hash(this.disk)) {
      const key = found.index.recoveryId
      if (
        key || index.recoveryId ? key !== index.recoveryId : !isDeepStrictEqual(found.index, index)
      ) {
        throw Error('Журнал и индекс принадлежат разным копиям. Оба сохранены без изменений.')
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
      const text = await localRead(join(this.root, key + '.txt'))
      if (hash(text) === key) {
        this.docs.set(path, text)
        found.memory.docs[path] = text
      }
    }
    return found
  }
  async save(state: Snapshot) {
    await this.checkRoot()
    const current = parse(this.disk)
    // Keep an unchanged legacy index byte-for-byte until its first real edit.
    if (!this.owner && (!valid(current) || !isDeepStrictEqual(current, state.index)))
      this.owner = randomUUID()
    if (this.owner) state = { ...state, index: { ...state.index, recoveryId: this.owner } }
    const json =
      valid(current) && isDeepStrictEqual(current, state.index)
        ? this.disk
        : JSON.stringify(state.index, null, 2)
    if ((await localRead(this.file)) !== this.disk)
      throw Error('Индекс изменён извне. Перезагрузи плагин перед записью.')
    const refs: Record<string, string> = {}
    for (const path of this.docs.keys())
      if (!Object.hasOwn(state.memory.docs, path)) this.docs.delete(path)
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
    const older = await localRead(prev)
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
      if ((await localRead(this.file)) !== this.disk)
        throw Error('Индекс изменён извне. Запись остановлена.')
      await atomic(this.file, json)
      this.disk = json
    }
    // Only transient chapter snapshots that no retained index uses can expire.
    const keep = new Set(Object.values(refs))
    for (const name of ['previous', 'older']) {
      const s = parse(await localRead(join(this.root, name + '.json')))
      for (const k of Object.values(s?.memory?.docs ?? {})) keep.add(k as string)
    }
    for (const name of await fs.readdir(this.root)) {
      if (/^[a-f0-9]{64}\.txt$/.test(name) && !keep.has(name.slice(0, -4)))
        await fs.unlink(join(this.root, name)).catch(() => {})
    }
  }
}
