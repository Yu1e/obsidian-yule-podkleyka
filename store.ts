import { type Place } from './anchors.ts'

import { createHash } from 'node:crypto'
import { catalog, directory, leaf, locationFor, renamed, safeName, under, type Location } from './mirror.ts'
export type Kind = 'Подклейки' | 'Запчасти'
export interface RecordData {
  id?: string
  path: string
  kind: Kind
  spareMode?: 'cut' | 'copy'
  created: number
  places: Place[]
  home: string
  folder?: true
  mirrored?: true
  archived?: true
}
// Read pre-0.1.3 card metadata without moving any existing Markdown files.
type StoredRecord = Omit<RecordData, 'kind'> & { kind: Kind | 'Примечания' }
export interface Card extends RecordData {
  text: string
  base: string | null
  problem?: string
  timer?: number
  editing?: boolean
}
export type Removed = {
  row: RecordData
  text: string
  at: number
  selected?: boolean
  collapsed?: boolean
  origin?: string
  open?: boolean
}
function record(c: Card): RecordData {
  const { text, base, problem, timer, editing, ...row } = c
  return structuredClone(row)
}
export type MoveEntry = { from: string; to: string; hash: string }
export type LocationMove = { source: string; target: string | null; entries: MoveEntry[] }
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const samePath = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
export interface Storage {
  read(path: string): Promise<string>
  create(path: string, text: string): Promise<void>
  update(path: string, base: string, text: string): Promise<void>
  trash(path: string, base: string): Promise<void>
  move?(from: string, to: string): Promise<string>
  exists?(path: string): boolean
  moveStrict?(from: string, to: string, base: string): Promise<void>
  checkTarget?(path: string): void
  index(data: RecordData[], undo: Removed[], locations: Location[], migration?: LocationMove): Promise<void>
}

