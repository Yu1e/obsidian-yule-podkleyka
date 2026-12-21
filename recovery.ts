import { diffArrays } from 'diff'
import { ChangeSet } from '@codemirror/state'
import {
  type Place,
  place,
  stamp,
  follow,
  resolve,
  exact,
  typography,
  changesInside,
  wordRanges,
} from './anchors.ts'
import { renamed } from './mirror.ts'

type Evidence = {
  path: string
  from: number
  to: number
  stamp: string
  quote: string
  left: string
  right: string
  unique: boolean
  partial?: boolean
  block?: string
  offset?: number
}
type Trace = { original: Evidence; last: Evidence; history: Evidence[]; erased?: Evidence }
export interface Memory {
  docs: Record<string, string>
  anchors: Record<string, Trace>
}
type Location = { from: number; to: number }
const key = (s: string) => typography(s).key
const unique = (doc: string, needle: string) =>
  !!needle && doc.indexOf(needle) >= 0 && doc.indexOf(needle) === doc.lastIndexOf(needle)
function evidence(p: Place, doc?: string): Evidence {
  const { path, from, to, stamp: s } = p
  if (doc === undefined)
    return {
      path,
      from,
      to,
      stamp: s,
      quote: p.quote,
      left: p.left,
      right: p.right,
      unique: false,
      partial: to - from > p.quote.length,
    }
  const quote = doc.slice(from, to)
  const start = from ? doc.lastIndexOf('\n', from - 1) + 1 : 0
  const end = doc.indexOf('\n', to)
  const block = doc.slice(start, end < 0 ? undefined : end)
  const scope =
    block.length >= 12 && block.length <= quote.length + 1800 && unique(doc, block)
      ? { block, offset: from - start }
      : {}
  return {
    ...scope,
    path,
    from,
    to,
    stamp: s,
    quote,
    left: doc.slice(Math.max(0, from - 420), from),
    right: doc.slice(to, to + 420),
    unique: unique(doc, quote),
  }
}
function target(e: Evidence) {
  if (e.quote) return { text: e.quote, offset: 0 }
  const text = e.left + e.right
  const range = wordRanges(text, e.left.length).find(
    (r) => r.from < e.left.length && e.left.length < r.to,
  )
  if (!range) return { text: '', offset: 0 }
  return { text: text.slice(range.from, range.to), offset: e.left.length - range.from }
}
function set(p: Place, doc: string, pos: Location, path = p.path) {
  delete p.removed
  delete p.boundary
  delete p.missing
  delete p.title
  Object.assign(p, place(path, doc, pos.from, pos.to, p.id))
}
function inBlock(e: Evidence, doc: string) {
  if (!e.block || e.offset === undefined) return
  const old = typography(e.block),
    now = typography(doc)
  if (!unique(now.key, old.key)) return
  const i = now.key.indexOf(old.key),
    a = old.edges.indexOf(e.offset),
    b = old.edges.indexOf(e.offset + e.quote.length)
  if (a >= 0 && b >= 0) return { from: now.edges[i + a], to: now.edges[i + b] }
}
// Character diffs alone can align a prefix of one word with a different word.
// Independently align Unicode words and use both boundaries of a replacement.
function words(before: string, after: string) {
  const split = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+|[ \t]+|[^\p{L}\p{M}\p{N}]/gu) ?? []
  const chunks = diffArrays(split(before), split(after), { maxEditLength: 600, timeout: 80 })
  if (!chunks) return
  let from = 0,
    to = 0,
    insert = ''
  const edits: { from: number; to: number; insert: string }[] = []
  function flush() {
    if (from !== to || insert) edits.push({ from, to, insert })
    from = to
    insert = ''
  }
  for (const chunk of chunks) {
    const str = chunk.value.join('')
    if (chunk.added) insert += str
    else if (chunk.removed) to += str.length
    else {
      flush()
      from = to += str.length
    }
  }
  flush()
  return ChangeSet.of(edits, before.length)
}
function wordBoundary(s: string, pos: number) {
  const alpha = /[\p{L}\p{M}\p{N}]/u
  return !alpha.test(s[pos - 1] ?? '') || !alpha.test(s[pos] ?? '')
}
function locate(e: Evidence, doc: string, allowBare: boolean): Location | undefined {
  if (e.partial) return
  const block = inBlock(e, doc)
  if (block) return block
  const token = target(e)
  const norm = typography(doc),
    needle = typography(token.text)
  const len = needle.key.length
  const start = needle.edges.indexOf(token.offset)
  if (start < 0) return
  const left = key(e.left.slice(0, e.left.length - token.offset))
  const right = key(e.right.slice(e.quote ? 0 : token.text.length - token.offset))
  const pos = (i: number) => ({
    from: norm.edges[i + start],
    to: norm.edges[i + (e.quote ? len : start)],
  })
  // Require a unique whole neighbourhood or a unique adjacent sentence/paragraph.
  // A single common word with a new neighbour is not evidence of a move.
  const matches = new Map<number, Location>()
  const prevSentence = left.match(/[^.!?…\n]+[.!?…]?\s*$/u)?.[0] ?? ''
  const nextSentence = right.match(/^\s*[^.!?…\n]+[.!?…]?/u)?.[0] ?? ''
  if (
    prevSentence.length >= 8 &&
    nextSentence.length >= 8 &&
    unique(norm.key, prevSentence + needle.key + nextSentence)
  ) {
    return pos(norm.key.indexOf(prevSentence + needle.key + nextSentence) + prevSentence.length)
  }
  for (const n of [180, 80, 40, 20, 10]) {
    const l = left.slice(-n),
      r = right.slice(0, n)
    const both = l + needle.key + r
    if (
      l.length + r.length >= Math.min(16, left.length + right.length) &&
      l.length + r.length &&
      unique(norm.key, both)
    )
      return pos(norm.key.indexOf(both) + l.length)
    for (const [a, b] of [
      [l, ''],
      ['', r],
    ]) {
      const part = a + needle.key + b
      if (a.length + b.length >= 16 && unique(norm.key, part)) {
        const i = norm.key.indexOf(part) + a.length
        matches.set(i, pos(i))
      }
    }
  }
  if (matches.size === 1) return [...matches.values()][0]
  if (!matches.size && allowBare && len && unique(norm.key, needle.key))
    return pos(norm.key.indexOf(needle.key))
}
// A rewrite of the selected word can be identified by the two unchanged
// boundaries. Refuse a wide gap, a duplicate context or a whole new paragraph.
function bracket(e: Evidence, doc: string): Location | undefined {
  const t = target(e)
  if (!t.text || e.partial) return
  const l = e.left.slice(0, e.left.length - t.offset).slice(-48)
  const r = e.right.slice(e.quote ? 0 : t.text.length - t.offset).slice(0, 48)
  if (l.length + r.length < 6 || (l && !unique(doc, l)) || (r && !unique(doc, r))) return
  const from = l ? doc.indexOf(l) + l.length : 0,
    to = r ? doc.indexOf(r) : doc.length
  const middle = doc.slice(from, to)
  if (
    !middle.trim() ||
    middle.length > Math.max(t.text.length * 3, 24) ||
    (!t.text.includes('\n') && middle.includes('\n'))
  )
    return
  if (!e.quote) {
    if (!/^[\p{L}\p{M}\p{N}-]+$/u.test(middle)) return
    const at = from + Math.min(t.offset, Math.max(0, middle.length - 1))
    return { from: at, to: at }
  }
  return { from, to }
}

