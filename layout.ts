// Anchors are in document order. A wrapped visual line starts its own group.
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
  for (let i = 0; i < items.length; ) {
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

// Rows at the same visual line share one gap. Shorten the tallest rows first,
// keeping other cards fully readable whenever they fit. Heights include chrome.
export const rowGap = 4
export type CardHeight = { full: number; two: number; one: number }
export function previews(rows: CardHeight[][], room: number) {
  const heights = rows.map((row) => Math.max(...row.map((c) => c.full)))
  const lines = rows.map((row) => row.map(() => 0))
  let excess = heights.reduce((sum, h) => sum + h + rowGap, 0) - room
  for (const limit of [2, 1]) {
    if (excess <= 0) break
    const key = limit === 2 ? 'two' : 'one'
    const options = rows
      .map((row, i) => {
        const height = Math.max(...row.map((c) => c[key]))
        return { i, height, saving: heights[i] - height }
      })
      .sort((a, b) => b.saving - a.saving)
    for (const { i, height, saving } of options) {
      if (excess <= 0 || !saving) break
      heights[i] = height
      excess -= saving
      rows[i].forEach((card, j) => {
        if (card.full > height) lines[i][j] = card.two <= height ? 2 : limit
      })
    }
  }
  return lines
}
