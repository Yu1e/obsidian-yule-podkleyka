import {
  Plugin,
  MarkdownView,
  Modal,
  Notice,
  TFile,
  TFolder,
  editorInfoField,
  editorLivePreviewField,
  MarkdownRenderer,
  Component,
  setIcon,
  setTooltip,
} from 'obsidian'
import {
  EditorView,
  Decoration,
  ViewPlugin,
  type ViewUpdate,
  type DecorationSet,
} from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { place, titlePlace, resolve, stamp, wordRanges, type Place } from './anchors.ts'
import { Journal, type Index } from './journal.ts'
import { Recovery } from './recovery.ts'
import { bands, previews, rowGap } from './layout.ts'
import { Notebook, type Card, type Kind } from './store.ts'

import { catalog, directory, folders, leaf, locationFor, parent, renamed, ROOT, stem, SUFFIX, under } from './mirror.ts'

type Tab = Kind | 'Часть'
const tabsLabels = {
  Подклейки: 'Подклейки главы',
  Запчасти: 'Запчасти',
  Часть: 'Подклейки к этой части',
}
const order = new Intl.Collator('ru', { numeric: true })
function comparePlaces(a: Place, b: Place) {
  return (
    order.compare(a.path, b.path) ||
    Number(!!b.title) - Number(!!a.title) ||
    a.from - b.from ||
    a.to - b.to
  )
}
function spans(p: Place, cm: EditorView) {
  if (p.lost || p.title || p.to > cm.state.doc.length) return []
  if (p.from !== p.to) return [p]
  const line = cm.state.doc.lineAt(p.from)
  return wordRanges(line.text, p.from, line.from)
}
function shortQuote(p: Place) {
  if (p.title) return 'Название главы'
  const context = p.left + p.right
  const label =
    p.quote ||
    wordRanges(context, p.left.length)
      .map((r) => context.slice(r.from, r.to))
      .join(' ')
  return (label || p.right || p.left || 'Подклейка').slice(0, 60)
}
const redraw = StateEffect.define<null>()
const cmOf = (v: MarkdownView) => (v.editor as unknown as { cm: EditorView })?.cm
const norm = (s: string) => s.replace(/\r\n?/g, '\n')
function drawIcon(b: HTMLElement, icon: string) {
  if (icon === 'relink' || icon === 'extract' || icon === 'link-add') {
    const svg = b.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg')
    for (const [name, value] of Object.entries({
      viewBox: '0 0 24 24',
      width: '16',
      height: '16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.8',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    }))
      svg.setAttribute(name, value)
    const path = b.ownerDocument.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute(
      'd',
      icon === 'extract'
        ? 'M15 5V3H3v18h12v-2 M3 8h2m3 0h2m3 0h2 M3 16h2m3 0h2m3 0h2 M9 12h13m-4-4 4 4-4 4'
        : icon === 'link-add'
          ? 'M9 10 5 14a4 4 0 0 0 5.7 5.7l3-3 M11 13l5-5 M14 6l1-1a4 4 0 0 1 5.7 5.7L18 13 M3 5h8 M7 1v8'
          : 'M8 11 5 14a4 4 0 0 0 5.7 5.7l3-3 M11 13l5-5 M14 6l1-1a4 4 0 0 1 5.7 5.7L18 13 M3 9a7 7 0 0 1 8-7 M8 1l3 1-1 3',
    )
    svg.append(path)
    b.append(svg)
  } else setIcon(b, icon)
}
function action(parent: HTMLElement, label: string, icon: string, fn: (e: MouseEvent) => void) {
  const b = parent.createEl('button', {
    cls: 'clickable-icon',
    attr: { 'aria-label': label, title: label },
  })
  drawIcon(b, icon)
  b.onclick = (e) => {
    e.stopPropagation()
    fn(e)
  }
  return b
}
export default class Margins extends Plugin {
  book!: Notebook
  view?: MarkdownView
  path = ''
  shown = false
  compact = false
  selected?: Card
  origin?: Place
  kind: Tab = 'Подклейки'
  // Only an explicit card action changes the target of the link command.
  highlights = new Map<Card, Place>()
  private navigating = false
  pending?: { card: Card; old?: Place; candidate?: Place }
  private bindingBadge?: HTMLElement
  private bindingDocument?: Document
  private bindingPosition?: { x: number; y: number }
  private bindingPointer = (e: PointerEvent) => {
    this.bindingPosition = { x: e.clientX, y: e.clientY }
    this.positionBindingBadge()
  }
  private bindingKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.pending) return
    e.preventDefault()
    e.stopPropagation()
    this.cancelBinding()
  }
  private bindingTitle = (e: PointerEvent) => {
    const target = e.target as HTMLElement
    if (!this.pending || !this.current() || !this.view?.containerEl.contains(target)) return
    if (!target.closest?.('.inline-title, .view-header-title')) return
    this.pending.candidate = titlePlace(this.path)
    this.panel?.prompt()
  }
  private positionBindingBadge() {
    const badge = this.bindingBadge, point = this.bindingPosition
    if (!badge || !point) return
    const win = badge.ownerDocument.defaultView
    badge.style.left = Math.max(0, Math.min(point.x + 14, (win?.innerWidth ?? 10000) - 24)) + 'px'
    badge.style.top = Math.max(0, Math.min(point.y + 14, (win?.innerHeight ?? 10000) - 24)) + 'px'
  }
  private removeBindingBadge() {
    const doc = this.bindingDocument
    doc?.removeEventListener('pointermove', this.bindingPointer, true)
    doc?.removeEventListener('keydown', this.bindingKey, true)
    doc?.removeEventListener('pointerup', this.bindingTitle, true)
    this.bindingBadge?.remove()
    this.bindingBadge = undefined
    this.bindingDocument = undefined
  }
  private showBindingBadge(event?: MouseEvent) {
    if (!this.pending) return
    const doc = this.view?.containerEl.ownerDocument ?? this.bindingDocument
    if (!doc) return
    if (event) this.bindingPosition = { x: event.clientX, y: event.clientY }
    if (this.bindingDocument !== doc || !this.bindingBadge) {
      this.removeBindingBadge()
      this.bindingDocument = doc
      this.bindingBadge = doc.body.createDiv('mm-binding-cursor')
      this.bindingBadge.setAttribute('aria-hidden', 'true')
      doc.addEventListener('pointermove', this.bindingPointer, true)
      doc.addEventListener('keydown', this.bindingKey, true)
      doc.addEventListener('pointerup', this.bindingTitle, true)
    }
    this.bindingBadge.empty()
    drawIcon(this.bindingBadge, this.pending.old ? 'relink' : 'link-add')
    this.positionBindingBadge()
  }
  cancelBinding() {
    this.pending = undefined
    this.pointerStarted = false
    this.removeBindingBadge()
    this.panel?.prompt()
    this.panel?.layout()
  }
  searchBinding() {
    if (!this.pending) return
    // A new identity invalidates delayed pointerup from the previous choice.
    this.pending = { card: this.pending.card, old: this.pending.old }
    this.pointerStarted = false
    this.panel?.prompt()
    this.cm?.contentDOM.focus({ preventScroll: true })
  }
  private pointerStarted = false
  private pointerDown = () => {
    this.pointerStarted = true
  }
  private pointerUp = () => {
    if (!this.pointerStarted) return
    this.pointerStarted = false
    const cm = this.cm, pending = this.pending
    requestAnimationFrame(() => {
      if (cm && this.cm === cm && this.panel && cm.hasFocus && this.pending === pending)
        this.cursor(cm, true)
    })
  }
  private pointerCancel = () => { this.pointerStarted = false }
  panel?: Panel
  width = 320
  placesOpen = false
  preview?: Place
  frame = 0
  private titleFocus?: HTMLElement
  private trackFocus = (e: FocusEvent) => {
    const target = e.target as HTMLElement
    if (target.matches('.inline-title, .view-header-title')) {
      this.titleFocus = target
      this.panel?.foldOutside(-1)
    } else if (target.closest('.cm-content')) this.titleFocus = undefined
  }
  private inTitle() {
    const container = this.view?.containerEl
    if (!container) return false
    const focused = container.ownerDocument.activeElement
    if (
      focused &&
      container.contains(focused) &&
      focused.matches('.inline-title, .view-header-title')
    )
      this.titleFocus = focused as HTMLElement
    return !!this.titleFocus && container.contains(this.titleFocus) && !this.cm?.hasFocus
  }
  private detachTitle() {
    this.view?.containerEl.removeEventListener('focusin', this.trackFocus)
    this.view?.containerEl.removeClass('mm-title-active')
    this.titleFocus = undefined
  }
  titleElement() {
    const box = this.view?.containerEl
    const inline = box?.querySelector<HTMLElement>('.inline-title')
    return inline?.getClientRects().length
      ? inline
      : box?.querySelector<HTMLElement>('.view-header-title')
  }
  sources = new Map<MarkdownView, { card: Card; el: HTMLElement }>()
  file(path: string) {
    const f = this.app.vault.getAbstractFileByPath(path)
    if (!(f instanceof TFile)) throw Error('Файл недоступен')
    return f
  }
  recovery = new Recovery()
  ready?: Promise<void>
  private stopped = false
  private retry?: number
  private scan?: number
  private generation = 0
  private additions = new Map<string, string>()
  private loaded = false
  private retryStartup?: number
  onload() {
    this.app.workspace.onLayoutReady(() => {
      if (this.stopped) return
      this.ready = this.start().catch((err) => {
        new Notice('Подклейки не загружены. ' + String(err), 10000)
      })
    })
  }
  async start() {
    const vault = this.app.vault,
      ws = this.app.workspace
    const adapter = vault.adapter
    const disk =
      adapter && 'getBasePath' in adapter && typeof adapter.getBasePath === 'function'
        ? new Journal(
            adapter.getBasePath(),
            this.manifest.dir ?? vault.configDir + '/plugins/' + this.manifest.id,
          )
        : undefined
    const snapshot = disk ? await disk.load() : undefined
    const data: Index = snapshot?.index ?? (await this.loadData()) ?? { rows: [] }
    if (snapshot) this.recovery = new Recovery(snapshot.memory)
    if (this.stopped) return
    this.shown = data.shown !== false
    this.compact = this.shown && data.compact === true
    this.width = data?.width ?? 320
    const managed = new Set<string>(data?.managed ?? [])
    const ensure = async (path: string) => {
      const dir = parent(path)
      if (vault.getAbstractFileByPath(dir)) return
      const missing = [...folders(dir), dir].filter((d) => !vault.getAbstractFileByPath(d))
      await vault.createFolder(dir)
      missing.forEach((d) => managed.add(d))
    }
    const prune = async (path: string) => {
      for (let dir = parent(path); dir && managed.has(dir); dir = parent(dir)) {
        const f = vault.getAbstractFileByPath(dir)
        if (!(f instanceof TFolder) || f.children.length || f.isRoot()) return
        const entries = await vault.adapter.list(dir)
        if (entries.files.length || entries.folders.length || f.children.length || f.path !== dir)
          return
        await vault.trash(f, false)
        managed.delete(dir)
      }
    }
    const cleanup = (path: string) =>
      prune(path).catch(() => {
        new Notice('Не удалось убрать пустую папку «' + parent(path) + '».')
      })
    const checkVersion = (file: TFile, current: string, base: string) => {
      if (current !== base)
        throw Error('Файл изменён вручную. Скопируй ввод перед загрузкой файла.')
      for (const leaf of ws.getLeavesOfType('markdown')) {
        const v = leaf.view
        if (
          v instanceof MarkdownView &&
          v.file === file &&
          v.getMode() === 'source' &&
          v.editor.getValue() !== norm(base)
        )
          throw Error('В открытом файле есть правки. Скопируй ввод перед загрузкой файла.')
      }
    }
    this.book = new Notebook(
      {
        read: (path) => vault.read(this.file(path)),
        create: async (path, text) => {
          await ensure(path)
          await vault.create(path, text)
        },
        exists: (path) => !!vault.getAbstractFileByPath(path),
        move: async (from, to) => {
          const file = this.file(from)
          await ensure(to)
          let dest = to
          for (
            let i = 2;
            vault.getAbstractFileByPath(dest) && vault.getAbstractFileByPath(dest) !== file;
            i++
          )
            dest = to.slice(0, -3) + ' (' + i + ').md'
          if (file.path !== from) throw Error('Путь изменился')
          await vault.rename(file, dest)
          await cleanup(from)
          return file.path
        },
        checkTarget: (path) => {
          for (const dir of folders(path)) {
            const f = vault.getAbstractFileByPath(dir)
            if (f && !(f instanceof TFolder)) throw Error('Нужен каталог, но путь занят файлом: «' + dir + '».')
          }
        },
        moveStrict: async (from, to, base) => {
          const file = this.file(from)
          checkVersion(file, await vault.read(file), base)
          await ensure(to)
          if (vault.getAbstractFileByPath(to) || file.path !== from) throw Error('Путь изменился или занят: «' + to + '».')
          await vault.rename(file, to)
          if (file.path !== to) throw Error('Не удалось подтвердить перенос: «' + to + '».')
          await cleanup(from)
        },
        update: async (path, base, text) => {
          const file = this.file(path)
          const guard = (current: string) => {
            checkVersion(file, current, base)
            return text
          }
          await vault.process(file, guard)
        },
        trash: async (path, base) => {
          const file = this.file(path)
          checkVersion(file, await vault.read(file), base)
          if (
            this.file(path) !== file ||
            file.extension !== 'md' ||
            this.book.cards.some((c) => c.places.some((p) => p.path === path))
          )
            throw Error('Не удалось подтвердить путь к файлу подклейки.')
          await vault.trash(file, false)
          await cleanup(path)
        },
        index: async (rows, undo, locations, migration) => {
          const index = { ...data, rows }
          if (locations.length) index.locations = locations
          else delete index.locations
          if (migration) index.locationMove = migration
          else delete index.locationMove
          if (!this.shown || data.shown !== undefined) index.shown = this.shown
          if (this.compact || data.compact !== undefined) index.compact = this.compact
          if (this.width !== 320 || data.width !== undefined) index.width = this.width
          if (managed.size || data.managed !== undefined) index.managed = [...managed]
          if (disk) await disk.save({ index, undo, memory: structuredClone(this.recovery.memory) })
          else await this.saveData({ ...index, undo })
        },
      },
      (message) => {
        new Notice(message, 8000)
        this.panel?.render()
      },
    )
    await this.book.load(data?.rows ?? [], snapshot?.undo ?? (data.undo as any) ?? [], data.locations, data.locationMove)
    if (this.book.migration) {
      try { await this.book.resumeLocationMove() } catch (e) {
        new Notice('Перенос подклеек не завершён. Открой настройку каталога для повтора. ' + String(e), 10000)
      }
    }
    if (this.stopped) return
    this.loaded = true
    this.retryUnavailable()

    const host = this
    this.registerEditorExtension(
      ViewPlugin.fromClass(
        class {
          decorations: DecorationSet
          constructor(cm: EditorView) {
            this.decorations = host.marks(cm)
          }
          update(u: ViewUpdate) {
            if (u.docChanged) host.changed(u)
            else if (u.selectionSet && u.view === host.cm && u.view.hasFocus && !host.navigating)
              host.cursor(u.view, false, !u.startState.selection.eq(u.state.selection))
            if (
              u.docChanged ||
              u.selectionSet ||
              u.viewportChanged ||
              u.focusChanged ||
              u.startState.field(editorLivePreviewField, false) !==
                u.state.field(editorLivePreviewField, false) ||
              u.transactions.some((t) => t.effects.some((e) => e.is(redraw)))
            )
              this.decorations = host.marks(u.view)
            if (
              u.view === host.cm &&
              (u.docChanged || u.selectionSet || u.geometryChanged || u.viewportChanged)
            )
              host.panel?.layout()
          }
        },
        { decorations: (p) => p.decorations },
      ),
    )
    this.registerEvent(ws.on('active-leaf-change', () => this.switchView()))
    this.registerEvent(ws.on('file-open', () => this.switchView()))
    this.registerEvent(ws.on('layout-change', () => this.switchView()))
    this.registerEvent(
      vault.on('create', (f) => {
        if (f instanceof TFile) {
          const c = this.book.cards.find((c) => c.path === f.path)
          if (c?.problem === 'Файл недоступен')
            void this.book.refresh(c).then(() => this.panel?.render())
          else void this.checkClosed(f)
        }
      }),
    )
    this.registerEvent(
      vault.on('modify', (f) => {
        const c = this.book.cards.find((c) => c.path === f.path)
        if (c)
          this.book.refresh(c).then(() => {
            this.retryUnavailable()
            this.panel?.render()
          })
        else if (f instanceof TFile) {
          if (f.path === this.path) this.resolvePlaces()
          else void this.checkClosed(f)
        }
      }),
    )
    this.registerEvent(
      vault.on('rename', (f, old) => {
        this.generation++
        this.recovery.rename(old, f.path)
        this.book.rename(old, f.path)
        if (this.view?.file?.path === renamed(this.path, old, f.path))
          this.path = this.view.file.path
        this.panel?.render()
        this.syncSources(true)
        this.switchView()
      }),
    )
    this.registerEvent(
      vault.on('delete', (f) => {
        this.generation++
        this.book.deleted(f.path)
        managed.delete(f.path)
        if (this.pending && (!this.book.cards.includes(this.pending.card) || this.pending.card.archived || under(this.pending.card.path, f.path))) this.cancelBinding()
        else if (this.pending?.candidate && under(this.pending.candidate.path, f.path)) this.searchBinding()
        if (this.selected?.archived) this.choose()
        this.syncSources(true)
        this.panel?.render()
      }),
    )
    const command = (id: string, name: string, fn: () => unknown) => {
      this.addCommand({
        id,
        name,
        checkCallback: (checking) => {
          const v = ws.getActiveViewOfType(MarkdownView)
          if (!v?.file || v.getMode() !== 'source' || !cmOf(v) || this.isRecord(v.file.path))
            return false
          if (!checking) {
            const panelWasMissing = !this.panel
            this.attach(v)
            // Attaching a ready editor can itself restore a saved panel.
            // A show request must not immediately hide the panel just restored.
            if (id === 'toggle' && panelWasMissing && this.panel) return true
            if (id === 'toggle' || this.current()) fn()
          }
          return true
        },
      })
    }
    command('add', 'Добавить подклейку', () => this.add())
    command('toggle', 'Показать или скрыть панель', () => this.toggle())
    command('compact', 'Свернуть или развернуть панель', () => this.setCompact(!this.compact))
    command('link', 'Связать с активной подклейкой', () => this.link())
    command('cut', 'Снять в запчасти', () => this.spare(true))
    command('copy', 'Сохранить в запчасти перед правкой', () => this.spare(false))
    this.addCommand({
      id: 'restore',
      name: 'Восстановить удалённую подклейку',
      checkCallback: (checking) => {
        if (!this.book.undo.length && !this.removing.size) return false
        if (!checking) void this.restore()
        return true
      },
    })
    this.restoreStartupPanel()
    // Hydrate only files referenced by the index, including closed chapters.
    const paths = new Set(this.book.cards.flatMap((c) => c.places.map((p) => p.path)))
    for (const path of paths) {
      if (this.stopped) return
      const f = vault.getAbstractFileByPath(path)
      if (f instanceof TFile && path !== this.path) await this.checkClosed(f)
    }
  }
  private retryUnavailable() {
    clearTimeout(this.retry)
    if (this.stopped || !this.book.cards.some((c) => c.problem === 'Файл недоступен')) return
    this.retry = window.setTimeout(async () => {
      for (const c of this.book.cards)
        if (!this.stopped && c.problem === 'Файл недоступен') await this.book.refresh(c)
      this.panel?.render()
      this.retryUnavailable()
    }, 5000)
  }
  // editorInfoField may reference a mutable MarkdownView. Track the immutable
  // document and file we actually verified, not the view's previous file getter.
  private trusted = new WeakMap<EditorView, { file: TFile; doc: EditorView['state']['doc'] }>()
  private reading = 0
  private destination?: { card: Card; p: Place }
  private retryDoc?: number
  private owns(v: MarkdownView, cm: EditorView, file: TFile) {
    const info = cm.state.field(editorInfoField, false)
    return (
      v.file === file &&
      v.getMode() === 'source' &&
      cmOf(v) === cm &&
      info?.file === file &&
      (!info.editor || info.editor === v.editor) &&
      this.app.vault.getAbstractFileByPath(file.path) === file
    )
  }
  private verified(v: MarkdownView, file: TFile) {
    const cm = cmOf(v)
    const known = this.trusted.get(cm)
    return known?.file === file && known.doc === cm.state.doc && this.owns(v, cm, file)
  }
  current() {
    const v = this.view
    return !this.stopped && !!v?.file && v.file.path === this.path && this.verified(v, v.file)
  }
  private live(path: string) {
    if (path === this.path) return this.current() ? this.cm!.state.doc.toString() : undefined
    for (const l of this.app.workspace.getLeavesOfType('markdown')) {
      const v = l.view
      if (
        v instanceof MarkdownView &&
        v.file?.path === path &&
        v.getMode() === 'source' &&
        this.verified(v, v.file)
      )
        return cmOf(v).state.doc.toString()
    }
  }
  private reads = new WeakMap<TFile, symbol>()
  private async checkClosed(file: TFile) {
    const path = file.path
    if (this.stopped || path === this.path || this.isRecord(path)) return
    if (!this.book.cards.some((c) => c.places.some((p) => p.path === path))) return
    const version = Symbol()
    this.reads.set(file, version)
    try {
      const cached = this.recovery.docs[path]
      const text = norm(await this.app.vault.read(file))
      if (
        this.stopped ||
        version !== this.reads.get(file) ||
        this.app.vault.getAbstractFileByPath(path) !== file ||
        path !== file.path ||
        path === this.path ||
        this.recovery.docs[path] !== cached
      )
        return
      const ps = this.book.cards.flatMap((c) => c.places.filter((p) => p.path === path))
      for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
        const view = leaf.view
        if (
          view instanceof MarkdownView &&
          view.file === file &&
          view.getMode() === 'source' &&
          this.verified(view, file) &&
          cmOf(view).state.doc.toString() !== text
        )
          this.trusted.delete(cmOf(view))
      }
      this.book.reappeared(path)
      this.recovery.observe(path, ps, text)
      this.track(path, cached, text)
      this.book.schedule()
      if (this.sources.size) this.syncSources(true)
      this.panel?.render()
    } catch {
      /* Keep the last known chapter intact on a transient read failure. */
    }
  }
  private track(path: string, before: string | undefined, after: string) {
    this.generation++
    if (before !== undefined && before !== after) {
      if (!this.additions.has(path)) this.additions.set(path, before)
    }
    clearTimeout(this.scan)
    this.scan = window.setTimeout(() => void this.findMoves(this.generation), 550)
  }
  private async findMoves(version: number) {
    const changes = new Map(this.additions)
    if (version !== this.generation) return
    const lost = this.book.cards
      .flatMap((c) => c.places)
      .filter((p) => p.removed && p.lost && !p.missing)
    if (!changes.size || !lost.length || !this.app.vault.getMarkdownFiles) {
      this.additions.clear()
      return
    }
    const root = (p: string) => (parent(p) ? p.split('/')[0] : '')
    for (const dir of new Set(lost.map((p) => root(p.path)))) {
      const docs = new Map<string, string>()
      // Do not scan a book on ordinary keystrokes or on every deletion.
      const candidates = lost.filter(
        (p) =>
          root(p.path) === dir &&
          [...changes].some(([path, before]) => {
            if (path === p.path || root(path) !== dir) return false
            const after = this.live(path) ?? this.recovery.docs[path]
            return (
              after !== undefined &&
              this.recovery.isNew(p, before) &&
              !this.recovery.isNew(p, after)
            )
          }),
      )
      if (!candidates.length) continue
      try {
        for (const f of this.app.vault.getMarkdownFiles()) {
          if (this.stopped || version !== this.generation) return
          if (root(f.path) !== dir || this.isRecord(f.path)) continue
          docs.set(f.path, this.live(f.path) ?? norm(await this.app.vault.read(f)))
        }
      } catch {
        continue
      }
      if (this.stopped || version !== this.generation) return
      for (const p of candidates) {
        const added = new Set<string>()
        for (const [path, before] of changes) if (this.recovery.isNew(p, before)) added.add(path)
        if (this.recovery.transfer(p, docs, added)) {
          this.book.schedule()
          this.panel?.render()
          this.syncSources(true)
        }
      }
    }
    if (this.generation === version) this.additions.clear()
  }
  isRecord(path: string) {
    return (
      path.split('/')[0].endsWith(SUFFIX) ||
      path.startsWith(ROOT + '/') ||
      this.book.locations.some((l) => under(path, l.target)) ||
      this.book.cards.some((c) => c.path === path)
    )
  }
  get cm() {
    return this.view && cmOf(this.view)
  }
  // Show backlinks in the note view itself, including notes opened via global search.
  // Never write a generated header into the searchable Markdown.
  syncSources(refresh = false) {
    const open = new Set(this.app.workspace.getLeavesOfType('markdown').map((leaf) => leaf.view))
    for (const [view, { card, el }] of this.sources) {
      if (
        !refresh &&
        open.has(view) &&
        view.file?.path === card.path &&
        el.parentElement === view.contentEl
      )
        continue
      el.remove()
      view.contentEl.removeClass('mm-record')
      this.sources.delete(view)
    }
    for (const view of open) {
      if (!(view instanceof MarkdownView) || !view.file || this.sources.has(view)) continue
      const card = this.book.cards.find((c) => c.path === view.file?.path)
      if (!card) continue
      const el = view.contentEl.createDiv('mm-sources')
      view.contentEl.prepend(el)
      view.contentEl.addClass('mm-record')
      this.sources.set(view, { card, el })
      el.createDiv({
        cls: 'mm-info',
        text: card.archived
          ? 'Из удалённого каталога или главы · ' + card.home
          : card.folder
            ? 'К папке «' + card.home + '»'
            : card.places.length
              ? 'Связанные места'
              : 'Привязок нет',
      })
      if (card.archived) continue
      for (const p of card.places) {
        const link = el.createEl('button', {
          cls: 'mm-source',
          attr: { title: 'Открыть место в рукописи' },
        })
        link.onclick = () => void this.openSource(card, p)
        void this.describe(p, link, 'source')
      }
    }
  }
  async describe(p: Place, box: HTMLElement, mode: 'short' | 'preview' | 'source') {
    box.createEl('strong', { text: mode === 'source' ? p.path.slice(0, -3) : stem(p.path) })
    try {
      const f = this.file(p.path)
      if (p.title) {
        box.createEl('mark', { text: 'Название главы' })
        return
      }
      const doc = this.live(p.path) ?? norm(await this.app.vault.read(f))
      if (!box.parentElement) return
      const q = { ...p }
      if ((doc === this.recovery.docs[p.path] && p.lost) || !resolve(q, doc)) {
        box.createDiv({
          text:
            (p.removed ? 'Фрагмент удалён, связь сохранена' : 'Нужна перепривязка') +
            ' · ' +
            shortQuote(p),
        })
        return
      }
      if (mode === 'source') {
        const headings = this.app.metadataCache.getFileCache(f)?.headings
        const line = doc.slice(0, q.from).split('\n').length - 1
        const heading = headings?.filter((a) => a.position.start.line <= line).pop()
        box.createDiv({
          cls: 'mm-info',
          text: (heading ? heading.heading + ' · ' : '') + 'Строка ' + (line + 1),
        })
      }
      const columns = Math.max(18, Math.floor((box.clientWidth || this.width - 88) / 7.4))
      const n =
        mode === 'source'
          ? 320
          : mode === 'preview'
            ? 450
            : Math.max(columns, Math.round((columns * 5 - (q.to - q.from)) / 2))
      const limit = mode === 'source' ? 240 : Infinity
      const text = box.createDiv('mm-fragment')
      const start = q.from === 0 ? 0 : doc.lastIndexOf('\n', q.from - 1) + 1
      const end = doc.indexOf('\n', q.from)
      const ranges =
        q.from === q.to
          ? wordRanges(doc.slice(start, end < 0 ? undefined : end), q.from, start)
          : [q]
      let pos = Math.max(0, Math.min(q.from, ranges[0]?.from ?? q.from) - n)
      if (pos) text.appendText('…')
      for (const r of ranges) {
        text.appendText(doc.slice(pos, r.from))
        text.createEl('mark', {
          text:
            doc.slice(r.from, Math.min(r.to, r.from + limit)) + (r.to - r.from > limit ? '…' : ''),
        })
        pos = r.to
      }
      text.appendText(doc.slice(pos, pos + n) + (doc.length > pos + n ? '…' : ''))
      // Keep the first target visible even if the context contains many short paragraphs.
      if (mode === 'source' && box === box.parentElement?.querySelector('.mm-source')) {
        requestAnimationFrame(() => {
          const list = box.parentElement,
            mark = text.querySelector('mark')
          if (!list?.isConnected || !mark || list.scrollTop || !list.clientHeight) return
          const delta = mark.getBoundingClientRect().top - list.getBoundingClientRect().top
          if (delta + mark.clientHeight > list.clientHeight)
            list.scrollTop = delta - list.clientHeight / 2
        })
      }
    } catch {
      box.createDiv({ text: 'Файл недоступен' })
    }
  }
  async openSource(card: Card, p: Place) {
    try {
      const file = this.file(p.path)
      const ws = this.app.workspace
      const existing = ws
        .getLeavesOfType('markdown')
        .find(
          (l) =>
            l.view instanceof MarkdownView && l.view.file === file && l.view.getMode() === 'source',
        )
      const leaf = existing ?? ws.getLeaf('tab')
      if (!existing) await leaf.openFile(file, { active: true, state: { mode: 'source' } })
      if (
        !(leaf.view instanceof MarkdownView) ||
        leaf.view.file !== file ||
        leaf.view.getMode() !== 'source'
      )
        return
      ws.setActiveLeaf(leaf, { focus: true })
      this.attach(leaf.view)
      this.destination = { card, p }
      this.resolvePlaces()
    } catch {
      new Notice('Не удалось открыть главу «' + p.path + '».')
    }
  }
  // The workspace can announce its layout before the active markdown view
  // has been reconstructed. Retry discovery without overriding a deliberate close.
  private restoreStartupPanel(attempt = 0) {
    clearTimeout(this.retryStartup)
    if (this.stopped) return
    this.switchView()
    if (!this.shown || this.panel || this.view?.file || attempt >= 60) return
    this.retryStartup = window.setTimeout(() => this.restoreStartupPanel(attempt + 1), 250)
  }
  switchView() {
    const v = this.app.workspace.getActiveViewOfType(MarkdownView)
    this.syncSources(!!this.view && !!v?.file && this.isRecord(v.file.path))
    if (!v) return
    if (v.getMode() !== 'source' || !v.file || this.isRecord(v.file.path)) {
      this.attach()
      return
    }
    this.attach(v)
  }
  attach(v?: MarkdownView) {
    const path = v?.file?.path ?? ''
    if (
      this.view === v &&
      this.path === path &&
      (!this.panel || (this.panel.el.isConnected && this.panel.cm === this.cm))
    ) {
      if (v && this.cm) {
        if (!this.current()) this.resolvePlaces()
        else if (this.shown && !this.panel) this.show(false)
      }
      return
    }
    this.reading++
    this.destination = undefined
    if (v?.file) this.reads.delete(v.file)
    clearTimeout(this.retryDoc)
    const old = this.panel?.cm ?? this.cm
    this.unwatch()
    this.highlights.clear()
    if (this.pending) this.pending = { card: this.pending.card, old: this.pending.old }
    this.placesOpen = false
    this.detachTitle()
    this.panel?.destroy()
    this.panel = undefined
    this.book.flush()
    this.view = v
    this.showBindingBadge()
    v?.containerEl.addEventListener('focusin', this.trackFocus)
    this.path = path
    this.preview = undefined
    if (this.selected && !this.book.cards.includes(this.selected)) this.selected = undefined
    this.origin = this.selected?.places
      .filter((p) => p.path === path && !p.lost)
      .sort(comparePlaces)[0]
    if (old && old !== this.cm) this.repaint(old)
    if (!v) return
    this.resolvePlaces()
  }
  unwatch() {
    this.pointerStarted = false
    const cm = this.panel?.cm ?? this.cm
    cm?.contentDOM.removeEventListener('pointerdown', this.pointerDown, true)
    cm?.contentDOM.removeEventListener('pointerup', this.pointerUp, true)
    cm?.contentDOM.removeEventListener('pointercancel', this.pointerCancel, true)
  }
  resolvePlaces(attempt = 0) {
    const v = this.view,
      cm = this.cm,
      file = v?.file,
      path = this.path
    const version = ++this.reading
    clearTimeout(this.retryDoc)
    if (this.stopped || !v || !file || file.path !== path) return
    const retry = () => {
      if (version === this.reading && !this.stopped && attempt < 32)
        this.retryDoc = window.setTimeout(() => this.resolvePlaces(attempt + 1), Math.min(500, 40 * 2 ** attempt))
    }
    if (!cm || !this.owns(v, cm, file)) return retry()
    const doc = cm.state.doc
    const text = doc.toString()
    const accept = () => {
      if (
        this.stopped ||
        version !== this.reading ||
        this.view !== v ||
        this.path !== path ||
        file.path !== path ||
        cm.state.doc !== doc ||
        !this.owns(v, cm, file)
      )
        return retry()
      cm.contentDOM.addEventListener('pointerdown', this.pointerDown, true)
      cm.contentDOM.addEventListener('pointerup', this.pointerUp, true)
      cm.contentDOM.addEventListener('pointercancel', this.pointerCancel, true)
      this.trusted.set(cm, { file, doc })
      this.book.reappeared(path)
      const places = this.here()
      if (places.length) {
        const was = this.recovery.docs[path]
        this.recovery.observe(path, places, text)
        this.track(path, was, text)
        this.book.schedule()
      }
      const destination = this.destination
      this.destination = undefined
      if (
        destination &&
        destination.p.path === path &&
        destination.card.places.includes(destination.p)
      ) {
        const { card, p } = destination
        this.panel?.reset()
        this.kind = card.kind
        this.choose(card, p)
        this.show()
        if (p.lost) new Notice('Место не найдено. Нажми «Перепривязать», затем укажи место.')
        else this.jump(card, p)
        this.panel?.reveal(card)
      } else if (this.shown && !this.panel) this.show(false)
      else {
        this.panel?.render()
        this.repaint()
      }
    }
    if (
      this.current() &&
      (this.recovery.docs[path] === undefined || this.recovery.docs[path] === text)
    )
      return accept()
    // Never interpret a loading document (including an empty one) as an edit.
    // Wait for the same immutable document to agree with the actual vault file.
    void this.app.vault
      .read(file)
      .then((raw) => {
        if (typeof raw === 'string' && norm(raw) === text) accept()
        else retry()
      })
      .catch(retry)
  }
  here() {
    return this.book.here(this.path).flatMap((c) => c.places.filter((p) => p.path === this.path))
  }
  changed(u: ViewUpdate) {
    if (this.stopped || u.view !== this.cm || !this.path) return
    const file = this.view?.file,
      known = this.trusted.get(u.view)
    const edited = u.transactions.some(
      (t) =>
        t.docChanged &&
        ['input', 'delete', 'undo', 'redo', 'move'].some((kind) => t.isUserEvent(kind)),
    )
    if (
      !file ||
      file.path !== this.path ||
      !this.owns(this.view!, u.view, file) ||
      u.startState.field(editorInfoField, false)?.file !== file ||
      known?.file !== file ||
      known.doc !== u.startState.doc ||
      !edited
    ) {
      this.resolvePlaces()
      return
    }
    this.reading++
    clearTimeout(this.retryDoc)
    this.trusted.set(u.view, { file, doc: u.state.doc })
    if (this.pending) {
      this.pending = { card: this.pending.card, old: this.pending.old }
      this.panel?.prompt()
    }
    const places = this.here().filter((p) => !p.title)

    const before = u.startState.doc.toString(),
      after = u.state.doc.toString()
    if (before === after) return
    this.track(this.path, before, after)
    if (!places.length) return
    this.recovery.observe(this.path, places, after, before, u.changes)
    this.panel?.foldOutside(u.state.selection.main.head)
    for (const [card, p] of this.highlights)
      if (p.lost) {
        const remaining = card.places.find((a) => !a.lost && a.path === this.path)
        if (remaining) this.highlights.set(card, remaining)
        else this.highlights.delete(card)
      }
    this.book.schedule()
    if (this.panel) {
      cancelAnimationFrame(this.frame)
      this.frame = requestAnimationFrame(() => this.panel?.render())
    }
  }
  cursor(cm: EditorView, pointer: boolean, selectionChanged = false) {
    if (!this.panel || this.navigating || this.cm !== cm || !this.current()) return
    const { head, empty, from, to } = cm.state.selection.main
    this.panel.foldOutside(head)
    if (this.pending) {
      // A moved caret is an equally explicit destination as a selection.
      // Do not depend on mouseup reaching the content DOM, nor clear an
      // already chosen destination on an unrelated no-op selection event.
      if (pointer || selectionChanged) {
        this.pending.candidate = place(this.path, cm.state.doc.toString(), from, to)
        this.panel.prompt()
      }
      return
    }
    const hits = new Map<Card, Place>()
    for (const card of this.book.here(this.path)) {
      const local = card.places.filter((p) => p.path === this.path && !p.lost && !p.title)
      const hit =
        local.find((p) => p.from === head && p.to === head) ??
        local.find((p) => spans(p, cm).some((r) => r.from <= head && head < r.to))
      if (hit) hits.set(card, hit)
    }
    if (
      hits.size === this.highlights.size &&
      [...hits].every(([c, p]) => this.highlights.get(c) === p)
    )
      return
    this.highlights = hits
    if (this.selected && hits.has(this.selected)) this.origin = hits.get(this.selected)
    this.preview = undefined
    const panel = this.panel
    queueMicrotask(() => {
      if (panel !== this.panel || hits !== this.highlights) return
      // Dragging a selection across an existing quote must not replace the tools.
      if (
        !(this.kind === 'Запчасти' && (!empty || this.pointerStarted)) &&
        hits.size &&
        ![...hits.keys()].some((c) => panel.rows.has(c))
      ) {
        this.kind = Array.from(hits.keys()).some((c) => c.kind === 'Подклейки')
          ? 'Подклейки'
          : 'Запчасти'
        panel.render()
      } else panel.active()
      if (hits.size === 1) {
        const [card] = hits.keys()
        panel.reveal(card)
      }
      if (pointer) this.repaint()
      else this.paintTitle()
    })
  }
  paintTitle() {
    this.view?.containerEl.toggleClass(
      'mm-title-active',
      !!this.panel &&
        [...this.highlights.keys()].some((c) =>
          c.places.some((p) => p.title && !p.lost && p.path === this.path),
        ),
    )
  }
  repaint(cm = this.cm) {
    this.paintTitle()
    if (cm)
      queueMicrotask(() => {
        if (cm.dom.isConnected) cm.dispatch({ effects: redraw.of(null) })
      })
  }
  marks(cm: EditorView) {
    if (!this.panel || cm !== this.cm || !this.highlights.size || !this.current())
      return Decoration.none
    const mark = Decoration.mark({ class: 'mm-highlight' })
    const current = Decoration.mark({ class: 'mm-highlight mm-current' })
    const ranges = new Map<string, ReturnType<typeof mark.range>>()
    for (const [card, primary] of this.highlights) {
      for (const p of card.places) {
        if (p.path !== this.path) continue
        for (const r of spans(p, cm)) {
          const key = r.from + ':' + r.to
          if (p === primary || !ranges.has(key))
            ranges.set(key, (p === primary ? current : mark).range(r.from, r.to))
        }
      }
    }
    return Decoration.set([...ranges.values()], true)
  }
  selection() {
    if (this.inTitle()) return titlePlace(this.path)
    const { doc, selection } = this.cm!.state
    return place(this.path, doc.toString(), selection.main.from, selection.main.to)
  }
  // Width changes reflow wrapped lines. Keep the same text at the same screen Y.
  rememberViewport() {
    const cm = this.cm!,
      box = cm.scrollDOM.getBoundingClientRect()
    let pos = cm.state.selection.main.head
    let y = cm.coordsAtPos(pos)?.top
    if (y == null || y < box.top || y > box.bottom) {
      const content = cm.contentDOM.getBoundingClientRect()
      pos =
        cm.posAtCoords({ x: content.left + content.width / 2, y: box.top + box.height / 2 }) ??
        cm.viewport.from
      y = cm.coordsAtPos(pos)?.top
    }
    let pending = 0
    const target = y,
      doc = cm.state.doc,
      selection = cm.state.selection
    return () => {
      if (target == null) return
      cancelAnimationFrame(pending)
      let passes = 3
      const adjust = () => {
        if (
          this.cm !== cm ||
          cm.state.doc !== doc ||
          !cm.state.selection.eq(selection) ||
          !cm.dom.isConnected
        )
          return
        // Let CodeMirror finish wrapping and adjust its own scroll anchor first.
        cm.requestMeasure()
        const rect = cm.coordsAtPos(pos)
        if (rect && Math.abs(rect.top - target) > 1) cm.scrollDOM.scrollTop += rect.top - target
        if (--passes) pending = requestAnimationFrame(adjust)
      }
      adjust()
    }
  }
  show(expand = true) {
    if (expand && this.compact) {
      this.setCompact(false)
      return
    }
    if (!this.shown) {
      this.shown = true
      void this.book.sync()
    }
    if (!this.panel) {
      const restore = this.rememberViewport()
      this.panel = new Panel(this, this.view!, this.cm!)
      restore()
    }
    this.panel.render()
    this.repaint()
  }
  setCompact(value: boolean) {
    if (!this.current()) return
    if (!this.panel) {
      this.compact = value
      this.show(false)
      this.book.schedule()
      return
    }
    if (this.compact === value) return
    const restore = this.rememberViewport()
    this.panel.el.querySelector<HTMLTextAreaElement>('.mm-card textarea:focus')?.blur()
    this.compact = value
    this.placesOpen = false
    this.book.schedule()
    this.panel.render()
    this.book.flush()
    this.cm?.focus()
    restore()
    this.repaint()
  }
  toggle() {
    // A missing panel is an invitation to show it, even when the persisted
    // intention is already "shown" but startup verification has not finished.
    if (!this.panel || !this.shown) {
      if (this.current()) this.show()
      else {
        this.shown = true
        this.compact = false
        void this.book.sync()
        this.resolvePlaces()
      }
      return
    }
    const cm = this.cm!,
      restore = this.rememberViewport()
    this.cancelBinding()
    this.shown = false
    this.compact = false
    this.panel?.el.querySelector<HTMLTextAreaElement>('.mm-card textarea:focus')?.blur()
    this.destination = undefined
    this.panel?.destroy()
    this.panel = undefined
    this.book.flush()
    this.choose()
    if (this.inTitle()) this.titleFocus?.focus({ preventScroll: true })
    else cm.focus()
    restore()
  }
  choose(c?: Card, p?: Place) {
    if (this.selected !== c) this.placesOpen = false
    this.selected = c
    this.highlights.clear()
    this.origin =
      p ?? c?.places.filter((a) => a.path === this.path && !a.lost).sort(comparePlaces)[0]
    if (c && this.origin && !this.origin.lost) {
      this.panel?.foldOutside(this.origin.title ? -1 : this.origin.from)
      this.highlights.set(c, this.origin)
    }
    this.preview = undefined
    this.panel?.active()
    this.repaint()
  }
  registerPlace(p: Place) {
    if (!p.title && this.cm) {
      const doc = this.cm.state.doc.toString()
      this.recovery.remember(p, doc)
      this.recovery.docs[p.path] = doc
    }
  }
  add(p = this.selection()) {
    if (this.pending) return
    this.registerPlace(p)
    this.book.flush()
    const c = this.book.add(p)
    this.kind = c.kind
    this.panel?.reset()
    this.choose(c, p)
    this.show()
    this.panel!.edit(c)
  }
  link() {
    const c = this.selected
    if (!c || !this.book.cards.includes(c)) return new Notice('Сначала выбери карточку.')
    if (c.kind === 'Запчасти' || c.folder || c.archived)
      return new Notice('Выбери подклейку к главе.')
    if (this.pending) return
    const p = this.selection()
    this.registerPlace(p)
    c.places.push(p)
    this.book.sync()
    this.syncSources(true)
    this.kind = c.kind
    this.panel?.reset()
    this.choose(c, p)
    this.show()
    this.panel?.reveal(c)
  }
  startMove(card: Card, old?: Place, event?: MouseEvent) {
    if (card.kind !== 'Подклейки' || card.folder || card.archived || card.problem ||
      !this.book.cards.includes(card) || this.removing.has(card) ||
      (old && !card.places.includes(old))) return
    this.cancelBinding()
    this.choose(card, old ?? this.panel?.primary(card))
    this.pending = { card, old }
    this.showBindingBadge(event)
    this.panel?.prompt()
    this.panel?.layout()
    this.panel?.reveal(card)
  }
  confirmMove() {
    const state = this.pending
    if (!state?.candidate || !this.cm || !this.current()) return
    const { card, old, candidate } = state
    if (
      candidate.path !== this.path ||
      !this.book.cards.includes(card) || card.archived || card.problem || this.removing.has(card) ||
      (!candidate.title && candidate.stamp !== stamp(this.cm.state.doc.toString()))
    )
      return
    if (old) {
      const index = card.places.indexOf(old)
      if (index < 0) return
      this.recovery.manual(old, candidate, this.cm.state.doc.toString())
      card.places[index] = candidate
    } else card.places.push(candidate)
    this.registerPlace(candidate)
    if (old && old.path !== candidate.path) this.updateHome(card)
    this.cancelBinding()
    this.kind = card.kind
    this.choose(card, candidate)
    void this.book.sync()
    this.syncSources(true)
    this.show()
    this.jump(card, candidate)
    this.panel?.reveal(card)
    requestAnimationFrame(() => {
      if (this.selected === card) this.panel?.reveal(card)
    })
  }
  removing = new Set<Card>()
  private removals = Promise.resolve()
  removeCard(c: Card) {
    if (this.removing.has(c) || c.problem) return
    if (this.pending?.card === c) this.cancelBinding()
    const row = this.panel?.rows.get(c)
    const state = {
      selected: this.selected === c,
      origin: this.origin?.id,
      open: this.placesOpen,
      collapsed: row?.el.hasClass('mm-collapsed'),
    }
    row?.input?.blur()
    this.removing.add(c)
    if (state.selected) this.choose()
    this.panel?.render()
    this.panel?.el.focus({ preventScroll: true })
    this.removals = this.removals.then(async () => {
      try {
        await this.book.remove(c, state)
      } catch {
      } finally {
        this.removing.delete(c)
        this.syncSources(true)
        this.panel?.render()
        if (!this.book.cards.includes(c)) this.panel?.showUndo()
      }
    })
  }
  async restore() {
    await this.removals
    try {
      const result = await this.book.restore()
      if (!result) return
      const { card, state } = result
      if (this.cm) this.resolvePlaces()
      for (const p of card.places) {
        if (p.path === this.path) continue
        const f = this.app.vault.getAbstractFileByPath(p.path)
        if (f instanceof TFile) await this.checkClosed(f)
      }
      this.panel?.render()
      const row = this.panel?.rows.get(card)
      if (row) {
        if (card.folder) row.collapse(!!state.collapsed)
        if (state.selected) {
          this.choose(
            card,
            card.places.find((p) => p.id === state.origin),
          )
          this.placesOpen = !!state.open
          this.panel?.active()
        }
        this.panel?.reveal(card)
      }
      this.panel?.showUndo()
      this.syncSources(true)
    } catch {
      /* Notebook reports conflicts without discarding the entry. */
    }
  }
  updateHome(c: Card) {
    if (c.places.some((p) => p.path === c.home)) return
    c.home = c.places[0]?.path ?? this.path
    this.book.relocate([c])
  }
  unlink(c: Card, p: Place) {
    if (this.pending?.old === p) this.cancelBinding()
    c.places = c.places.filter((q) => q !== p)
    this.updateHome(c)
    this.choose(c)
    this.book.sync()
    this.syncSources(true)
    this.panel?.render()
  }
  jump(c: Card, p: Place) {
    if (
      !this.current() ||
      p.lost ||
      p.path !== this.path ||
      !this.cm ||
      p.to > this.cm.state.doc.length
    )
      return
    this.choose(c, p)
    if (p.title) {
      this.cm!.scrollDOM.scrollTop = 0
      const title = this.titleElement()
      if (title?.getClientRects().length) title.focus({ preventScroll: true })
      else new Notice('Название заметки скрыто в настройках Обсидиана.')
      return
    }
    const cm = this.cm!
    this.navigating = true
    try {
      cm.dispatch({
        selection: { anchor: p.from, head: p.to },
        effects: EditorView.scrollIntoView(p.from, { y: 'center' }),
      })
      cm.focus()
    } finally {
      this.navigating = false
    }
  }
  // Don't select nearest words across whitespace or punctuation: without an
  // explicit range, the caret must be inside or touch exactly one word.
  spareRange() {
    const cm = this.cm
    if (!cm || this.inTitle()) return undefined
    const { from, to, head } = cm.state.selection.main
    if (from !== to) return { from, to }
    const line = cm.state.doc.lineAt(head)
    return wordRanges(line.text, head, line.from).find((r) => r.from <= head && head <= r.to)
  }
  private savingSpare = false
  async spare(cut: boolean) {
    if (this.pending || this.savingSpare || !this.cm || !this.current()) return
    if (this.inTitle()) return new Notice('Выдели фрагмент рукописи.')
    this.savingSpare = true
    try {
      await this.captureSpare(cut)
    } finally {
      this.savingSpare = false
    }
  }
  private async captureSpare(cut: boolean) {
    const cm = this.cm!,
      doc = cm.state.doc,
      path = this.path
    const { kind, panel } = this
    const selection = cm.state.selection
    const range = this.spareRange()
    if (!range) return new Notice('Поставь курсор на слово или выдели фрагмент рукописи.')
    const { from, to } = range
    const p = place(path, doc.toString(), from, to)
    const raw = await this.app.vault.read(this.file(path)).catch(() => null)
    if (
      !this.current() ||
      raw === null ||
      this.cm !== cm ||
      this.path !== path ||
      !doc.eq(cm.state.doc) ||
      !selection.eq(cm.state.selection)
    )
      return new Notice('Глава изменилась или недоступна. Повтори команду.')
    // When the saved chapter matches the editor, slice the original line endings, including mixed files.
    const rawOffset = (pos: number) => {
      let offset = pos
      for (let i = 0; i < offset; i++)
        if (raw[i] === '\r' && raw[i + 1] === '\n') {
          offset++
          i++
        }
      return offset
    }
    const text =
      norm(raw) === doc.toString()
        ? raw.slice(rawOffset(from), rawOffset(to))
        : doc.sliceString(from, to, raw.includes('\r\n') ? '\r\n' : '\n')
    const c = this.book.add(cut ? place(path, doc.toString(), from) : p, 'Запчасти', text)
    // The verified copy is all we have until the editor accepts the cut.
    c.spareMode = 'copy'
    this.registerPlace(c.places[0])
    try {
      await this.book.save(c)
      if (c.problem || c.base !== text || (await this.app.vault.read(this.file(c.path))) !== text)
        throw Error()
    } catch {
      if (c.base === null) this.book.cards = this.book.cards.filter((x) => x !== c)
      new Notice('Не удалось подтвердить сохранение. Рукопись не тронута.')
      return
    }
    if (cut) {
      if (
        !this.current() ||
        this.cm !== cm ||
        this.path !== path ||
        !cm.state.doc.eq(doc) ||
        !cm.state.selection.eq(selection) ||
        !this.book.cards.includes(c) ||
        this.removing.has(c) ||
        c.text !== text ||
        c.problem ||
        this.view?.file?.path !== path
      )
        return new Notice('Копия сохранена. Глава изменилась, текст оставлен на месте.')
      cm.dispatch({
        changes: { from, to },
        selection: { anchor: from },
        userEvent: 'delete.selection',
      })
      if (cm.state.doc.toString() === doc.sliceString(0, from) + doc.sliceString(to)) {
        c.spareMode = 'cut'
        await this.book.sync()
      }
    }
    if (this.kind !== kind || this.panel !== panel) {
      this.panel?.render()
      return
    }
    if (this.current() && this.path === path && this.cm === cm) {
      this.kind = c.kind
      this.panel?.reset()
      this.choose(c, c.places[0])
      this.show()
      this.panel?.reveal(c)
    }
  }
  onunload() {
    this.pending = undefined
    this.removeBindingBadge()
    this.stopped = true
    clearTimeout(this.retry)
    clearTimeout(this.retryDoc)
    clearTimeout(this.retryStartup)
    clearTimeout(this.scan)
    if (!this.loaded) return
    this.unwatch()
    this.detachTitle()
    for (const [view, { el }] of this.sources) {
      el.remove()
      view.contentEl.removeClass('mm-record')
    }
    this.sources.clear()
    this.panel?.destroy()
    this.panel = undefined
    cancelAnimationFrame(this.frame)
    this.book.flush()
  }
}

