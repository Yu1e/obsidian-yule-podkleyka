import { type Place } from './anchors.ts'

import { ROOT, directory, leaf, renamed, safeName, under } from './mirror.ts'
export type Kind = 'Подклейки' | 'Запчасти'
export interface RecordData {
  path: string
  kind: Kind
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
export interface Storage {
  read(path: string): Promise<string>
  create(path: string, text: string): Promise<void>
  update(path: string, base: string, text: string): Promise<void>
  trash(path: string, base: string): Promise<void>
  move?(from: string, to: string): Promise<string>
  exists?(path: string): boolean
  index(data: RecordData[]): Promise<void>
}

export class Notebook {
  cards: Card[] = []
  pending = Promise.resolve()
  timer?: number
  io: Storage
  alert: (message: string) => void
  constructor(io: Storage, alert: (message: string) => void) {
    this.io = io
    this.alert = alert
  }
  async load(rows: StoredRecord[]) {
    this.cards = await Promise.all(
      rows.map(async (saved) => {
        const row: RecordData = {
          ...saved,
          kind: saved.kind === 'Примечания' ? 'Подклейки' : saved.kind,
        }
        try {
          const text = await this.io.read(row.path)
          return { ...row, text, base: text }
        } catch {
          return { ...row, text: '', base: '', problem: 'Файл недоступен' }
        }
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
    const dir = kind === 'Запчасти' ? ROOT + '/' + kind : directory(home, folder)
    const title = safeName(name ?? '') || date + ' ' + crypto.randomUUID().slice(0, 8)
    let path = dir + '/' + title + '.md'
    for (let i = 2; this.io.exists?.(path) || this.cards.some((c) => c.path === path); i++)
      path = dir + '/' + title + ' (' + i + ').md'
    const card: Card = {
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
    const moved: Card[] = []
    for (const c of this.cards) {
      c.path = renamed(c.path, old, next)
      if (c.archived && old.includes('/')) continue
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
      if (c.archived) continue
      if (!c.mirrored) {
        for (const p of c.places) if (under(p.path, path)) p.lost = true
        continue
      }
      const remaining = c.places.filter((p) => !under(p.path, path))
      if (under(c.home, path)) {
        if (remaining.length) c.home = remaining[0].path
        else {
          c.archived = true
          for (const p of c.places) p.lost = true
        }
        moved.push(c)
      }
      if (!c.archived) c.places = remaining
    }
    if (moved.length) this.relocate(moved)
    else this.schedule()
  }
  relocate(cards: Card[]) {
    return this.enqueue(async () => {
      for (const c of cards) {
        if (!c.mirrored || !this.cards.includes(c)) continue
        const target = directory(c.home, c.folder, c.archived) + '/' + leaf(c.path)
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
  enqueue(fn: () => Promise<void>) {
    const job = this.pending.then(fn)
    this.pending = job.catch((e) => this.alert(String(e)))
    return job
  }
  writeIndex() {
    const rows = this.cards
      .filter((c) => c.base !== null)
      .map(({ kind, path, created, places, home, folder, mirrored, archived }) => ({
        kind,
        path,
        created,
        places: places.map((p) => ({ ...p })),
        home,
        ...(folder ? { folder } : {}),
        ...(mirrored ? { mirrored } : {}),
        ...(archived ? { archived } : {}),
      }))
    return this.io.index(rows)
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
          await this.io.create(c.path, text)
          c.base = text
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
  async remove(c: Card) {
    if (c.kind !== 'Подклейки' || !this.cards.includes(c)) return
    // Finish pending autosaves before moving the only Markdown copy.
    await this.save(c)
    await this.enqueue(async () => {
      if (!this.cards.includes(c)) return
      if (c.problem || c.editing || (c.base !== null && c.text !== c.base))
        throw Error('Подклейка изменилась или не сохранена. Проверь её перед удалением.')
      if (c.base !== null) await this.io.trash(c.path, c.base)
      this.cards = this.cards.filter((item) => item !== c)
      await this.writeIndex()
    })
  }
  flush() {
    for (const c of this.cards.slice()) {
      if (c.base === null && !c.text.trim() && c.kind === 'Подклейки' && !c.problem) {
        clearTimeout(c.timer)
        this.cards.splice(this.cards.indexOf(c), 1)
      } else if (c.text !== c.base) this.save(c)
    }
    return this.sync()
  }
  refresh(c: Card) {
    return this.enqueue(async () => {
      try {
        const other = await this.io.read(c.path)
        if (other === c.base) return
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
