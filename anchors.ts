import type { ChangeSet } from '@codemirror/state'

export interface Place {
  id: string
  path: string
  from: number
  to: number
  left: string
  right: string
  quote: string
  stamp: string
  lost: boolean
  title?: true
  removed?: boolean
  ambiguous?: boolean
}

// Positions are offsets in CodeMirror's LF-normalised document.
export function stamp(text: string) {
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = Math.imul(b, 33) ^ c
  }
  return text.length + '-' + (a >>> 0) + '-' + (b >>> 0)
}
export function place(
  path: string,
  doc: string,
  from: number,
  to = from,
  id = crypto.randomUUID() as string,
): Place {
  return capture({ path, id, from, to } as Place, doc, stamp(doc))
}
// Titles belong to the file, never to an offset or a matching word in its body.
export function titlePlace(path: string): Place {
  return {
    id: crypto.randomUUID(),
    path,
    title: true,
    from: 0,
    to: 0,
    left: '',
    right: '',
    quote: '',
    stamp: '',
    lost: false,
  }
}
function capture(p: Place, doc: string, sig: string) {
  p.left = doc.slice(Math.max(0, p.from - 48), p.from)
  p.right = doc.slice(p.to, p.to + 48)
  p.quote = doc.slice(p.from, Math.min(p.to, p.from + 96))
  const key = p.left + p.quote + p.right
  p.ambiguous = p.to - p.from > p.quote.length || doc.indexOf(key) !== doc.lastIndexOf(key)
  p.stamp = sig
  p.lost = false
  delete p.removed
  return p
}

// After edits made outside this editor, accept only one complete context match.
export function resolve(p: Place, doc: string, sig = stamp(doc)) {
  if (p.title) {
    p.lost = false
    return true
  }
  if (p.stamp === sig) {
    p.lost = false
    delete p.removed
    return true
  }
  p.lost = true
  if (p.removed || p.ambiguous || p.to - p.from > p.quote.length || !(p.left || p.right))
    return false
  const key = p.left + p.quote + p.right
  const i = doc.indexOf(key)
  if (i < 0 || doc.indexOf(key, i + 1) >= 0) return false
  p.from = i + p.left.length
  p.to = p.from + p.quote.length
  capture(p, doc, sig)
  return true
}

// CodeMirror can undo many Backspace transactions at once. Remember the
// coordinates at the beginning of a deletion run, without storing chapter text.
type Span = { from: number; to: number }
interface Erasure extends Span {
  id: string
  original: string
  last: string
  word?: Span
}
const erasures = new WeakMap<Place, Erasure>()

function pointWord(doc: string, pos: number) {
  const start = pos ? doc.lastIndexOf('\n', pos - 1) + 1 : 0
  const end = doc.indexOf('\n', pos)
  return wordRanges(doc.slice(start, end < 0 ? undefined : end), pos, start).find(
    (w) => w.from < pos && pos < w.to,
  )
}

export function follow(places: Place[], before: string, after: string, changes: ChangeSet) {
  const prev = stamp(before),
    next = stamp(after)
  let deleting = after.length < before.length
  changes.iterChangedRanges((_a, _b, c, d) => {
    if (c !== d) deleting = false
  })
  for (const p of places) {
    if (p.title) continue
    let run = erasures.get(p)
    if (run && run.id !== p.id) {
      erasures.delete(p)
      run = undefined
    }
    if (run && run.original === next) {
      p.from = run.from
      p.to = run.to
      capture(p, after, next)
      erasures.delete(p)
      continue
    }
    if (p.stamp === next) {
      resolve(p, after, next)
      continue
    }
    if (!resolve(p, before, prev)) {
      resolve(p, after, next)
      continue
    }
    const { from, to } = p
    if (deleting && run?.last !== prev) {
      run = { id: p.id, from, to, original: prev, last: prev }
      erasures.set(p, run)
    }
    if (!deleting) erasures.delete(p)
    let removed = false
    changes.iterChangedRanges((a, b) => {
      if (from === to ? a < from && b > from : a <= from && b >= to) removed = true
      if (deleting && run && from === to && !run.word && a <= from && b >= from)
        run.word = pointWord(before, from)
    })
    if (deleting && run) {
      run.last = next
      // A sequence of single-letter deletions never crosses a zero-width
      // anchor in one change. Track the remaining part of its original word.
      if (run.word) {
        run.word.from = changes.mapPos(run.word.from, 1)
        run.word.to = changes.mapPos(run.word.to, -1)
        if (run.word.from >= run.word.to) removed = true
      }
    }
    if (removed) {
      p.lost = true
      p.removed = true
      continue
    }
    p.from = changes.mapPos(from, from === to ? -1 : 1)
    p.to = from === to ? p.from : Math.max(p.from, changes.mapPos(to, -1))
    capture(p, after, next)
  }
}

// Word marks are visual only. Keep the actual anchor at the original offset for
// navigation, edits and Undo. A boundary belongs to the gap between two words.
export function wordRanges(line: string, offset: number, start = 0) {
  const ranges: { from: number; to: number }[] = []
  const words = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[-‐‑'’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu
  for (const match of line.matchAll(words)) {
    const from = start + match.index!
    const to = from + match[0].length
    if (from < offset && offset < to) return [{ from, to }]
    if (from >= offset) {
      ranges.push({ from, to })
      break
    }
    ranges[0] = { from, to }
  }
  return ranges
}
