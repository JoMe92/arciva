import { act, fireEvent, render, screen } from '@testing-library/react'
import { PhotoGridLayout } from '../components/PhotoGridLayout'

const items = Array.from({ length: 5000 }, (_, index) => index)
const tiles = () => screen.getAllByRole('button').map((tile) => Number(tile.textContent))

it('creates only the tiles near the screen', () => {
  render(
    <div data-testid="scroller">
      <PhotoGridLayout items={items} minTileWidth={100} gap={0} padding={0}>
        {(item) => <button key={item}>{item}</button>}
      </PhotoGridLayout>
    </div>
  )
  // The test browser is 1024×768, so there are 10 columns of 102.4 px.
  expect(tiles()[0]).toBe(0)
  expect(tiles().length).toBeLessThan(400)

  const scroller = screen.getByTestId('scroller')
  expect(parseFloat((scroller.firstElementChild as HTMLElement).style.minHeight)).toBeCloseTo(51200)

  act(() => {
    scroller.scrollTop = 51200 - 768
    fireEvent.scroll(scroller)
  })
  expect(tiles().at(-1)).toBe(4999)
  expect(tiles()[0]).toBeGreaterThan(4500)
})