class Panel {
  host: Margins
  cm: EditorView
  parent: HTMLElement
  el: HTMLElement
  upper: HTMLElement
  controls: HTMLElement
  list: HTMLElement
  stage: HTMLElement
  plus: HTMLButtonElement
  captureTools: HTMLElement
  spareTools: HTMLElement
  message: HTMLElement
  get folder() {
    const dirs = folders(this.host.path)
    return this.host.kind === 'Часть' && dirs.length >= 2 ? parent(this.host.path) : ''
  }
  tabs = new Map<Tab, HTMLButtonElement>()
  rows = new Map<Card, Row>()
  undo: HTMLElement
  partPlus: HTMLButtonElement
  raf = 0
  observer: ResizeObserver
  rail: HTMLElement
  railHeader: HTMLElement
  railMarkers: HTMLElement
  markerButtons = new Map<string, HTMLButtonElement>()
  constructor(host: Margins, v: MarkdownView, cm: EditorView) {
    this.host = host
    this.cm = cm
    this.parent = v.contentEl
    this.parent.addClass('mm-split')
    // The cards are siblings of the manuscript inside its native scroller.
    // CodeMirror owns the content DOM. Never insert anything into that DOM.
    const scroller = cm.scrollDOM
    scroller.style.setProperty('--mm-margin', getComputedStyle(scroller).paddingRight || '0px')
    scroller.addClass('mm-scroll')
    this.el = scroller.createDiv('mm-panel')
    this.setWidth()
    const handle = this.el.createDiv('mm-handle')
    handle.onpointerdown = (e) => {
      const restore = host.rememberViewport()
      handle.setPointerCapture(e.pointerId)
      handle.onpointermove = (event) => {
        host.width = Math.max(
          235,
          Math.min(
            this.parent.clientWidth * 0.65,
            scroller.getBoundingClientRect().left + scroller.clientWidth - event.clientX,
          ),
        )
        this.setWidth()
        restore()
        this.positionRows()
      }
      handle.onlostpointercapture = () => {
        handle.onpointermove = null
        host.book.schedule()
      }
    }
    this.el.tabIndex = -1
    // Clicks in the shared scroller belong to the panel, not the manuscript.
    // Keep wheel and native textarea selection/drag behavior intact.
    for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick'])
      this.el.addEventListener(type, (e) => e.stopPropagation())
    this.el.addEventListener(
      'keydown',
      (e) => {
        if (
          !(e.ctrlKey || e.metaKey) ||
          e.shiftKey ||
          e.altKey ||
          (e.code !== 'KeyZ' && e.key.toLowerCase() !== 'z')
        )
          return
        if (
          (e.target as HTMLElement).closest(
            'input,textarea,[contenteditable=true],.mm-card .cm-editor',
          )
        )
          return
        if (!host.book.undo.length && !host.removing.size) return
        e.stopPropagation()
        e.preventDefault()
        void host.restore()
      },
      true,
    )
    this.el.addEventListener('click', (e) => {
      if (
        !e
          .composedPath()
          .some(
            (node) =>
              node instanceof this.el.ownerDocument.defaultView!.Element &&
              node.matches('.mm-card,button,.mm-place,.mm-prompt,.mm-undo,.mm-handle'),
          )
      ) {
        host.choose()
        this.el.focus({ preventScroll: true })
      }
    })
    let original: Place | undefined
    this.captureTools = this.el.createDiv('mm-capture-tools')
    this.plus = action(this.captureTools, 'Добавить подклейку', 'plus', () => {
      const p = original
      original = undefined
      if (p && (p.path !== host.path || (!p.title && p.stamp !== stamp(cm.state.doc.toString()))))
        return
      if (host.current() && host.panel === this && !host.pending && host.kind !== 'Часть') host.add(p)
    })
    this.plus.addClass('mm-floating')
    // Obsidian shows its own tooltip for aria-label alongside the browser
    // tooltip for title. Retain the accessible name without either trigger.
    this.plus.removeAttribute('title')
    this.plus.removeAttribute('aria-label')
    const label = this.plus.createSpan({ cls: 'mm-sr-only', text: 'Добавить подклейку' })
    label.id = 'mm-add-' + crypto.randomUUID()
    this.plus.setAttribute('aria-labelledby', label.id)
    this.plus.onpointercancel = () => {
      original = undefined
    }
    this.plus.onmousedown = (e) => {
      original = host.selection()
      e.preventDefault()
    }
    const tools = (this.spareTools = this.captureTools.createDiv('mm-spare-tools'))
    tools.hidden = true
    for (const cut of [true, false]) {
      let pressed: EditorView['state'] | undefined
      const button = action(
        tools,
        cut ? 'Перенести в запчасти' : 'Копировать в запчасти',
        cut ? 'extract' : 'copy',
        () => {
          const snapshot = pressed
          pressed = undefined
          if (
            snapshot &&
            (snapshot.doc !== cm.state.doc || !snapshot.selection.eq(cm.state.selection))
          )
            return
          if (
            host.panel === this &&
            host.kind !== 'Часть' && !host.pending &&
            !tools.hidden &&
            host.spareRange()
          )
            void host.spare(cut)
        },
      )
      button.onmousedown = (e) => {
        pressed = cm.state
        e.preventDefault()
      }
      button.onpointercancel = () => {
        pressed = undefined
      }
    }
    const controls = (this.controls = this.el.createDiv('mm-controls'))
    const tabs = controls.createDiv('mm-tabs')
    for (const k of Object.keys(tabsLabels) as Tab[]) {
      const b = tabs.createEl('button', { text: tabsLabels[k] })
      // Keep focus until click. Blurring an editor on mousedown can rebuild
      // the list and move the button out from under the pointer before mouseup.
      b.onmousedown = (e) => e.preventDefault()
      b.onclick = () => {
        if (host.kind === k) return
        this.el.querySelector<HTMLTextAreaElement>('.mm-card textarea:focus')?.blur()
        this.reset()
        host.kind = k
        host.choose()
        host.book.flush()
        this.render()
      }
      this.tabs.set(k, b)
    }
    const settings = action(tabs, 'Каталог подклеек', 'settings', () => this.configureLocation())
    settings.onmousedown = (e) => e.preventDefault()
    const fold = action(tabs, 'Свернуть панель', 'panel-right-close', () => host.setCompact(true))
    const close = action(tabs, 'Закрыть панель', 'x', () => host.toggle())
    fold.onmousedown = close.onmousedown = (e) => e.preventDefault()
    this.rail = this.el.createDiv('mm-rail')
    this.railHeader = this.rail.createDiv('mm-rail-header')
    const unfold = action(this.railHeader, 'Развернуть панель', 'panel-right-open', () => host.setCompact(false))
    const railClose = action(this.railHeader, 'Закрыть панель', 'x', () => host.toggle())
    unfold.onmousedown = railClose.onmousedown = (e) => e.preventDefault()
    this.railMarkers = this.rail.createDiv('mm-rail-markers')
    this.rail.hidden = !host.compact
    this.upper = controls.createDiv('mm-upper')
    this.partPlus = action(controls, 'Добавить подклейку к этой части', 'plus', () =>
      this.addFolder(),
    )
    this.partPlus.addClass('mm-part-plus')
    this.undo = controls.createDiv('mm-undo')
    this.undo.hidden = true
    this.message = controls.createDiv('mm-prompt')
    this.list = this.el.createDiv('mm-list')
    this.stage = this.list.createDiv('mm-stage')
    this.observer = new ResizeObserver(() => this.layout())
    this.observer.observe(this.list)
    this.observer.observe(cm.scrollDOM)
    this.observer.observe(tabs)
    this.observer.observe(this.railHeader)
    this.observer.observe(cm.contentDOM)
    scroller.addEventListener('scroll', this.releaseTail, { passive: true })
  }
  showUndo() {
    this.undo.empty()
    this.undo.hidden = !this.host.book.undo.length
    if (this.undo.hidden) return
    this.undo.createSpan({
      text:
        this.host.book.undo.at(-1)?.row.kind === 'Запчасти'
          ? 'Запчасть удалена'
          : 'Подклейка удалена',
    })
    const button = this.undo.createEl('button', { text: 'Отменить' })
    button.onclick = () => {
      button.disabled = true
      this.el.focus({ preventScroll: true })
      void this.host.restore().finally(() => {
        button.disabled = false
      })
    }
  }
  private tail = 0
  private releaseTail = () => {
    if (this.tail) this.setHeight(this.tail)
  }
  private setHeight(height: number) {
    // When the last note shrinks under the reader, avoid clamping scrollTop.
    // Release only the space the reader has already scrolled back past.
    const scroller = this.cm.scrollDOM
    const bottom = Math.ceil(scroller.scrollTop + scroller.clientHeight)
    this.tail = bottom > height ? height : 0
    this.el.style.height = Math.max(height, bottom) + 'px'
  }
  private setWidth() {
    const scroller = this.cm.scrollDOM
    const width = this.host.compact ? 48 : Math.min(this.host.width, scroller.clientWidth * 0.65)
    scroller.style.setProperty('--mm-width', width + 'px')
  }
  foldOutside(pos: number) {
    const doc = this.cm.state.doc
    const line = (at: number) => (at < 0 ? -1 : doc.lineAt(Math.min(at, doc.length)).number)
    for (const row of this.rows.values()) {
      if (!row.open) continue
      const p = this.primary(row.c)
      if (p && line(p.title ? -1 : (p.boundary ?? p.from)) === line(pos)) continue
      row.open = false
      this.layout()
    }
  }
  destroy() {
    this.cm.scrollDOM.removeEventListener('scroll', this.releaseTail)
    this.cm.scrollDOM.removeClass('mm-scroll')
    this.cm.scrollDOM.style.removeProperty('--mm-width')
    this.cm.scrollDOM.style.removeProperty('--mm-margin')
    cancelAnimationFrame(this.raf)
    this.observer.disconnect()
    for (const row of this.rows.values()) row.destroy()
    this.el.remove()
    this.parent.removeClass('mm-split')
  }
  reset() {
    if (this.folder) this.list.scrollTop = 0
    this.host.placesOpen = false
  }
  prompt() {
    const h = this.host
    const state = h.pending
    this.message.empty()
    this.message.hidden = !state
    if (!state) return
    const origin = state.old ?? state.card.places[0]
    const label = origin ? shortQuote(origin) : stem(state.card.path)
    const position = state.old
      ? [...state.card.places].sort(comparePlaces).indexOf(state.old) + 1
      : 0
    this.message.createDiv({
      text: (state.old ? 'Перепривязать ' + (position ? '№ ' + position + ' ' : '') : 'Добавить привязку к ') + '«' + label + '»',
    })
    this.message.createDiv({
      text: state.candidate
        ? 'Новое место: ' + stem(state.candidate.path) + ' · ' + shortQuote(state.candidate)
        : 'Щёлкни в тексте или выдели фрагмент.',
    })
    const confirm = this.message.createEl('button', { text: 'Подтвердить' })
    confirm.disabled = !state.candidate
    confirm.onmousedown = (e) => e.preventDefault()
    confirm.onclick = () => { if (h.pending === state) h.confirmMove() }
    const next = this.message.createEl('button', { text: 'Искать дальше' })
    next.onmousedown = (e) => e.preventDefault()
    next.onclick = () => { if (h.pending === state) h.searchBinding() }
    const cancel = this.message.createEl('button', { text: 'Отмена' })
    cancel.onmousedown = (e) => e.preventDefault()
    cancel.onclick = () => { if (h.pending === state) h.cancelBinding() }
  }
  configureLocation() {
    const h = this.host, chapter = h.path, vault = h.app.vault
    const ancestors = folders(chapter)
    if (!ancestors.length) {
      new Notice('Для выбора каталога подклеек помести рукопись в отдельный каталог.')
      return
    }
    this.el.querySelector<HTMLTextAreaElement>('.mm-card textarea:focus')?.blur()
    const dialog = new Modal(h.app)
    dialog.titleEl.setText('Каталог подклеек')
    const form = dialog.contentEl.createEl('form', { cls: 'mm-location-form' })
    form.createEl('label', { text: 'Каталог произведения' })
    const scope = form.createEl('select', { attr: { 'aria-label': 'Каталог произведения' } })
    for (const dir of ancestors) scope.createEl('option', { text: dir, attr: { value: dir } })
    const pending = h.book.migration
    scope.value = pending?.source && ancestors.includes(pending.source) ? pending.source : locationFor(chapter, h.book.locations)?.source ?? parent(chapter)
    const current = form.createDiv({ cls: 'setting-item-description' })
    form.createEl('label', { text: 'Каталог подклеек' })
    const listId = 'mm-dirs-' + crypto.randomUUID()
    const dest = form.createEl('input', { attr: { 'aria-label': 'Каталог подклеек', list: listId, placeholder: 'Путь внутри хранилища' } })
    const options = form.createEl('datalist', { attr: { id: listId } })
    for (const dir of vault.getAllLoadedFiles().filter((f) => f instanceof TFolder && !f.isRoot()).map((f) => f.path).sort(order.compare)) {
      options.createEl('option', { attr: { value: dir } })
    }
    form.createDiv({ cls: 'setting-item-description', text: 'Подклейки этого произведения будут автоматически перенесены. Запчасти и другие произведения останутся на месте.' })
    const message = form.createDiv({ cls: 'setting-item-description', attr: { role: 'status' } })
    const buttons = form.createDiv('modal-button-container')
    const reset = buttons.createEl('button', { text: 'Стандартный путь', attr: { type: 'button' } })
    const cancel = buttons.createEl('button', { text: 'Отмена', attr: { type: 'button' } })
    const save = buttons.createEl('button', { text: 'Применить', cls: 'mod-cta', attr: { type: 'submit' } })
    const changed = () => {
      current.setText('Сейчас: ' + directory(scope.value, true, false, h.book.locations))
      dest.value = h.book.locations.find((l) => l.source === scope.value)?.target ?? scope.value + '/Подклейки'
      reset.disabled = !h.book.locations.some((l) => l.source === scope.value)
      if (pending) {
        scope.disabled = dest.disabled = reset.disabled = true
        if (scope.value !== pending.source) {
          message.setText('Открой произведение «' + pending.source + '», чтобы завершить перенос.')
          save.disabled = true
        } else {
          dest.value = pending.target ?? directory(scope.value, true, false, h.book.locations)
          save.setText('Продолжить перенос')
        }
      }
    }
    changed()
    scope.onchange = changed
    cancel.onclick = () => dialog.close()
    const apply = async (target: string | null) => {
      if (h.path !== chapter || h.panel !== this || !(vault.getAbstractFileByPath(scope.value) instanceof TFolder)) {
        message.setText('Рукопись изменилась. Открой настройку заново.')
        return
      }
      const source = scope.value
      scope.disabled = dest.disabled = reset.disabled = cancel.disabled = save.disabled = true
      message.setText('Перенос подклеек…')
      try {
        if (target !== null) {
          target = catalog(target)
          const existing = vault.getAbstractFileByPath(target)
          if (existing && !(existing instanceof TFolder)) throw Error('Путь занят файлом: «' + target + '».')
          // A destination must not swallow a chapter, even when it has no annotations.
          if (vault.getMarkdownFiles().some((f) => under(f.path, target!) && !h.isRecord(f.path)))
            throw Error('В выбранном каталоге есть обычные заметки. Выбери отдельный каталог для подклеек.')
        }
        await h.book.changeLocation(source, target)
        dialog.close()
        new Notice('Каталог подклеек обновлён.')
        h.panel?.render()
        h.syncSources(true)
      } catch (e) {
        message.setText(e instanceof Error ? e.message : String(e))
        cancel.disabled = false
        save.disabled = false
        if (h.book.migration) {
          save.setText('Продолжить перенос')
        } else {
          scope.disabled = dest.disabled = false
          reset.disabled = !h.book.locations.some((l) => l.source === source)
        }
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      void apply(h.book.migration ? h.book.migration.target : dest.value)
    }
    reset.onclick = () => void apply(null)
    dialog.open()
    dest.focus()
  }
  addFolder() {
    const h = this.host,
      dir = this.folder
    const dialog = new Modal(h.app)
    dialog.titleEl.setText('Подклейка к папке «' + leaf(dir) + '»')
    const form = dialog.contentEl.createEl('form')
    const input = form.createEl('input', {
      cls: 'mm-name',
      attr: { placeholder: 'Название (необязательно)', maxlength: '60' },
    })
    const buttons = form.createDiv('modal-button-container')
    buttons.createEl('button', { text: 'Отмена', attr: { type: 'button' } }).onclick = () =>
      dialog.close()
    buttons.createEl('button', { text: 'Добавить', cls: 'mod-cta', attr: { type: 'submit' } })
    form.onsubmit = (e) => {
      e.preventDefault()
      dialog.close()
      if (
        h.panel !== this ||
        this.folder !== dir ||
        !(h.app.vault.getAbstractFileByPath(dir) instanceof TFolder)
      )
        return
      const c = h.book.addFolder(dir, input.value)
      h.choose(c)
      this.render()
      this.edit(c)
    }
    dialog.open()
    input.focus()
  }
  primary(c: Card) {
    const current =
      this.host.highlights.get(c) ?? (this.host.selected === c ? this.host.origin : undefined)
    if (current && current.path === this.host.path && !current.lost && c.places.includes(current))
      return current
    return c.places
      .filter((p) => p.path === this.host.path)
      .sort((a, b) => Number(!!a.lost) - Number(!!b.lost) || comparePlaces(a, b))[0]
  }
  render() {
    const h = this.host
    this.el.toggleClass('mm-compact', h.compact)
    this.rail.hidden = !h.compact
    this.setWidth()
    if (h.compact) {
      this.layout()
      return
    }
    const local = h.book.here(h.path).filter((c) => !h.removing.has(c))
    const part =
      folders(h.path).length >= 2
        ? h.book.inFolder(parent(h.path)).filter((c) => !h.removing.has(c))
        : []
    const groups = {
      Подклейки: local.filter((c) => c.kind === 'Подклейки'),
      Запчасти: local.filter((c) => c.kind === 'Запчасти'),
      Часть: part,
    }
    const cards = groups[h.kind]
    const separate = h.kind === 'Часть' || (!cards.length && h.kind === 'Запчасти')
    const owner = separate ? this.controls : this.el
    if (this.list.parentElement !== owner) owner.append(this.list)
    this.controls.toggleClass('mm-static-list', separate)
    this.list.toggleClass('mm-part', !!this.folder)
    this.el.toggleClass('mm-chapter', h.kind !== 'Часть')
    this.captureTools.hidden = h.kind === 'Часть' || !!h.pending
    this.captureTools.toggleClass('mm-capture-spares', h.kind === 'Запчасти')
    this.spareTools.hidden = true
    this.plus.hidden = false
    this.partPlus.hidden = !this.folder
    for (const [k, b] of this.tabs) {
      const label = tabsLabels[k] + ' (' + groups[k].length + ')'
      if (b.textContent !== label) b.setText(label)
      b.toggleClass('is-active', h.kind === k)
      b.setAttribute('aria-pressed', String(h.kind === k))
    }
    for (const [c, row] of this.rows)
      if (!cards.includes(c)) {
        row.destroy()
        this.rows.delete(c)
      }
    this.stage.querySelector('.mm-empty')?.remove()
    if (!cards.length && h.kind !== 'Подклейки')
      this.stage.createDiv({
        cls: 'mm-empty',
        text:
          h.kind === 'Часть'
            ? this.folder
              ? 'Нажми «+», чтобы добавить подклейку к этой части.'
              : 'У главы нет каталога части.'
            : 'Поставь курсор на слово или выдели текст и нажми «Перенести в запчасти» или «Копировать в запчасти».',
      })
    for (const c of cards) {
      let row = this.rows.get(c)
      if (!row) {
        row = new Row(this, c)
        this.rows.set(c, row)
        this.observer.observe(row.el)
      }
      row.render()
    }
    this.active()
    this.layout()
  }
  active() {
    const h = this.host
    if (h.compact) { this.layout(); return }
    for (const [c, r] of this.rows) {
      r.el.toggleClass('is-active', c === h.selected)
      r.el.toggleClass('mm-hit', h.highlights.has(c))
      r.heading()
    }
    this.prompt()
    this.related()
    this.layout()
  }
  related() {
    const h = this.host,
      c = h.selected
    this.upper.empty()
    this.upper.hidden = !h.placesOpen || !c || c.places.length < 2 || !this.rows.has(c)
    if (this.upper.hidden || !c) return
    const header = this.upper.createDiv('mm-heading')
    header.createEl('strong', { text: 'Все привязки' })
    action(header, 'Свернуть', 'chevron-up', () => {
      h.placesOpen = false
      h.preview = undefined
      this.related()
    })
    for (const p of [...c.places].sort(comparePlaces)) {
      const item = this.upper.createDiv('mm-place')
      const a = item.createDiv('mm-place-text')
      const local = p.path === h.path
      item.toggleClass('mm-origin', this.primary(c) === p)
      a.onclick = () => {
        if (local) h.jump(c, p)
        else {
          h.preview = h.preview === p ? undefined : p
          this.related()
        }
      }
      void h.describe(p, a, h.preview === p ? 'preview' : 'short')
      const tools = item.createDiv('mm-tools')
      if (!local) {
        action(tools, 'Открыть в редакторе', 'arrow-up-right', () => void h.openSource(c, p))
      }
      action(tools, 'Перепривязать', 'relink', (e) => h.startMove(c, p, e))
      action(tools, 'Убрать эту привязку', 'unlink', () => h.unlink(c, p))
    }
  }
  edit(c: Card) {
    this.rows.get(c)?.edit()
    this.reveal(c)
  }
  reveal(c: Card) {
    this.layout()
    // Cursor navigation must never move the manuscript to reveal a card.
    if (!c.folder) return
    requestAnimationFrame(() => {
      const r = this.rows.get(c)
      if (!r || !this.folder) return
      const y = r.el.offsetTop
      if (
        y < this.list.scrollTop ||
        y + r.el.offsetHeight > this.list.scrollTop + this.list.clientHeight
      )
        this.list.scrollTop = Math.max(0, y - 16)
    })
  }
  layout() {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.positionRows()
    })
  }
  private positionMarkers(top: number, base: number) {
    const h = this.host, cm = this.cm
    const anchors: Array<{ c: Card; p: Place; y: number }> = []
    const inset = this.railHeader.offsetHeight + 3
    for (const c of h.book.here(h.path)) {
      if (c.kind !== 'Подклейки' || h.removing.has(c)) continue
      for (const p of c.places) {
        if (p.path !== h.path) continue
        let y: number
        if (p.title) {
          const title = cm.scrollDOM.querySelector<HTMLElement>('.inline-title')
          y = title?.getClientRects().length ? title.getBoundingClientRect().top - top : inset
        } else {
          const at = p.lost ? p.boundary : p.from
          if (at === undefined || at < 0 || at > cm.state.doc.length) continue
          const rect = cm.coordsAtPos(at)
          y = rect ? (rect.top + rect.bottom) / 2 - top - 8 : base + cm.lineBlockAt(at).top
        }
        if (Number.isFinite(y)) anchors.push({ c, p, y: Math.max(inset, y) })
      }
    }
    anchors.sort((a, b) => a.y - b.y || comparePlaces(a.p, b.p))
    // At the same line (or where the marks would overlap), show one icon
    // and the number of bindings. Expanding reveals all corresponding notes.
    const groups: typeof anchors[] = []
    for (const a of anchors) {
      const prev = groups.at(-1)
      if (prev && a.y - prev[0].y < 18) prev.push(a)
      else groups.push([a])
    }
    const keys = new Set<string>()
    for (const group of groups) {
      const key = group.map(({ p }) => p.id).join('|')
      keys.add(key)
      let b = this.markerButtons.get(key)
      const label = group.map(({ p }) => (p.lost ? 'Нужна перепривязка: ' : '') + shortQuote(p)).join('\n')
      if (!b) {
        b = action(this.railMarkers, label, 'message-square', () => {})
        b.onmousedown = (e) => e.preventDefault()
        b.addClass('mm-rail-marker')
        if (group.length > 1) b.createSpan({ text: String(group.length), cls: 'mm-rail-count' })
        this.markerButtons.set(key, b)
      }
      // Recovery can replace a Place object without changing its ID.
      b.onclick = (event) => {
        event.stopPropagation()
        if (!h.current() || h.panel !== this || !h.compact) return
        const { c, p } = group[0]
        if (!h.book.cards.includes(c) || !c.places.includes(p) || p.path !== h.path) return
        h.kind = 'Подклейки'
        if (group.length === 1) h.choose(c, p)
        h.setCompact(false)
        if (group.length === 1) h.panel?.reveal(c)
      }
      b.title = label
      b.setAttribute('aria-label', label)
      b.style.top = group[0].y + 'px'
      b.toggleClass('mm-rail-hit', group.some(({ c }) => h.highlights.has(c)))
      b.toggleClass('mm-rail-lost', group.some(({ p }) => p.lost))
    }
    for (const [key, b] of this.markerButtons)
      if (!keys.has(key)) {
        b.remove()
        this.markerButtons.delete(key)
      }
  }
  private positionRows() {
    if (!this.el.isConnected) return
    this.setWidth()
    const cm = this.cm,
      scroller = cm.scrollDOM
    const viewport = scroller.clientHeight
    this.el.style.setProperty('--mm-viewport', viewport + 'px')
    const style = getComputedStyle(scroller)
    this.controls.style.top = this.railHeader.style.top = -(parseFloat(style.paddingTop) || 0) + 'px'
    const contentHeight = cm.contentHeight
    const top = this.el.getBoundingClientRect().top
    const base = cm.documentTop - top
    const height = Math.max(viewport, base + contentHeight + (parseFloat(style.paddingBottom) || 0))
    if (this.host.compact) {
      this.positionMarkers(top, base)
      this.setHeight(height)
      return
    }
    const host = this.host
    const range = cm.state.selection.main
    const rect = host.kind !== 'Часть' && !host.pending && host.current()
      ? cm.coordsAtPos(range.head, range.empty || range.head !== range.to ? 1 : -1)
      : null
    this.captureTools.hidden = !rect
    this.captureTools.toggleClass('mm-capture-spares', host.kind === 'Запчасти')
    const selected = !!host.spareRange()
    this.spareTools.hidden = !rect || (host.kind === 'Запчасти' && !selected)
    for (const button of this.spareTools.querySelectorAll<HTMLButtonElement>('button')) button.disabled = !selected
    if (rect) {
      const y = (rect.top + rect.bottom) / 2 - top
      this.captureTools.style.top = y + 'px'
    }
    if (this.list.parentElement === this.controls) {
      this.setHeight(height)
      this.stage.style.height = ''
      return
    }
    const inset = (this.controls.firstElementChild as HTMLElement).offsetHeight + 6
    const width = Math.max(1, this.stage.clientWidth - 18)
    const items = Array.from(this.rows, ([c, row]) => {
      const p = this.primary(c)
      let y = Infinity
      let line: number | null = null
      const at = p?.lost ? p.boundary : p?.from
      if (p && at !== undefined && at <= cm.state.doc.length) {
        if (p.title) {
          line = -1
          const inline = cm.scrollDOM.querySelector<HTMLElement>('.inline-title')
          y = inline?.getClientRects().length ? inline.getBoundingClientRect().top - top : inset
        } else {
          line = cm.state.doc.lineAt(at).number
          const rect = cm.coordsAtPos(at)
          const blockTop = base + cm.lineBlockAt(at).top
          if (rect) row.lineOffset = rect.top - top - blockTop
          y = blockTop + row.lineOffset
        }
      }
      return {
        row,
        y,
        line,
        at: line === null ? Infinity : p?.title ? -1 : (at ?? Infinity),
      }
    }).sort((a, b) => a.at - b.at)
    const rows = bands(
      items,
      width,
      Math.max(240, cm.defaultCharacterWidth * 26),
      cm.defaultLineHeight * 0.45,
    )
    // Assign widths first. Measure wrapped text at the new width before
    // positioning later rows, even during a drag or while typing.
    for (const band of rows) {
      const w = (width + 8) / band.columns - 8
      band.items.forEach(({ row }, i) => {
        row.el.style.left = 9 + i * (w + 8) + 'px'
        if (row.el.style.width !== w + 'px') {
          row.el.style.width = w + 'px'
          row.sizeInput()
        }
      })
    }
    const sizes = rows.map((b) => b.items.map((item) => item.row.measure()))
    // Positions are relative to the document, never the moving viewport.
    // All wrapped rows at one anchor compete for the same vertical space.
    let end = inset
    for (let i = 0; i < rows.length; ) {
      const first = rows[i].items[0]
      let next = i + 1
      while (
        next < rows.length &&
        rows[next].items[0].line === first.line &&
        Math.abs(rows[next].items[0].y - first.y) <= cm.defaultLineHeight * 0.45
      )
        next++
      end = Math.max(end, Number.isFinite(first.y) ? first.y : inset)
      const room = Math.min(
        viewport - inset,
        Math.min(height, rows[next]?.items[0].y ?? Infinity) - end,
      )
      const limits = previews(sizes.slice(i, next), room)
      const start = i
      for (; i < next; i++) {
        let tallest = 0
        rows[i].items.forEach(({ row }, j) => {
          row.el.style.top = end + 'px'
          const shown = row.preview(limits[i - start][j])
          const size = sizes[i][j]
          tallest = Math.max(tallest, shown === 1 ? size.one : shown === 2 ? size.two : size.full)
        })
        end += tallest + rowGap
      }
    }
    this.setHeight(Math.max(height, end))
  }
}