export class Recovery {
  memory: Memory
  constructor(memory: Memory = { docs: {}, anchors: {} }) {
    this.memory = memory
  }
  get docs() {
    return this.memory.docs
  }
  remember(p: Place, doc?: string, move = false) {
    if (p.title) return
    const table = this.memory.anchors
    const item = table[p.id]
    if (!item) {
      const initial = evidence(p, doc)
      table[p.id] = { original: initial, last: initial, history: [] }
      return
    }
    if (doc === undefined || p.lost) return
    const last = item.last
    if (
      item.original.partial &&
      item.original.stamp === p.stamp &&
      item.original.from === p.from &&
      item.original.to === p.to
    ) {
      item.original = evidence(p, doc)
    }
    if (
      last.stamp === p.stamp &&
      last.path === p.path &&
      last.from === p.from &&
      last.to === p.to &&
      !last.partial &&
      !move
    )
      return
    if (move || last.path !== p.path || Math.abs(last.from - p.from) >= 24) {
      item.history.push(last)
    }
    item.last = evidence(p, doc)
    delete item.erased
  }
  manual(old: Place, p: Place, doc: string) {
    this.remember(old)
    p.id = old.id
    this.remember(p, doc, true)
  }
  rename(old: string, next: string) {
    for (const path of Object.keys(this.docs)) {
      const now = renamed(path, old, next)
      if (now !== path) {
        this.docs[now] = this.docs[path]
        delete this.docs[path]
      }
    }
  }
  observe(path: string, ps: Place[], doc: string, previous?: string, changes?: ChangeSet) {
    const before = previous ?? this.docs[path]
    const local = ps.filter((p) => p.path === path && !p.title && !p.missing)
    if (!local.length) return
    const sig = stamp(doc)
    // An old journal can contain a transient empty or unrelated chapter.
    // Exact anchors need no diff against that snapshot, even after a restart.
    const points = local.filter((p) => {
      if (!p.id) p.id = crypto.randomUUID()
      if (p.stamp !== sig) return true
      const trace = this.memory.anchors[p.id]
      const last = trace?.last
      if (
        !exact(p, doc, sig) ||
        (last &&
          !last.partial &&
          last.stamp === sig &&
          last.from === p.from &&
          last.to === p.to &&
          last.quote !== doc.slice(p.from, p.to))
      ) {
        p.lost = true
        return false
      }
      resolve(p, doc, sig)
      if (trace) delete trace.erased
      this.remember(p, doc)
      return false
    })
    if (!points.length) {
      this.docs[path] = doc
      return
    }
    const prior = before === undefined ? '' : stamp(before)
    const changed = before !== undefined && before !== doc
    const edits = changed
      ? (changes ?? ChangeSet.of({ from: 0, to: before.length, insert: doc }, before.length))
      : undefined
    let bulk = !changes
    edits?.iterChangedRanges((a, b, c, d) => {
      if (b - a > 1 && d - c > 0) bulk = true
    })
    const diff = edits && bulk ? changesInside(before!, doc, edits) : edits
    let wordDiff: ChangeSet | undefined
    let oldKey: string | undefined, newKey: string | undefined
    const saved = points.map((p) => ({ ...p }))
    for (const p of points) {
      if (before !== undefined && exact(p, before, prior)) this.remember(p, before)
      else this.remember(p)
    }
    if (edits) follow(points, before!, doc, edits)
    else for (const p of points) resolve(p, doc, sig)
    for (const [i, p] of points.entries()) {
      const old = saved[i],
        trace = this.memory.anchors[p.id]
      const was = trace.last
      let moved = false
      const direct = before !== undefined && exact(old, before, prior) && !old.lost
      const token = target(was)
      if (edits && direct && !was.partial) {
        const oldFrom = old.from - token.offset,
          oldTo = oldFrom + token.text.length
        let replaced = false,
          cut = false,
          wide = false
        edits.iterChangedRanges((a, b, c, d) => {
          if (a <= oldFrom && b >= oldTo && b > a) {
            if (c === d) cut = true
            else if (a === oldFrom && b === oldTo) replaced = true
            else wide = true
          }
        })
        if (replaced && !wide && token.text && (oldFrom > 0 || oldTo < before!.length)) {
          const start = edits.mapPos(oldFrom, -1),
            end = edits.mapPos(oldTo, 1)
          const mid = doc.slice(start, end)
          if (mid.trim() && (was.quote || /^[\p{L}\p{M}\p{N}-]+$/u.test(mid))) {
            const caret = start + Math.min(token.offset, mid.length - 1)
            set(p, doc, was.quote ? { from: start, to: end } : { from: caret, to: caret })
          }
        }
        if (wide && token.text) {
          const t = key(token.text),
            prev = (oldKey ??= key(before!)),
            now = (newKey ??= key(doc))
          if (prev !== now) {
            const single = unique(prev, t)
            const countChanged =
              !single && now.includes(t) && prev.split(t).length > now.split(t).length
            const wordAligned = wordBoundary(before!, oldFrom) && wordBoundary(before!, oldTo)
            const original = key(was.left.slice(-48) + was.quote + was.right.slice(0, 48))
            const duplicated = original && now.indexOf(original) !== now.lastIndexOf(original)
            let match = locate(
              was,
              doc,
              single && (t.length >= 10 || (!!was.quote && !p.lost && !p.removed)),
            )
            if (
              match &&
              wordAligned &&
              was.quote &&
              (!wordBoundary(doc, match.from) || !wordBoundary(doc, match.to))
            )
              match = undefined
            if (countChanged || duplicated || (!single && !match && !unique(prev, original))) {
              Object.assign(p, old, { lost: true })
              delete p.removed
            } else if (match && (single || !p.lost) && !duplicated) {
              moved = p.lost || p.from !== match.from
              set(p, doc, match)
            } else if (!now.includes(t) || (wordAligned && !match)) {
              const bounds = bracket(was, doc)
              const tokens = (wordDiff ??= words(before!, doc))
              let replacement: Location | undefined
              let crosses = false
              tokens?.iterChangedRanges((a, b, c, d) => {
                if (a >= oldTo || b <= oldFrom) return
                if (a < oldFrom || b > oldTo) crosses = true
                if (
                  a === oldFrom &&
                  b === oldTo &&
                  c < d &&
                  (a > 0 || b < before!.length) &&
                  (!doc.slice(c, d).includes('\n') || token.text.includes('\n')) &&
                  doc.slice(c, d).trim()
                ) {
                  const at = c + Math.min(token.offset, d - c - 1)
                  replacement = was.quote ? { from: c, to: d } : { from: at, to: at }
                }
              })
              if (bounds && !p.removed) set(p, doc, bounds)
              else if (replacement && wordAligned && !crosses) set(p, doc, replacement)
              else if (
                wordAligned &&
                (crosses ||
                  (!p.lost &&
                    was.quote &&
                    (!wordBoundary(doc, p.from) || !wordBoundary(doc, p.to))))
              ) {
                Object.assign(p, old, { lost: true })
                if (!p.removed) delete p.removed
              } else if (tokens && wordAligned && was.quote && !p.removed) {
                const from = tokens.mapPos(oldFrom, 1),
                  to = tokens.mapPos(oldTo, -1)
                if (
                  from < to &&
                  !crosses &&
                  doc.slice(from, to).length <= Math.max(24, token.text.length * 3) &&
                  (before!.slice(Math.max(0, oldFrom - 12), oldFrom) ===
                    doc.slice(Math.max(0, from - 12), from) ||
                    before!.slice(oldTo, oldTo + 12) === doc.slice(to, to + 12)) &&
                  token.text.match(/[\p{L}\p{N}]+/gu)?.some((w) => doc.slice(from, to).includes(w))
                ) {
                  set(p, doc, { from, to })
                }
              }
            }
          }
        }
        if (cut && token.text) {
          // A cut followed by insertion in the same transaction can be a move.
          const match = locate(was, doc, unique(before!, token.text) && token.text.length >= 5)
          if (match && unique(before!, token.text) && unique(doc, token.text)) {
            set(p, doc, match)
            moved = true
          } else {
            Object.assign(p, old, { lost: true, removed: true })
          }
        }
      }
      if (old.lost && old.stamp !== sig && !old.missing) {
        if (old.ambiguous && old.to - old.from <= old.quote.length) {
          Object.assign(p, old, { lost: true })
        } else if (p.stamp !== sig) {
          const evidence = trace.erased ?? trace.last
          const t = target(evidence).text
          const added = before !== undefined && !!t && !key(before).includes(key(t))
          const reinserted = edits && old.removed && added && evidence.unique && t.length >= 3
          const match = locate(evidence, doc, !!reinserted)

          if (
            match &&
            (added || !old.removed || !t) &&
            (!evidence.quote ||
              !added ||
              (wordBoundary(doc, match.from) && wordBoundary(doc, match.to)))
          ) {
            set(p, doc, match)
            moved = true
          }
        }
      }
      if (p.lost) {
        const removed = p.removed
        Object.assign(p, old, { lost: true })
        if (removed) {
          p.removed = true
          trace.erased ??= trace.last
        } else delete p.removed
        const gap = old.boundary ?? old.from
        p.boundary = diff
          ? diff.mapPos(Math.min(gap, before!.length), -1)
          : Math.min(gap, doc.length)
      } else {
        delete p.boundary
        delete p.removed
        if (old.lost) delete trace.erased
        this.remember(p, doc, moved)
      }
    }
    this.docs[path] = doc
  }
  // The caller must supply a complete, stable snapshot of the same manuscript.
  isNew(p: Place, before: string) {
    const e = this.memory.anchors[p.id]?.erased
    const q = e && (e.quote.length >= 12 ? e.quote : e.block)
    return !!q && !key(before).includes(key(q))
  }
  transfer(p: Place, chapters: Map<string, string>, added: Set<string>) {
    if (!p.lost || !p.removed || p.missing || p.title) return false
    const e = this.memory.anchors[p.id]?.erased
    const source = chapters.get(p.path)
    if (!e || e.partial || source === undefined || source !== this.docs[p.path]) return false
    const useQuote = e.quote.length >= 12 && e.unique
    const needle = key(useQuote ? e.quote : (e.block ?? ''))
    if (needle.length < 12 || !/\p{L}/u.test(needle) || key(source).includes(needle)) return false
    let dest: string | undefined
    for (const [path, doc] of chapters) {
      const text = key(doc)
      if (!text.includes(needle)) continue
      if (dest || !unique(text, needle)) return false
      dest = path
    }
    if (!dest || !added.has(dest)) return false
    const doc = chapters.get(dest)!
    const match = useQuote ? locate(e, doc, true) : inBlock(e, doc)
    if (!match) return false
    set(p, doc, match, dest)
    this.docs[dest] = doc
    this.remember(p, doc, true)
    return true
  }
}
