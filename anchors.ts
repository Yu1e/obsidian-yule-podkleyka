/*! diff
BSD 3-Clause License

Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

*/
import { diffChars } from 'diff'
import { ChangeSet } from '@codemirror/state'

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
  boundary?: number
  missing?: true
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
  delete p.boundary
  return p
}

// Canonical punctuation is only a search key. Each boundary maps back to
// a UTF-16 offset in the original document, including multi-character dashes.
export function typography(text: string) {
  const edges = [0]
  let key = ''
  const tokens = /--+|\.{3}|[ \t\u00a0\u202f\u2009]+|[\s\S]/g
  for (const [s] of text.matchAll(tokens)) {
    if (/^[-‐‑‒–—―−]/.test(s)) key += '-'
    else if (/^[«»„“”‟"]/u.test(s)) key += '"'
    else if (/^[‘’‚‛'‹›]/u.test(s)) key += "'"
    else if (/^[ \t\u00a0\u202f\u2009]/.test(s)) key += ' '
    else key += s === '...' ? '…' : s
    edges.push(edges[edges.length - 1] + s.length)
  }
  return { key, edges }
}
function restoreContext(
  p: Place,
  doc: string,
  sig: string,
  normalized?: ReturnType<typeof typography>,
) {
  if (p.ambiguous || p.to - p.from > p.quote.length || !(p.left || p.right || p.quote)) return false
  const raw = p.left + p.quote + p.right
  const old = typography(raw)
  const next = normalized ?? typography(doc)
  if (!p.left && !p.right && old.key !== next.key) return false
  const pos = next.key.indexOf(old.key)
  if (pos < 0 || pos !== next.key.lastIndexOf(old.key)) return false
  const start = old.edges.indexOf(p.left.length)
  const end = old.edges.indexOf(p.left.length + p.quote.length)
  if (start < 0 || end < 0) return false
  p.from = next.edges[pos + start]
  p.to = next.edges[pos + end]
  capture(p, doc, sig)
  return true
}

// Old indexes keep at most 96 UTF-16 units. Never accept a stamp alone.
export function exact(p: Place, doc: string, sig: string) {
  return (
    p.stamp === sig &&
    Number.isInteger(p.from) &&
    Number.isInteger(p.to) &&
    p.from >= 0 &&
    p.from <= p.to &&
    p.to <= doc.length &&
    (p.quote === doc.slice(p.from, Math.min(p.to, p.from + 96)) ||
      (p.quote.length > 96 && p.quote === doc.slice(p.from, p.to)))
  )
}
export function resolve(p: Place, doc: string, sig = stamp(doc)) {
  if (p.title || p.stamp === sig) {
    p.lost = !p.title && !exact(p, doc, sig)
    if (p.lost) return false
    delete p.removed
    delete p.boundary
    return true
  }
  p.lost = true
  return restoreContext(p, doc, sig)
}

// Keep real editor edits precise. Only expand replacement ranges, never
// realign a single insertion or deletion against repeated neighbouring words.
export function changesInside(before: string, after: string, changes: ChangeSet) {
  const edits: { from: number; to: number; insert: string }[] = []
  changes.iterChangedRanges((a, b, c, d) => {
    const replacement = after.slice(c, d)
    if (a === b || c === d || (b - a === 1 && d - c === 1)) {
      edits.push({ from: a, to: b, insert: replacement })
      return
    }
    const chunks = diffChars(before.slice(a, b), replacement, { maxEditLength: 1024, timeout: 80 })
    if (!chunks) {
      // A very large rewrite has no reliable edit mapping. Context recovery
      // still works, even for thousands of typographic substitutions.
      edits.push({ from: a, to: b, insert: replacement })
      return
    }
    let from = a,
      to = a,
      insert = ''
    function flush() {
      if (to !== from || insert) edits.push({ from, to, insert })
      from = to
      insert = ''
    }
    for (const chunk of chunks) {
      if (chunk.added) insert += chunk.value
      else if (chunk.removed) to += chunk.value.length
      else {
        flush()
        to += chunk.value.length
        from = to
      }
    }
    flush()
  }, true)
  return ChangeSet.of(edits, before.length)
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
  if (prev === next) return
  const replacements: Span[] = []
  changes.iterChangedRanges((a, b, c, d) => {
    if (a < b && c < d && (b - a > 1 || d - c > 1)) replacements.push({ from: a, to: b })
  }, true)
  const broad = replacements.length > 0
  const old = broad ? typography(before) : undefined
  const updated = broad ? typography(after) : undefined
  const equivalent = old && updated && old.key === updated.key
  const positions = equivalent
    ? new Map(old.edges.map((pos, i) => [pos, updated.edges[i]]))
    : undefined
  // A punctuation-only rewrite maps boundaries directly in linear time.
  let diff = changes
  if (broad && !equivalent) diff = changesInside(before, after, changes)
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
    if (positions) {
      const start = positions.get(from),
        end = positions.get(to)
      if (start === undefined || end === undefined) {
        // A caret between the two hyphens of "--" has no interior offset
        // in a single em dash. Map it to the trailing boundary of that token.
        const edge = (pos: number) => {
          const index = old!.edges.findIndex((n) => n >= pos)
          return updated!.edges[index]
        }
        p.from = start ?? edge(from)
        p.to = end ?? edge(to)
        if (from !== to && p.from === p.to) {
          p.from = from
          p.to = to
          p.lost = true
          continue
        }
      } else {
        p.from = start
        p.to = end
      }
      capture(p, after, next)
      erasures.delete(p)
      continue
    }
    if (deleting && run?.last !== prev) {
      run = { id: p.id, from, to, original: prev, last: prev }
      erasures.set(p, run)
    }
    if (!deleting) erasures.delete(p)
    let removed = false
    let replaced = false
    const word = from === to ? pointWord(before, from) : undefined
    diff.iterChangedRanges((a, b, c, d) => {
      if (
        a < b &&
        (from === to
          ? (a < from && b > from) || (word && a <= word.from && b >= word.to)
          : a <= from && b >= to)
      ) {
        if (c === d) removed = true
        else replaced = true
      }
      if (deleting && run && from === to && !run.word && a <= from && b >= from)
        run.word = pointWord(before, from)
    })
    if (deleting && run) {
      run.last = next
      // A sequence of single-letter deletions never crosses a zero-width
      // anchor in one change. Track the remaining part of its original word.
      if (run.word) {
        run.word.from = diff.mapPos(run.word.from, 1)
        run.word.to = diff.mapPos(run.word.to, -1)
        if (run.word.from >= run.word.to) removed = true
      }
    }
    const touched = replacements.some((r) => r.from <= to && r.to >= from)
    if (touched && updated && old) {
      const key = typography(p.left + p.quote + p.right).key
      const ambiguous = updated.key.indexOf(key) !== updated.key.lastIndexOf(key)
      const repeatedBefore = old.key.indexOf(key) !== old.key.lastIndexOf(key)
      // A bulk replacement carries no information about which identical copy survived.
      if (ambiguous || (repeatedBefore && to - from <= 96)) {
        p.lost = true
        delete p.removed
        continue
      }
      if (!p.ambiguous && restoreContext(p, after, next, updated)) continue
    }
    const mappedFrom = diff.mapPos(from, from === to ? -1 : 1)
    const mappedTo = from === to ? mappedFrom : Math.max(mappedFrom, diff.mapPos(to, -1))
    // A replacement may touch either edge of a selection. Retain the
    // punctuation if the wider projection is typographically identical.
    if (from !== to) {
      const start = diff.mapPos(from, -1),
        end = diff.mapPos(to, 1)
      if (
        (start !== mappedFrom || end !== mappedTo || replaced) &&
        typography(before.slice(from, to)).key === typography(after.slice(start, end)).key
      ) {
        p.from = start
        p.to = end
        capture(p, after, next)
        continue
      }
    }
    if (touched && !removed && !replaced) {
      // A diff can preserve stray letters even when a whole passage was rewritten.
      // Demand evidence from the original selection or its immediate surroundings.
      const was = typography(before.slice(from, to)).key
      const now = typography(after.slice(mappedFrom, mappedTo)).key
      const left = typography(p.left).key.slice(-16)
      const right = typography(p.right).key.slice(0, 16)
      const sameLeft =
        left.length > 0 &&
        typography(after.slice(Math.max(0, mappedFrom - 64), mappedFrom)).key.endsWith(left)
      const sameRight =
        right.length > 0 && typography(after.slice(mappedTo, mappedTo + 64)).key.startsWith(right)
      const sameWords = was.replace(/[^\p{L}\p{N}]+/gu, '') === now.replace(/[^\p{L}\p{N}]+/gu, '')
      const exact = was.length > 0 && was === now
      if (!sameLeft && !sameRight && !exact && !(was && now && sameWords)) {
        p.lost = true
        delete p.removed
        continue
      }
    }
    if (removed || replaced || (from !== to && mappedFrom === mappedTo)) {
      p.lost = true
      if (removed && !replaced) p.removed = true
      else delete p.removed
      continue
    }
    p.from = mappedFrom
    p.to = mappedTo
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
