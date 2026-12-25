import { memo, type ReactNode } from 'react'

export type RenderCell<T> = (
  item: T,
  index: number,
  /** True while the grid moves too fast to look at photos. */
  passing: boolean,
  width: number
) => ReactNode

type GridCellProps<T> = {
  item: T
  index: number
  passing: boolean
  width: number
  render: RenderCell<T>
}

/**
 * A tile of a long grid. While the grid is scrolled, those that stay on the screen are not
 * rendered again, because `render` only changes with the page around the grid.
 */
export const GridCell = memo(({ item, index, passing, width, render }: GridCellProps<unknown>) =>
  render(item, index, passing, width)
) as <T>(props: GridCellProps<T>) => ReactNode
