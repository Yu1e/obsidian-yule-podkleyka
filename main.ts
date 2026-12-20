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
} from 'obsidian'
import {
  EditorView,
  Decoration,
  ViewPlugin,
  type ViewUpdate,
  type DecorationSet,
} from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { follow, place, titlePlace, resolve, stamp, wordRanges, type Place } from './anchors.ts'
import { bands } from './layout.ts'
import { Notebook, type Card, type Kind } from './store.ts'

import { folders, leaf, parent, renamed, ROOT, stem, SUFFIX, under } from './mirror.ts'

type Tab = Kind | 'Часть'
const tabsLabels = {
  Подклейки: 'Подклейки главы',
  Запчасти: 'Запчасти',
  Часть: 'Подклейки всей части',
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
const cmOf = (v: MarkdownView) => (v.editor as unknown as { cm: EditorView }).cm
const norm = (s: string) => s.replace(/\r\n?/g, '\n')
function action(parent: HTMLElement, label: string, icon: string, fn: () => void) {
  const b = parent.createEl('button', {
    cls: 'clickable-icon',
    attr: { 'aria-label': label, title: label },
  })
  setIcon(b, icon)
  b.onclick = (e) => {
    e.stopPropagation()
    fn()
  }
  return b
}
export default class Margins extends Plugin {
  book!: Notebook
  view?: MarkdownView
  path = ''
  shown = false
  selected?: Card
  origin?: Place
  kind: Tab = 'Подклейки'
  // Only an explicit card action changes the target of the link command.
  highlights = new Map<Card, Place>()
  private navigating = false
  pending?: { card: Card; old?: Place; candidate?: Place }
  private pointerStarted = false
  private pointerDown = () => {
    this.pointerStarted = true
  }
  private pointerUp = () => {
    if (!this.pointerStarted) return
    this.pointerStarted = false
    const cm = this.cm
    requestAnimationFrame(() => {
      if (cm && this.cm === cm && this.panel && cm.hasFocus) this.cursor(cm, true)
    })
  }
  panel?: Panel
  width = 320
  placesOpen = false
  preview?: Place
  frame = 0
  private titleFocus?: HTMLElement
  private trackFocus = (e: FocusEvent) => {
    const target = e.target as HTMLElement
    if (target.matches('.inline-title, .view-header-title')) this.titleFocus = target
    else if (target.closest('.cm-content')) this.titleFocus = undefined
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
  async onload() {
    const vault = this.app.vault,
      ws = this.app.workspace
    const data = await this.loadData()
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
        index: (rows) => this.saveData({ rows, width: this.width, managed: [...managed] }),
      },
      (message) => {
        new Notice(message, 8000)
        this.panel?.render()
      },
    )
    await this.book.load(data?.rows ?? [])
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
              host.cursor(u.view, false)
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
            if (u.view === host.cm && (u.docChanged || u.geometryChanged || u.viewportChanged))
              host.panel?.layout()
          }
        },
        { decorations: (p) => p.decorations },
      ),
    )
    this.registerEvent(ws.on('active-leaf-change', () => this.switchView()))
    this.registerEvent(
      ws.on('file-open', () => {
        this.switchView()
        // A new leaf can announce its path before CodeMirror loads its contents.
        if (this.view && this.cm) {
          this.resolvePlaces()
          this.panel?.render()
          this.repaint()
        }
      }),
    )
    this.registerEvent(ws.on('layout-change', () => this.switchView()))
    ws.onLayoutReady(() => this.switchView())
    this.registerEvent(
      vault.on('modify', (f) => {
        const c = this.book.cards.find((c) => c.path === f.path)
        if (c) this.book.refresh(c).then(() => this.panel?.render())
      }),
    )
    this.registerEvent(
      vault.on('rename', (f, old) => {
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
        this.book.deleted(f.path)
        managed.delete(f.path)
        if (this.pending && under(this.path, f.path)) this.pending = undefined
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
          if (!v?.file || v.getMode() !== 'source' || this.isRecord(v.file.path)) return false
          if (!checking) {
            this.attach(v)
            fn()
          }
          return true
        },
      })
    }
    command('add', 'Добавить подклейку', () => this.add())
    command('toggle', 'Показать или скрыть панель', () => this.toggle())
    command('link', 'Связать с активной подклейкой', () => this.link())
    command('cut', 'Снять в запчасти', () => this.spare(true))
    command('copy', 'Сохранить в запчасти перед правкой', () => this.spare(false))
  }
  isRecord(path: string) {
    return (
      path.split('/')[0].endsWith(SUFFIX) ||
      path.startsWith(ROOT + '/') ||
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
      const open = this.app.workspace
        .getLeavesOfType('markdown')
        .map((leaf) => leaf.view)
        .find(
          (v): v is MarkdownView =>
            v instanceof MarkdownView && v.file === f && v.getMode() === 'source',
        )
      const doc = norm(open ? open.editor.getValue() : await this.app.vault.cachedRead(f))
      if (!box.parentElement) return
      const q = { ...p }
      if (!resolve(q, doc)) {
        box.createDiv({
          text:
            (p.removed ? 'Привязанный текст удалён' : 'Нужна перепривязка') + ' · ' + shortQuote(p),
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
      const n = mode === 'source' ? 320 : mode === 'preview' ? 450 : 42
      const limit = mode === 'source' ? 240 : mode === 'preview' ? Infinity : 90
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
      this.resolvePlaces()
      this.panel?.reset()
      this.kind = card.kind
      this.choose(card, p)
      this.show()
      if (p.lost) new Notice('Место не найдено. Нажми «Перепривязать», затем укажи место.')
      else this.jump(card, p)
      this.panel?.reveal(card)
    } catch {
      new Notice('Не удалось открыть главу «' + p.path + '».')
    }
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
    if (this.view === v && this.path === path && (!this.panel || this.panel.el.isConnected)) return
    const old = this.cm
    this.unwatch()
    this.highlights.clear()
    this.pending = undefined
    this.placesOpen = false
    this.detachTitle()
    this.panel?.destroy()
    this.panel = undefined
    this.book.flush()
    this.view = v
    v?.containerEl.addEventListener('focusin', this.trackFocus)
    this.path = path
    this.cm?.contentDOM.addEventListener('pointerdown', this.pointerDown)
    this.cm?.contentDOM.addEventListener('pointerup', this.pointerUp)
    this.preview = undefined
    if (this.selected && !this.book.cards.includes(this.selected)) this.selected = undefined
    this.origin = this.selected?.places
      .filter((p) => p.path === path && !p.lost)
      .sort(comparePlaces)[0]
    if (old && old !== this.cm) this.repaint(old)
    if (!v) return
    this.resolvePlaces()
    if (this.shown) this.show()
  }
  unwatch() {
    this.pointerStarted = false
    this.cm?.contentDOM.removeEventListener('pointerdown', this.pointerDown)
    this.cm?.contentDOM.removeEventListener('pointerup', this.pointerUp)
  }
  resolvePlaces() {
    const doc = this.cm!.state.doc.toString()
    const places = this.here()
    if (places.length) {
      const sig = stamp(doc)
      for (const p of places) resolve(p, doc, sig)
      this.book.schedule()
    }
  }
  here() {
    return this.book.here(this.path).flatMap((c) => c.places.filter((p) => p.path === this.path))
  }
  changed(u: ViewUpdate) {
    if (
      u.view !== this.cm ||
      !this.path ||
      this.view?.file?.path !== this.path ||
      u.state.field(editorInfoField, false)?.file?.path !== this.path
    )
      return
    if (this.pending) {
      this.pending.candidate = undefined
      this.panel?.prompt()
    }
    const places = this.here().filter((p) => !p.title)
    if (!places.length) return
    const before = u.startState.doc.toString(),
      after = u.state.doc.toString()
    if (before === after) return
    // A view can be reused for a different file while its document is loading.
    if (u.startState.field(editorInfoField, false)?.file?.path !== this.path) {
      this.resolvePlaces()
      return
    }
    follow(places, before, after, u.changes)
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
  cursor(cm: EditorView, pointer: boolean) {
    if (
      !this.panel ||
      this.navigating ||
      this.cm !== cm ||
      cm.state.field(editorInfoField, false)?.file?.path !== this.path
    )
      return
    const { head, empty, from, to } = cm.state.selection.main
    if (this.pending) {
      if (pointer || !empty) {
        this.pending.candidate = place(this.path, cm.state.doc.toString(), from, to)
        this.panel.prompt()
      } else {
        this.pending.candidate = undefined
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
      if (panel !== this.panel) return
      if (hits.size && ![...hits.keys()].some((c) => panel.rows.has(c))) {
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
    if (
      !this.panel ||
      cm !== this.cm ||
      !this.highlights.size ||
      !(cm.state.field(editorLivePreviewField, false) ?? cm.dom.closest('.is-live-preview'))
    )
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
      pos =
        cm.posAtCoords({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) ??
        cm.viewport.from
      y = cm.coordsAtPos(pos)?.top
    }
    const target = y,
      doc = cm.state.doc,
      selection = cm.state.selection
    return () => {
      if (target == null) return
      let passes = 3
      const adjust = () => {
        if (
          this.cm !== cm ||
          cm.state.doc !== doc ||
          !cm.state.selection.eq(selection) ||
          !cm.dom.isConnected
        )
          return
        const rect = cm.coordsAtPos(pos)
        if (rect && Math.abs(rect.top - target) > 1) cm.scrollDOM.scrollTop += rect.top - target
        if (--passes) requestAnimationFrame(adjust)
      }
      requestAnimationFrame(adjust)
    }
  }
  show() {
    this.shown = true
    if (!this.panel) {
      const restore = this.rememberViewport()
      this.panel = new Panel(this, this.view!, this.cm!)
      restore()
    }
    this.panel.render()
    this.repaint()
  }
  toggle() {
    if (!this.shown) {
      this.show()
      return
    }
    const cm = this.cm!,
      restore = this.rememberViewport()
    this.shown = false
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
    this.pending = undefined
    this.selected = c
    this.highlights.clear()
    this.origin =
      p ?? c?.places.filter((a) => a.path === this.path && !a.lost).sort(comparePlaces)[0]
    if (c && this.origin && !this.origin.lost) this.highlights.set(c, this.origin)
    this.preview = undefined
    this.panel?.active()
    this.repaint()
  }
  add() {
    const p = this.selection()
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
    if (c.folder || c.archived) return new Notice('Выбери подклейку к главе.')
    if (this.pending) return
    const p = this.selection()
    c.places.push(p)
    this.book.sync()
    this.syncSources(true)
    this.kind = c.kind
    this.panel?.reset()
    this.choose(c, p)
    this.show()
    this.panel?.reveal(c)
  }
  startMove(card: Card, old?: Place) {
    if (old && (old.path !== this.path || !card.places.includes(old))) return
    this.choose(card, this.panel?.primary(card))
    this.pointerStarted = false
    this.pending = { card, old }
    this.panel?.prompt()
    this.panel?.reveal(card)
  }
  confirmMove() {
    const state = this.pending
    if (!state?.candidate || !this.cm) return
    const { card, old, candidate } = state
    if (
      candidate.path !== this.path ||
      !this.book.cards.includes(card) ||
      candidate.stamp !== stamp(this.cm.state.doc.toString())
    )
      return
    if (old) {
      const index = card.places.indexOf(old)
      if (index < 0) return
      card.places[index] = candidate
    } else card.places.push(candidate)
    this.choose(card, candidate)
    void this.book.sync()
    this.syncSources(true)
    this.panel?.render()
    this.jump(card, candidate)
    this.panel?.reveal(card)
    requestAnimationFrame(() => {
      if (this.selected === card) this.panel?.reveal(card)
    })
  }
  confirmRemoval(c: Card) {
    if (!this.book.cards.includes(c) || c.kind !== 'Подклейки') return
    const dialog = new Modal(this.app)
    dialog.titleEl.setText('Удалить подклейку?')
    const body = dialog.contentEl
    body.createEl('p', { text: c.text.slice(0, 120) + (c.text.length > 120 ? '…' : '') })
    body.createEl('p', {
      text:
        'Файл попадёт в корзину Обсидиана. Подклейка исчезнет из всех глав. Привязок к удалению — ' +
        c.places.length +
        '. Текст глав сохранится.',
    })
    const actions = body.createDiv('modal-button-container')
    const cancel = actions.createEl('button', { text: 'Отмена' })
    cancel.onclick = () => dialog.close()
    const remove = actions.createEl('button', { cls: 'mod-warning', text: 'В корзину' })
    remove.onclick = async () => {
      remove.disabled = true
      dialog.close()
      try {
        await this.book.remove(c)
      } catch {
        // Notebook.enqueue reports the reason via Notice.
      }
      if (!this.book.cards.includes(c)) {
        if (this.selected === c) this.choose()
        this.syncSources(true)
        this.panel?.render()
      }
    }
    dialog.open()
    cancel.focus()
  }
  updateHome(c: Card) {
    if (c.places.some((p) => p.path === c.home)) return
    c.home = c.places[0]?.path ?? this.path
    this.book.relocate([c])
  }
  unlink(c: Card, p: Place) {
    c.places = c.places.filter((q) => q !== p)
    this.updateHome(c)
    this.choose(c)
    this.book.sync()
    this.syncSources(true)
    this.panel?.render()
  }
  jump(c: Card, p: Place) {
    if (p.lost || p.path !== this.path || !this.cm || p.to > this.cm.state.doc.length) return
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
  async spare(cut: boolean) {
    const cm = this.cm!,
      doc = cm.state.doc,
      path = this.path
    const p = this.selection(),
      { from, to } = p
    if (from === to) return new Notice('Выдели фрагмент рукописи.')
    const raw = await this.app.vault.read(this.file(path)).catch(() => null)
    if (raw === null || this.cm !== cm || this.path !== path || !doc.eq(cm.state.doc))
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
        this.cm !== cm ||
        this.path !== path ||
        !cm.state.doc.eq(doc) ||
        this.view?.file?.path !== path
      )
        return new Notice('Копия сохранена. Глава изменилась, текст оставлен на месте.')
      cm.dispatch({
        changes: { from, to },
        selection: { anchor: from },
        userEvent: 'delete.selection',
      })
    }
    if (this.path === path) {
      this.kind = c.kind
      this.panel?.reset()
      this.choose(c, c.places[0])
      this.show()
      this.panel?.reveal(c)
    }
  }
  onunload() {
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
  list: HTMLElement
  stage: HTMLElement
  plus: HTMLButtonElement
  message: HTMLElement
  get folder() {
    const dirs = folders(this.host.path)
    return this.host.kind === 'Часть' && dirs.length >= 2 ? parent(this.host.path) : ''
  }
  tabs = new Map<Tab, HTMLButtonElement>()
  rows = new Map<Card, Row>()
  clear: HTMLElement
  raf = 0
  observer: ResizeObserver
  constructor(host: Margins, v: MarkdownView, cm: EditorView) {
    this.host = host
    this.cm = cm
    this.parent = v.contentEl
    this.parent.addClass('mm-split')
    this.el = this.parent.createDiv('mm-panel')
    this.el.style.width = host.width + 'px'
    const handle = this.el.createDiv('mm-handle')
    handle.onpointerdown = (e) => {
      handle.setPointerCapture(e.pointerId)
      handle.onpointermove = (event) => {
        host.width = Math.max(
          235,
          Math.min(
            this.parent.clientWidth * 0.65,
            this.parent.getBoundingClientRect().right - event.clientX,
          ),
        )
        this.el.style.width = host.width + 'px'
      }
      handle.onlostpointercapture = () => {
        handle.onpointermove = null
        host.book.schedule()
      }
    }
    const bar = this.el.createDiv('mm-bar')
    this.clear = action(bar, 'Снять выбор', 'circle-slash', () => host.choose())
    this.plus = action(bar, 'Добавить подклейку', 'plus', () =>
      this.folder ? this.addFolder() : host.add(),
    )
    action(bar, 'Свернуть панель', 'panel-right-close', () => host.toggle())
    this.upper = this.el.createDiv('mm-upper')
    const tabs = this.el.createDiv('mm-tabs')
    for (const k of Object.keys(tabsLabels) as Tab[]) {
      const b = tabs.createEl('button', { text: tabsLabels[k] })
      b.onclick = () => {
        if (host.kind === k) return
        this.reset()
        host.kind = k
        host.choose()
        host.book.flush()
        this.render()
      }
      this.tabs.set(k, b)
    }
    this.message = this.el.createDiv('mm-prompt')
    this.list = this.el.createDiv('mm-list')
    this.stage = this.list.createDiv('mm-stage')
    this.list.addEventListener(
      'wheel',
      (e) => {
        if (this.folder || e.target instanceof HTMLTextAreaElement) return
        if (
          (e.deltaY < 0 && this.list.scrollTop <= 0) ||
          (e.deltaY > 0 &&
            this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 1)
        ) {
          e.preventDefault()
          this.cm.scrollDOM.scrollTop += e.deltaY
        }
      },
      { passive: false },
    )
    this.list.onclick = (e) => {
      if (e.target === this.stage || e.target === this.list) host.choose()
    }
    this.observer = new ResizeObserver(() => this.layout())
    this.observer.observe(this.list)
    this.observer.observe(cm.scrollDOM)
    cm.scrollDOM.addEventListener('scroll', this.scroll, { passive: true })
  }
  private baseline = 0
  scroll = () => {
    if (this.folder) return
    this.list.scrollTop = this.baseline
    this.layout()
  }
  destroy() {
    this.cm.scrollDOM.removeEventListener('scroll', this.scroll)
    cancelAnimationFrame(this.raf)
    this.observer.disconnect()
    for (const row of this.rows.values()) row.destroy()
    this.el.remove()
    this.parent.removeClass('mm-split')
  }
  reset() {
    this.baseline = 0
    this.list.scrollTop = 0
    this.host.placesOpen = false
  }
  prompt() {
    const h = this.host
    const state = h.pending
    this.message.empty()
    this.message.hidden = !state
    if (!state) return
    const label = state.old ? shortQuote(state.old) : 'без привязки'
    const position = state.old
      ? state.card.places
          .filter((p) => p.path === h.path)
          .sort(comparePlaces)
          .indexOf(state.old) + 1
      : 0
    this.message.createDiv({
      text: 'Перепривязать ' + (position ? '№ ' + position + ' ' : '') + '«' + label + '»',
    })
    this.message.createDiv({
      text: state.candidate
        ? 'Новое место — ' + shortQuote(state.candidate)
        : 'Щёлкни в тексте или выдели фрагмент.',
    })
    const confirm = this.message.createEl('button', { text: 'Подтвердить' })
    confirm.disabled = !state.candidate
    confirm.onclick = () => h.confirmMove()
    this.message.createEl('button', { text: 'Отмена' }).onclick = () => {
      h.pending = undefined
      this.prompt()
      this.reveal(state.card)
    }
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
      .sort((a, b) => Number(a.lost) - Number(b.lost) || comparePlaces(a, b))[0]
  }
  render() {
    const h = this.host
    const cards =
      h.kind === 'Часть'
        ? this.folder
          ? h.book.inFolder(this.folder)
          : []
        : h.book.here(h.path).filter((c) => c.kind === h.kind)
    this.list.toggleClass('mm-part', !!this.folder)
    this.plus.hidden = h.kind === 'Запчасти' || (h.kind === 'Часть' && !this.folder)
    this.plus.title = this.folder ? 'Добавить подклейку ко всей части' : 'Добавить подклейку'
    this.plus.setAttribute('aria-label', this.plus.title)
    for (const [k, b] of this.tabs) {
      b.toggleClass('is-active', h.kind === k)
      b.setAttribute('aria-pressed', String(h.kind === k))
    }
    for (const [c, row] of this.rows)
      if (!cards.includes(c)) {
        row.destroy()
        this.rows.delete(c)
      }
    this.stage.querySelector('.mm-empty')?.remove()
    if (!cards.length)
      this.stage.createDiv({
        cls: 'mm-empty',
        text:
          h.kind === 'Часть'
            ? this.folder
              ? 'Нажми «+», чтобы добавить подклейку ко всей части.'
              : 'У главы нет каталога части.'
            : h.kind === 'Подклейки'
              ? 'Поставь курсор в тексте и нажми «+».'
              : 'Выдели текст и вызови команду для запчастей.',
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
    for (const [c, r] of this.rows) {
      r.el.toggleClass('is-active', c === h.selected)
      r.el.toggleClass('mm-hit', h.highlights.has(c))
      r.heading()
    }
    this.clear.hidden = !h.selected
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
    header.createEl('strong', { text: 'Другие привязки' })
    action(header, 'Свернуть', 'chevron-up', () => {
      h.placesOpen = false
      h.preview = undefined
      this.related()
    })
    for (const p of [...c.places].sort(comparePlaces)) {
      const item = this.upper.createDiv('mm-place')
      const a = item.createDiv('mm-place-text')
      const local = p.path === h.path
      item.toggleClass('mm-origin', h.highlights.get(c) === p)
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
      } else if (!p.lost) {
        action(tools, 'Перепривязать', 'move', () => h.startMove(c, p))
      }
      action(tools, 'Убрать эту привязку', 'unlink', () => h.unlink(c, p))
    }
  }
  edit(c: Card) {
    this.rows.get(c)?.edit()
    this.reveal(c)
  }
  reveal(c: Card) {
    this.layout()
    requestAnimationFrame(() => {
      const r = this.rows.get(c)
      if (!r) return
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
      if (!this.el.isConnected) return
      if (this.folder) {
        this.stage.style.height = ''
        for (const row of this.rows.values()) row.el.removeAttribute('style')
        return
      }
      const cm = this.cm,
        top = this.list.getBoundingClientRect().top
      const base = cm.documentTop - top
      const inset = top - cm.scrollDOM.getBoundingClientRect().top
      const visibleHeight = this.list.clientHeight
      const width = Math.max(1, this.stage.clientWidth - 18)
      const items = Array.from(this.rows, ([c, row]) => {
        const p = this.primary(c)
        let y = Infinity
        let line: number | null = null
        if (p && !p.lost && p.from <= cm.state.doc.length) {
          if (p.title) {
            line = -1
            const inline = cm.scrollDOM.querySelector<HTMLElement>('.inline-title')
            y = inline?.getClientRects().length
              ? inline.getBoundingClientRect().top - top
              : 6 - cm.scrollDOM.scrollTop
          } else {
            line = cm.state.doc.lineAt(p.from).number
            const rect = cm.coordsAtPos(p.from)
            y = rect ? rect.top - top : base + cm.lineBlockAt(p.from).top
          }
        }
        return {
          row,
          y,
          line,
          at: line === null ? Infinity : p?.title ? -1 : (p?.from ?? Infinity),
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
          row.el.style.width = w + 'px'
        })
      }
      const heights = rows.map((b) =>
        b.items.reduce((height, item) => Math.max(height, item.row.el.offsetHeight), 0),
      )
      // A negative CSS top would put cards out of reach of the scrollbar.
      // Translate the stage and scroll by the same amount to keep alignment.
      const delta = this.list.scrollTop - this.baseline
      const first = rows[0]?.items[0].y ?? 0
      this.baseline = Math.ceil(Math.max(0, -first))
      let end = -Infinity
      rows.forEach((band, i) => {
        let y = band.items[0].y
        if (y < 6 && y + inset >= 0) y = 6
        else if (y + inset < 0) y += inset
        // Keep above-viewport cards reachable when a place moves or the panel shrinks.
        const offset = Math.round(Math.max(end, Number.isFinite(y) ? y : 10))
        for (const { row } of band.items) row.el.style.top = offset + this.baseline + 'px'
        end = offset + heights[i] + 8
      })
      this.stage.style.height =
        this.baseline + Math.max(visibleHeight, Number.isFinite(end) ? end : 0) + 'px'
      this.list.scrollTop = this.baseline + delta
    })
  }
}

class Row {
  panel: Panel
  c: Card
  el: HTMLElement
  title: HTMLElement
  body: HTMLElement
  warning: HTMLElement
  rebind?: HTMLButtonElement
  other?: HTMLButtonElement
  count?: HTMLElement
  expand?: HTMLButtonElement
  locate?: HTMLButtonElement
  input?: HTMLTextAreaElement
  component?: Component
  last?: string
  constructor(panel: Panel, c: Card) {
    this.panel = panel
    this.c = c
    const h = panel.host
    this.el = panel.stage.createDiv('mm-card')
    const head = this.el.createDiv('mm-heading')
    this.title = head.createDiv('mm-title')
    if (c.folder) {
      this.el.addClass('mm-folder-card', 'mm-collapsed')
      this.expand = action(head, 'Развернуть или свернуть', 'chevron-right', () =>
        this.collapse(!this.el.hasClass('mm-collapsed')),
      )
      this.expand.setAttribute('aria-expanded', 'false')
      this.title.onclick = () => this.expand?.click()
      action(head, 'Открыть отдельной заметкой', 'external-link', async () => {
        try {
          await h.book.save(c)
          if (c.base !== null) await h.app.workspace.getLeaf('tab').openFile(h.file(c.path))
        } catch {
          new Notice('Не удалось открыть подклейку.')
        }
      })
    } else {
      this.locate = action(head, 'К месту в тексте', 'locate-fixed', () => {
        const p = panel.primary(c)
        if (p && !p.lost) h.jump(c, p)
        else new Notice('Нажми «Перепривязать», затем укажи место.')
      })
      this.other = action(head, 'Другие привязки', 'list-tree', () => {
        if (c.places.length < 2) return
        const open = h.selected !== c || !h.placesOpen
        h.choose(c, panel.primary(c))
        h.placesOpen = open
        panel.related()
      })
      this.count = this.other.createSpan('mm-count')
      this.rebind = action(head, 'Перепривязать', 'move', () => h.startMove(c, panel.primary(c)))
    }
    if (c.kind === 'Подклейки')
      action(head, 'Удалить подклейку', 'trash-2', () => h.confirmRemoval(c))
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
    this.el.onclick = (e) => {
      if ((e.target as HTMLElement).closest('button')) return
      h.choose(c, panel.primary(c))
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
    this.title.setText(c.folder ? stem(c.path) : p ? shortQuote(p) : 'Без привязки')
    this.title.title = this.title.getText()
    if (this.other && this.count) {
      this.other.disabled = c.places.length < 2
      this.count.setText(String(c.places.length))
    }
    if (this.locate) this.locate.disabled = !p || p.lost
    if (this.rebind) this.rebind.hidden = !!p?.lost || c.places.length > 1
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
      const reason = p.removed ? 'Привязанный текст удалён' : 'Нужна перепривязка'
      box.createDiv({ text: reason + ' · ' + (i + 1) + ' · «' + shortQuote(p) + '»' })
      const button = box.createEl('button', { text: 'Перепривязать' })
      button.onclick = (e) => {
        e.stopPropagation()
        h.startMove(c, p)
      }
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
    const { panel, c } = this,
      h = panel.host
    if (h.selected !== c) h.choose(c, panel.primary(c))
    if (this.input) return
    if (c.folder) this.collapse(false)
    this.component?.unload()
    this.body.empty()
    this.last = undefined
    c.editing = true
    const input = (this.input = this.body.createEl('textarea', {
      attr: { rows: '1', placeholder: 'Напиши подклейку…' },
    }))
    input.onfocus = () => {
      if (h.selected !== c) h.choose(c, panel.primary(c))
    }
    input.value = c.text
    const size = () => {
      input.style.height = 'auto'
      input.style.height = input.scrollHeight + 2 + 'px'
      panel.layout()
    }
    input.oninput = () => {
      const value = c.text.includes('\r\n') ? input.value.replace(/\n/g, '\r\n') : input.value
      h.book.edit(c, value)
      size()
    }
    input.onblur = () => {
      c.editing = false
      this.input = undefined
      h.book.save(c)
      if (!c.text.trim() && c.base === null && !c.problem)
        queueMicrotask(() => {
          if (!c.editing && c.base === null && !c.text.trim() && h.book.cards.includes(c)) {
            h.book.cards.splice(h.book.cards.indexOf(c), 1)
            if (h.selected === c) h.choose()
            h.panel?.render()
          }
        })
      this.render()
      panel.layout()
    }
    input.focus({ preventScroll: true })
    if (offset != null) input.setSelectionRange(offset, offset)
    size()
  }
  destroy() {
    this.component?.unload()
    this.c.editing = false
    this.panel.observer.unobserve(this.el)
    this.el.remove()
  }
}
