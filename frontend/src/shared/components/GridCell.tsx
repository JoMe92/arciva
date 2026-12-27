import { memo, type ReactNode } from 'react'

export type RenderCell<T> = (item: T, index: number, width: number) => ReactNode

type GridCellProps<T> = {
  item: T
  index: number
  width: number
  render: RenderCell<T>
}

/**
 * A tile of a long grid. While the grid is scrolled, those that stay on the screen are not
 * rendered again, because `render` only changes with the page around the grid.
 */
export const GridCell = memo(({ item, index, width, render }: GridCellProps<unknown>) =>
  render(item, index, width)
) as <T>(props: GridCellProps<T>) => ReactNode