class Row {
  panel: Panel
  c: Card
  el: HTMLElement
  title: HTMLElement
  badge?: HTMLElement
  body: HTMLElement
  warning: HTMLElement
  rebind?: HTMLButtonElement
  other?: HTMLButtonElement
  count?: HTMLElement
  expand?: HTMLButtonElement
  open = false
  lineOffset = 0
  input?: HTMLTextAreaElement
  component?: Component
  last?: string
  constructor(panel: Panel, c: Card) {
    this.panel = panel
    this.c = c
    const h = panel.host
    this.el = panel.stage.createDiv('mm-card')
    const head = this.el.createDiv('mm-heading')
    if (c.kind === 'Запчасти') {
      this.badge = head.createSpan({ cls: 'mm-spare-mode', attr: { role: 'img' } })
      this.badge.onmousedown = (e) => e.preventDefault()
      this.badge.onclick = (e) => e.stopPropagation()
    }
    this.title = head.createDiv('mm-title')
    if (c.folder) {
      const collapsed = h.book.inFolder(c.home).length > 1
      this.el.addClass('mm-folder-card')
      this.el.toggleClass('mm-collapsed', collapsed)
      this.expand = action(
        this.el,
        'Развернуть или свернуть',
        collapsed ? 'chevron-right' : 'chevron-down',
        () => this.collapse(!this.el.hasClass('mm-collapsed')),
      )
      this.expand.setAttribute('aria-expanded', String(!collapsed))
      this.title.onclick = () => this.expand?.click()
    } else {
      this.expand = action(this.el, 'Развернуть подклейку', 'chevron-right', () => {
        this.open = !this.open
        h.choose(c, panel.primary(c))
        panel.layout()
      })
      this.expand.hidden = true
      this.title.onclick = (e) => {
        e.stopPropagation()
        const p = panel.primary(c)
        if (p && !p.lost) h.jump(c, p)
        else h.choose(c, p)
      }
      if (c.kind !== 'Запчасти') {
        this.other = action(head, 'Все привязки', 'list-tree', () => {
          if (c.places.length < 2) return
          const open = h.selected !== c || !h.placesOpen
          h.choose(c, panel.primary(c))
          h.placesOpen = open
          panel.related()
        })
        this.count = this.other.createSpan('mm-count')
        const addLink = action(head, 'Добавить привязку', 'link-add', (e) =>
          h.startMove(c, undefined, e),
        )
        this.rebind = action(head, 'Перепривязать', 'relink', (e) =>
          h.startMove(c, panel.primary(c), e),
        )
        addLink.onmousedown = this.rebind.onmousedown = (e) => e.preventDefault()
      }
    }
    this.expand.addClass('mm-expand')
    action(head, 'Открыть в соседней панели', 'columns-2', () => void this.openNote(true))
    action(head, 'Открыть отдельной вкладкой', 'external-link', () => void this.openNote(false))
    action(head, c.kind === 'Запчасти' ? 'Удалить запчасть' : 'Удалить подклейку', 'trash-2', () =>
      h.removeCard(c),
    )
    this.warning = this.el.createDiv('mm-warning')
    this.body = this.el.createDiv('mm-body')
    this.body.addEventListener(
      'click',
      (e) => {
        const a = (e.target as HTMLElement).closest('a.internal-link')
        const target = a?.getAttribute('data-href')
        if (target) {
          e.stopPropagation()
          e.preventDefault()
          void h.app.workspace.openLinkText(target, c.path, e.ctrlKey || e.metaKey)
        }
      },
      true,
    )
    // Focus inside the shared scroller must not reveal the old chapter caret.
    // Only guard a click in the body, never a link, title jump or wheel scroll.
    this.body.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('a,button')) return
      const cm = panel.cm,
        scroller = cm.scrollDOM
      const top = scroller.scrollTop,
        doc = cm.state.doc
      if (!top) return
      requestAnimationFrame(() => {
        if (
          h.panel === panel &&
          cm.state.doc === doc &&
          this.el.isConnected &&
          scroller.scrollTop === 0
        )
          scroller.scrollTop = top
      })
    })
    this.el.addEventListener('focusin', (e) => {
      if (e.target === this.input && (h.selected !== c || !h.highlights.has(c)))
        h.choose(c, panel.primary(c))
    })
    this.el.onclick = (e) => {
      if ((e.target as HTMLElement).closest('button')) return
      if (h.selected !== c || (!c.folder && !h.highlights.has(c))) h.choose(c, panel.primary(c))
      if ((e.target as HTMLElement).closest('a,button,input,textarea')) return
      if (this.body.contains(e.target as Node)) {
        const caret = this.body.ownerDocument.caretRangeFromPoint?.(e.clientX, e.clientY)
        let offset: number | undefined
        if (
          caret &&
          this.body.contains(caret.startContainer) &&
          caret.startContainer.nodeType === 3
        ) {
          const fragment = caret.startContainer.textContent ?? ''
          const start = c.text.indexOf(fragment)
          if (start >= 0 && start === c.text.lastIndexOf(fragment))
            offset = start + caret.startOffset
        }
        this.edit(offset)
      }
    }
  }
  private async openNote(side: boolean) {
    const { panel, c } = this,
      h = panel.host,
      view = h.view
    if (!view || h.panel !== panel) return
    this.input?.blur()
    try {
      await h.book.save(c)
      if (
        h.panel !== panel ||
        h.view !== view ||
        h.removing.has(c) ||
        !h.book.cards.includes(c) ||
        c.problem
      )
        return
      if (c.base === null) return new Notice('Сначала напиши текст карточки.')
      const file = h.file(c.path)
      const ws = h.app.workspace
      const target = side ? ws.createLeafBySplit(view.leaf, 'vertical') : ws.getLeaf('tab')
      await target.openFile(file, { active: true })
    } catch {
      new Notice('Не удалось открыть карточку.')
    }
  }
  measure() {
    // Overflow remains measurable even when only the first lines are visible.
    const chrome = this.el.offsetHeight - this.body.offsetHeight
    const full = chrome + Math.max(this.body.offsetHeight, this.body.scrollHeight)
    const style = getComputedStyle(this.body)
    const line = parseFloat(style.lineHeight) || 20
    const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
    const cap = (n: number) => {
      const clipped = chrome + Math.round(line * n + pad)
      return this.input || clipped >= full - 1 ? full : clipped
    }
    return { full, two: cap(2), one: cap(1) }
  }
  preview(lines: number) {
    const button = this.expand!
    if (!lines && !this.input) this.open = false
    const visible = this.open ? 0 : lines
    button.hidden = !lines
    if (lines && button.getAttribute('aria-expanded') !== String(this.open)) {
      button.setAttribute('aria-expanded', String(this.open))
      button.title = this.open ? 'Свернуть подклейку' : 'Развернуть подклейку'
      button.setAttribute('aria-label', button.title)
      setIcon(button, this.open ? 'chevron-down' : 'chevron-right')
    }
    this.body.style.maxHeight = visible ? 'calc(' + visible + 'lh + 8px)' : ''
    this.body.toggleClass('mm-preview', !!visible)
    return visible
  }
  collapse(value: boolean) {
    this.el.toggleClass('mm-collapsed', value)
    if (this.expand) {
      setIcon(this.expand, value ? 'chevron-right' : 'chevron-down')
      this.expand.setAttribute('aria-expanded', String(!value))
    }
    this.panel.layout()
  }
  heading() {
    const { c, panel } = this
    const p = panel.primary(c)
    if (this.badge) {
      // Legacy versions recorded a point for cuts and a range for copies.
      // Prefer the original trace over a subsequently moved anchor.
      const source = c.places.length === 1 ? c.places[0] : undefined
      const origin =
        source && !source.title
          ? (panel.host.recovery.memory.anchors[source.id]?.original ?? source)
          : undefined
      let mode = c.spareMode ?? (source?.title ? 'cut' : undefined)
      if (!mode && origin) {
        if (origin.from === origin.to && origin.quote === '') mode = 'cut'
        else if (origin.to > origin.from && origin.quote) mode = 'copy'
      }
      this.badge.hidden = !mode
      if (mode && this.badge.dataset.mode !== mode) {
        this.badge.dataset.mode = mode
        this.badge.empty()
        drawIcon(this.badge, mode === 'cut' ? 'extract' : 'copy')
        setTooltip(this.badge, mode === 'cut' ? 'Вырезано' : 'Скопировано', { placement: 'top' })
      }
    }
    this.title.setText(c.folder ? stem(c.path) : p ? shortQuote(p) : 'Без привязки')
    this.title.title = this.title.getText()
    if (this.other && this.count) {
      this.other.disabled = c.places.length < 2
      this.count.setText(String(c.places.length))
    }
    if (this.rebind) this.rebind.hidden = !p
  }
  render() {
    const { c, panel } = this,
      h = panel.host
    this.heading()
    this.warning.empty()
    const local = c.places.filter((p) => p.path === h.path).sort(comparePlaces)
    for (const [i, p] of local.entries()) {
      if (!p.lost) continue
      const box = this.warning.createDiv()
      const reason = p.removed ? 'Фрагмент удалён, связь сохранена' : 'Нужна перепривязка'
      box.createDiv({ text: reason + ' · ' + (i + 1) + ' · «' + shortQuote(p) + '»' })
      action(box, 'Перепривязать', 'relink', (e) => h.startMove(c, p, e))
    }
    if (c.problem) {
      this.warning.createDiv({ text: c.problem })
      const b = this.warning.createEl('button', { text: 'Загрузить из файла' })
      b.onclick = async (e) => {
        e.stopPropagation()
        try {
          c.text = c.base = await h.book.io.read(c.path)
          delete c.problem
          this.render()
        } catch {
          new Notice('Файл недоступен.')
        }
      }
    }
    if (this.input || this.last === c.text) return
    if (c.problem && !c.text) {
      this.body.empty()
      return
    }
    this.last = c.text
    this.component?.unload()
    this.body.empty()
    if (!c.text) {
      this.body.setText('Напиши подклейку…')
      return
    }
    this.component = new Component()
    this.component.load()
    const target = this.body.createDiv('markdown-rendered')
    void MarkdownRenderer.render(h.app, c.text, target, c.path, this.component)
  }
  edit(offset?: number) {
    if (this.c.problem) return
    const { panel, c } = this,
      h = panel.host
    if (h.selected !== c || !h.highlights.has(c)) h.choose(c, panel.primary(c))
    if (this.input) return
    if (c.folder) {
      this.collapse(false)
      this.expand!.hidden = true
    } else {
      this.body.style.maxHeight = ''
      this.body.removeClass('mm-preview')
    }
    this.component?.unload()
    this.body.empty()
    this.last = undefined
    c.editing = true
    const input = (this.input = this.body.createEl('textarea', {
      attr: { rows: '1', placeholder: 'Напиши подклейку…' },
    }))
    input.value = c.text
    input.oninput = () => {
      const value = c.text.includes('\r\n') ? input.value.replace(/\n/g, '\r\n') : input.value
      h.book.edit(c, value)
      this.sizeInput()
      panel.layout()
    }
    input.onblur = () => {
      c.editing = false
      this.input = undefined
      if (c.folder) this.expand!.hidden = false
      h.book.save(c)
      if (!c.text.trim() && c.base === null && !c.problem)
        queueMicrotask(() => {
          if (!c.editing && h.book.discardEmpty(c)) {
            if (h.selected === c) h.choose()
            h.panel?.render()
          }
        })
      this.render()
      panel.layout()
    }
    input.focus({ preventScroll: true })
    if (offset != null) input.setSelectionRange(offset, offset)
    this.sizeInput()
    panel.layout()
  }
  sizeInput() {
    if (!this.input) return
    this.input.style.height = 'auto'
    this.input.style.height = this.input.scrollHeight + 2 + 'px'
  }
  destroy() {
    this.component?.unload()
    this.c.editing = false
    this.panel.observer.unobserve(this.el)
    this.el.remove()
  }
}
