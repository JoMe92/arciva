import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { PassingContext } from '../../hooks/useFastScroll'
import { GridPicture } from '../GridPicture'

const image = (container: HTMLElement) => container.querySelector('img')
const place = (container: HTMLElement) => container.querySelector<HTMLElement>('.photo-place')
/** What the browser does when the file has arrived and can be painted. */
const arrive = (img: HTMLImageElement) => act(async () => void fireEvent.load(img))

afterEach(() => vi.useRealTimers())

it('keeps the place of a photo, in its shape, until it can be painted', async () => {
  let paint = () => {}
  const { container } = render(<GridPicture src="/shape.jpg" ratio={2} />)
  const img = image(container)!
  img.decode = () => new Promise((resolve) => (paint = () => resolve()))
  // A photo of 2 by 1 leaves a quarter of the square free above and below.
  expect(place(container)!.style.inset).toBe('25% 0')
  await arrive(img)
  expect(img).not.toHaveAttribute('data-there')
  await act(async () => paint())
  expect(img).toHaveAttribute('data-there')
})

it('fades in only what took a while', async () => {
  vi.useFakeTimers({ toFake: ['performance'] })
  const cached = render(<GridPicture src="/cached.jpg" />).container
  await arrive(image(cached)!)
  expect(image(cached)).toHaveAttribute('data-there', 'at-once')

  const late = render(<GridPicture src="/late.jpg" />).container
  vi.advanceTimersByTime(300)
  await arrive(image(late)!)
  expect(image(late)).toHaveAttribute('data-there', 'late')
})

it('waits while the grid passes, and does not take away what is there', async () => {
  const passing = { now: true, waiting: new Set<() => void>() }
  const show = (src: string) =>
    render(
      <PassingContext value={passing as unknown as React.ContextType<typeof PassingContext>}>
        <GridPicture src={src} />
      </PassingContext>
    ).container
  const container = show('/passed.jpg')
  expect(image(container)).not.toHaveAttribute('src')
  // Hidden, or the browser draws the name of the photo and a broken image in the tile.
  expect(image(container)).toHaveAttribute('data-waits')
  expect(place(container)).toBeInTheDocument()

  passing.now = false
  act(() => passing.waiting.forEach((begin) => begin()))
  const img = image(container)!
  expect(img).toHaveAttribute('src', '/passed.jpg')
  expect(img).not.toHaveAttribute('data-waits')
  // The tile only exists near the screen, so waiting for the screen would be too late.
  expect(img).not.toHaveAttribute('loading')
  expect(passing.waiting.size).toBe(0)
  await arrive(img)

  // Coming back, the browser has the file.
  passing.now = true
  expect(image(show('/passed.jpg'))).toHaveAttribute('src', '/passed.jpg')
  expect(image(show('/other.jpg'))).not.toHaveAttribute('src')
})

it('loads what is nearest to the screen next, and nothing for tiles that are gone', async () => {
  // As many as may load at once.
  const first = render(
    <>
      {Array.from({ length: 24 }, (_, index) => (
        <GridPicture key={index} src={`/first${index}.jpg`} />
      ))}
    </>
  ).container
  const show = (src: string, top: number) => {
    const tile = render(<GridPicture src={src} />)
    const img = image(tile.container)!
    img.getBoundingClientRect = () => ({ top, bottom: top + 200, left: 0, right: 200 }) as DOMRect
    expect(img).not.toHaveAttribute('src')
    return { ...tile, img }
  }
  const gone = show('/gone.jpg', 0)
  const behind = show('/behind.jpg', -500)
  const ahead = show('/ahead.jpg', window.innerHeight + 100)
  const seen = show('/seen.jpg', 300)
  gone.unmount()

  const [one, two, three] = first.querySelectorAll('img')
  await arrive(one)
  await waitFor(() => expect(seen.img).toHaveAttribute('src', '/seen.jpg'))
  expect(ahead.img).not.toHaveAttribute('src')
  // A photo that does not come makes room as well.
  await act(async () => void fireEvent.error(two))
  await waitFor(() => expect(ahead.img).toHaveAttribute('src', '/ahead.jpg'))
  expect(behind.img).not.toHaveAttribute('src')
  await arrive(three)
  await waitFor(() => expect(behind.img).toHaveAttribute('src', '/behind.jpg'))
  expect(gone.img).not.toHaveAttribute('src')
})