export class Notebook {
  cards: Card[] = []
  undo: Removed[] = []
  locations: Location[] = []
  migration?: LocationMove
  pending = Promise.resolve()
  timer?: number
  io: Storage
  alert: (message: string) => void
  constructor(io: Storage, alert: (message: string) => void) {
    this.io = io
    this.alert = alert
  }
  async load(rows: StoredRecord[], undo: Removed[] = [], locations: Location[] = [], migration?: LocationMove) {
    this.locations = structuredClone(locations)
    this.migration = migration && structuredClone(migration)
    this.undo = structuredClone(undo)
    rows = structuredClone(rows)
    // Recover an interrupted rename before attempting to open a missing old path.
    for (const step of this.migration?.entries ?? []) {
      const row = rows.find((r) => r.path === step.from)
      if (!row || this.io.exists?.(step.from) || !this.io.exists?.(step.to)) continue
      try {
        if (digest(await this.io.read(step.to)) !== step.hash) continue
        row.path = step.to
        row.mirrored = true
      } catch {}
    }
    // An interrupted removal can leave both the old row and the recovery record.
    // If its file still exists the removal never committed.
    rows = rows.filter((r) => {
      const item = this.undo.find((d) =>
        d.row.id ? d.row.id === r.id : d.row.path === r.path && d.row.created === r.created,
      )
      if (!item) return true
      if (this.io.exists && !this.io.exists(r.path)) return false
      this.undo.splice(this.undo.indexOf(item), 1)
      return true
    })
    this.cards = await Promise.all(
      rows.map(async (saved) => {
        const row: RecordData = {
          ...saved,
          kind: saved.kind === 'Примечания' ? 'Подклейки' : saved.kind,
        }
        for (const ms of [0, 120, 400, 1200]) {
          if (ms) await new Promise((r) => setTimeout(r, ms))
          try {
            const text = await this.io.read(row.path)
            if (typeof text === 'string') return { ...row, text, base: text }
          } catch {}
        }
        return { ...row, text: '', base: '', problem: 'Файл недоступен' }
      }),
    )
  }
  add(anchor: Place, kind: Kind = 'Подклейки', text = '') {
    return this.insert(anchor.path, [anchor], kind, text)
  }
  addFolder(home: string, name: string) {
    return this.insert(home, [], 'Подклейки', '', name)
  }
  private insert(home: string, places: Place[], kind: Kind, text: string, name?: string) {
    const created = Date.now()
    const date = new Date(created).toISOString().replaceAll(':', '-').replace('T', ' ').slice(0, 19)
    const folder = name !== undefined
    const dir = kind === 'Запчасти' ? 'Материалы/' + kind : directory(home, folder, false, this.locations)
    const title = safeName(name ?? '') || date + ' ' + crypto.randomUUID().slice(0, 8)
    let path = dir + '/' + title + '.md'
    for (let i = 2; this.io.exists?.(path) || this.cards.some((c) => c.path === path); i++)
      path = dir + '/' + title + ' (' + i + ').md'
    const card: Card = {
      id: crypto.randomUUID(),
      kind,
      path,
      created,
      text,
      base: null,
      places,
      home,
      ...(folder ? { folder: true } : {}),
      ...(kind === 'Подклейки' ? { mirrored: true } : {}),
    }
    this.cards.push(card)
    return card
  }
  here(path: string) {
    return this.cards.filter(
      (c) =>
        !c.archived &&
        !c.folder &&
        (c.places.some((p) => p.path === path) || (!c.places.length && c.home === path)),
    )
  }
  inFolder(path: string) {
    return this.cards.filter((c) => c.folder && !c.archived && c.home === path)
  }
  // Update identities synchronously, then serialize disk moves with pending edits.
  rename(old: string, next: string) {
    this.locations = this.locations.map((l) => ({ source: renamed(l.source, old, next), target: renamed(l.target, old, next) }))
    if (this.migration) {
      const m = this.migration
      m.source = renamed(m.source, old, next)
      if (m.target) m.target = renamed(m.target, old, next)
      for (const step of m.entries) {
        if (step.from !== old) step.from = renamed(step.from, old, next)
        if (step.to !== old) step.to = renamed(step.to, old, next)
      }
    }
    const moved: Card[] = []
    for (const { row } of this.undo) {
      row.home = renamed(row.home, old, next)
      row.path = renamed(row.path, old, next)
      for (const p of row.places) p.path = renamed(p.path, old, next)
    }
    for (const c of this.cards) {
      c.path = renamed(c.path, old, next)
      if (c.archived && old.includes('/') && !under(c.home, old)) continue
      if (under(c.home, old)) {
        c.home = renamed(c.home, old, next)
        moved.push(c)
      }
      for (const p of c.places) p.path = renamed(p.path, old, next)
    }
    if (moved.length) this.relocate(moved)
    else this.schedule()
  }
  deleted(path: string) {
    const moved: Card[] = []
    for (const c of this.cards) {
      if (under(c.path, path)) c.problem = 'Файл недоступен'
      for (const p of c.places)
        if (under(p.path, path)) {
          p.lost = true
          p.missing = true
        }
      if (c.archived || !c.mirrored || !under(c.home, path)) continue
      const next = c.places.find((p) => !p.missing)
      if (next) c.home = next.path
      else c.archived = true
      moved.push(c)
    }
    if (moved.length) this.relocate(moved)
    else this.schedule()
  }
  reappeared(path: string) {
    const moved: Card[] = []
    for (const c of this.cards) {
      const found = c.places.filter((p) => p.path === path && p.missing)
      for (const p of found) {
        delete p.missing
        if (p.title) p.lost = false
      }
      if (c.archived && (found.length || c.home === path)) {
        delete c.archived
        c.home = path
        moved.push(c)
      }
    }
    if (moved.length) this.relocate(moved)
  }
  relocate(cards: Card[]) {
    return this.enqueue(async () => {
      for (const c of cards) {
        if (!c.mirrored || !this.cards.includes(c)) continue
        const target = directory(c.home, c.folder, c.archived, this.locations) + '/' + leaf(c.path)
        if (target === c.path) continue
        if (c.base === null) c.path = target
        else if (this.io.move) {
          try {
            c.path = await this.io.move(c.path, target)
          } catch {
            this.alert('Не удалось перенести подклейку. Проверь файл «' + c.path + '».')
          }
        }
      }
      await this.writeIndex()
    })
  }
  // Explicit storage changes are journaled before touching any Markdown file.
  // Conflicts are detected for the whole plan before a single rename.
  async changeLocation(scope: string, destination: string | null) {
    const source = catalog(scope), target = destination === null ? null : catalog(destination)
    await this.flush()
    return this.enqueue(async () => {
      if (this.migration) {
        if (this.migration.source !== source || this.migration.target !== target)
          throw Error('Сначала заверши предыдущий перенос подклеек.')
        await this.finishLocationMove()
        return
      }
      if (!this.io.moveStrict || !this.io.exists) throw Error('Перенос каталогов недоступен.')
      const inside = (a: string, b: string) => under(a.toLocaleLowerCase(), b.toLocaleLowerCase())
      const next = this.locations.filter((l) => l.source !== source)
      if (target) {
        if (inside(source, target) || next.some((l) =>
          inside(target, l.target) || inside(l.target, target) || inside(l.source, target) || inside(source, l.target)))
          throw Error('Каталог подклеек пересекается с каталогом рукописи или другой настройкой.')
        next.push({ source, target })
      }
      const inScope = (row: RecordData) => row.kind === 'Подклейки' && under(row.home, source) &&
        !next.some((l) => l.source !== source && under(l.source, source) && under(row.home, l.source))
      const destinationOf = (row: RecordData) => directory(row.home, row.folder, row.archived, next) + '/' + leaf(row.path)
      const entries: MoveEntry[] = [], targets = new Set<string>()
      const rows = this.cards.filter(inScope)
      if (target && this.cards.some((c) => !inScope(c) && inside(c.path, target)))
        throw Error('В выбранном каталоге уже находятся подклейки другого произведения или запчасти.')
      for (const c of rows) {
        if (c.problem || c.editing || c.text !== c.base || c.base === null)
          throw Error('Сначала сохрани и закрой подклейку «' + leaf(c.path) + '».')
        const to = destinationOf(c)
        if (c.path === to) continue
        if (samePath(c.path, to) || this.io.exists(to) || [...targets].some((p) => inside(to, p) || inside(p, to)) ||
            this.cards.some((other) => other !== c && samePath(other.path, to)))
          throw Error('Путь уже занят: «' + to + '». Ничего не перенесено.')
        this.io.checkTarget?.(to)
        if (await this.io.read(c.path) !== c.base)
          throw Error('Подклейка изменена извне: «' + c.path + '». Ничего не перенесено.')
        targets.add(to.toLocaleLowerCase())
        entries.push({ from: c.path, to, hash: digest(c.base) })
      }
      // Do not move unrelated legacy files. Deleted notes will be restored under
      // the new catalog, and their original text/anchors remain in the journal.
      const oldLocations = this.locations, oldUndo = structuredClone(this.undo)
      const marked = rows.map((c) => [c, c.mirrored] as const)
      this.locations = next
      for (const c of rows) c.mirrored = true
      for (const { row } of this.undo) if (inScope(row)) {
        row.path = destinationOf(row)
        row.mirrored = true
      }
      this.migration = { source, target, entries }
      try { await this.writeIndex() } catch (e) {
        this.locations = oldLocations
        this.undo = oldUndo
        this.migration = undefined
        for (const [c, flag] of marked) if (flag) c.mirrored = true; else delete c.mirrored
        throw e
      }
      await this.finishLocationMove()
    })
  }
  resumeLocationMove() {
    return this.enqueue(() => this.finishLocationMove())
  }
  private async finishLocationMove() {
    const m = this.migration
    if (!m) return
    if (!this.io.moveStrict || !this.io.exists) throw Error('Перенос каталогов недоступен.')
    while (m.entries.length) {
      const step = m.entries[0]
      const c = this.cards.find((r) => r.path === step.from || r.path === step.to)
      if (!c || c.problem || c.editing || c.text !== c.base)
        throw Error('Перенос остановлен: проверь подклейку «' + step.from + '».')
      if (this.io.exists(step.from)) {
        if (this.io.exists(step.to)) throw Error('Перенос остановлен: путь занят «' + step.to + '».')
        const text = await this.io.read(step.from)
        if (text !== c.base || c.path !== step.from)
          throw Error('Файл изменён после начала переноса: «' + step.from + '».')
        // If a user saved new edits while a failed move was suspended, the
        // current verified source is still the authoritative Markdown file.
        const currentHash = digest(text)
        if (currentHash !== step.hash) {
          const previousHash = step.hash
          step.hash = currentHash
          try { await this.writeIndex() } catch (e) { step.hash = previousHash; throw e }
        }
        this.io.checkTarget?.(step.to)
        await this.io.moveStrict(step.from, step.to, text)
      } else if (!this.io.exists(step.to) || digest(await this.io.read(step.to)) !== step.hash) {
        throw Error('Не удалось подтвердить путь подклейки «' + step.from + '».')
      }
      c.path = step.to
      c.mirrored = true
      m.entries.shift()
      // Each completed step is durable; the previous plan recovers a crash
      // between the file rename and this index write using its content hash.
      try { await this.writeIndex() } catch (e) { m.entries.unshift(step); throw e }
    }
    this.migration = undefined
    try { await this.writeIndex() } catch (e) { this.migration = m; throw e }
  }
  enqueue(fn: () => Promise<void>) {
    const job = this.pending.then(fn)
    this.pending = job.catch((e) => this.alert(String(e)))
    return job
  }
  writeIndex() {
    const rows = this.cards.filter((c) => c.base !== null).map(record)
    return this.io.index(rows, structuredClone(this.undo), structuredClone(this.locations), this.migration && structuredClone(this.migration))
  }
  schedule() {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.sync(), 350)
  }
  sync() {
    clearTimeout(this.timer)
    return this.enqueue(() => this.writeIndex())
  }
  edit(c: Card, text: string) {
    c.text = text
    clearTimeout(c.timer)
    c.timer = window.setTimeout(() => this.save(c), 300)
  }
  private creating = new Set<Card>()
  discardEmpty(c: Card) {
    if (
      c.base !== null ||
      c.problem ||
      c.kind !== 'Подклейки' ||
      c.text.trim() ||
      this.creating.has(c) ||
      !this.cards.includes(c)
    )
      return false
    clearTimeout(c.timer)
    this.cards.splice(this.cards.indexOf(c), 1)
    return true
  }
  save(c: Card) {
    clearTimeout(c.timer)
    return this.enqueue(async () => {
      if (
        c.problem ||
        c.text === c.base ||
        (c.base === null && !c.text.trim() && c.kind === 'Подклейки')
      )
        return
      // Never trim a captured manuscript excerpt or a file merely opened for reading.
      const text =
        c.kind === 'Подклейки'
          ? c.text.replace(/(\r\n|\n|\r(?!\n))(?:[ \t]*(?:\r\n|\n|\r))+[ \t]*$/, '$1')
          : c.text
      c.text = text
      if (text === c.base) return
      try {
        if (c.base === null) {
          this.creating.add(c)
          try {
            await this.io.create(c.path, text)
            c.base = text
          } finally {
            this.creating.delete(c)
          }
          await this.writeIndex()
        } else {
          await this.io.update(c.path, c.base, text)
          c.base = text
        }
      } catch (e) {
        c.problem = 'Сохранение остановлено. ' + (e instanceof Error ? e.message : String(e))
        throw new Error(c.problem)
      }
    })
  }
  async remove(
    c: Card,
    state: Partial<Pick<Removed, 'selected' | 'collapsed' | 'origin' | 'open'>> = {},
  ) {
    if (!this.cards.includes(c)) return
    // Finish pending autosaves before moving the only Markdown copy.
    await this.save(c)
    await this.enqueue(async () => {
      if (!this.cards.includes(c)) return
      if (c.problem || c.editing || (c.base !== null && c.text !== c.base))
        throw Error('Подклейка изменилась или не сохранена. Проверь её перед удалением.')
      const entry: Removed = { ...state, row: record(c), text: c.text, at: this.cards.indexOf(c) }
      this.undo.push(entry)
      try {
        // Persist the Markdown and the exact index entry BEFORE touching the file.
        await this.writeIndex()
        if (c.editing || c.text !== entry.text || c.path !== entry.row.path || c.problem)
          throw Error('Подклейка изменилась во время удаления. Файл сохранён.')
        if (c.base !== null) await this.io.trash(c.path, c.base)
      } catch (e) {
        this.undo.pop()
        await this.writeIndex()
        throw e
      }
      this.cards.splice(this.cards.indexOf(c), 1)
      await this.writeIndex()
    })
  }
  async restore() {
    let restored: { card: Card; state: Removed } | undefined
    await this.enqueue(async () => {
      const entry = this.undo.at(-1)
      if (!entry) return
      const { row, text, at } = entry
      if (
        this.cards.some(
          (c) =>
            c.path === row.path ||
            (row.id && row.id === c.id) ||
            c.places.some((p) => row.places.some((a) => a.id === p.id)),
        )
      )
        throw Error('Карточка или её привязка уже существует. Копия осталась в журнале.')
      if (this.io.exists?.(row.path)) {
        if ((await this.io.read(row.path)) !== text)
          throw Error(
            'Путь занят другим файлом. Освободи его и повтори восстановление. Подклейка осталась в журнале.',
          )
      } else await this.io.create(row.path, text)
      const card: Card = { ...structuredClone(row), text, base: text }
      this.cards.splice(at, 0, card)
      this.undo.pop()
      try {
        await this.writeIndex()
      } catch (e) {
        this.undo.push(entry)
        this.cards.splice(this.cards.indexOf(card), 1)
        throw e
      }
      restored = { card, state: entry }
    })
    return restored
  }
  flush() {
    for (const c of this.cards.slice()) {
      if (!this.discardEmpty(c) && c.text !== c.base) this.save(c)
    }
    return this.sync()
  }
  refresh(c: Card) {
    return this.enqueue(async () => {
      try {
        const other = await this.io.read(c.path)
        if (typeof other !== 'string') throw Error('Файл недоступен')
        if (other === c.base && !c.problem) return
        if ((c.editing || c.text !== c.base) && c.text !== other) {
          c.problem = 'Файл изменён вручную. Скопируй ввод перед загрузкой файла.'
          return
        }
        c.base = c.text = other
        delete c.problem
      } catch {
        c.problem = 'Файл недоступен'
      }
    })
  }
}
