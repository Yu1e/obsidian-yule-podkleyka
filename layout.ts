// The caller supplies anchors in document order, before pinning any of them to
// the panel's top edge. A wrapped visual line starts its own group.
export interface Positioned {
  line: number | null
  y: number
}
export function bands<T extends Positioned>(
  items: T[],
  width: number,
  minimum: number,
  tolerance: number,
) {
  const capacity = Math.max(1, Math.floor((width + 8) / (minimum + 8)))
  const result: { items: T[]; columns: number }[] = []
  for (let i = 0; i < items.length;) {
    const first = items[i]
    let end = i + 1
    while (
      end < items.length &&
      first.line !== null &&
      first.line === items[end].line &&
      Math.abs(first.y - items[end].y) <= tolerance
    )
      end++
    const columns = Math.min(capacity, end - i)
    while (i < end) {
      const stop = Math.min(end, i + columns)
      result.push({ items: items.slice(i, stop), columns })
      i = stop
    }
  }
  return result
}
