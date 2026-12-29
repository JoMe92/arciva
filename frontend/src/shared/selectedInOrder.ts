/**
 * Return only selected photos still in the list, in display order. A small selection
 * can be looked up directly. For a large one, scanning the list avoids a big sort.
 */
export function selectedInOrder<T extends { id: string }>(
  items: T[],
  positions: ReadonlyMap<string, number>,
  selected: ReadonlySet<string>
): T[] {
  if (!selected.size) return []
  if (selected.size * Math.log2(selected.size) >= items.length)
    return items.filter((item) => selected.has(item.id))

  const indices: number[] = []
  for (const id of selected) {
    const index = positions.get(id)
    // A link may open a pair by either file, but only the tile itself is selectable.
    if (index !== undefined && items[index].id === id) indices.push(index)
  }
  return indices.sort((a, b) => a - b).map((index) => items[index])
}
