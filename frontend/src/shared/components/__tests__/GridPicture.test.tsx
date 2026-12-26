import { act, fireEvent, render } from '@testing-library/react'
import { StrictMode } from 'react'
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
  expect(image(container)).toBeNull()
  expect(place(container)).toBeInTheDocument()

  passing.now = false
  act(() => passing.waiting.forEach((begin) => begin()))
  const img = image(container)!
  // The tile only exists near the screen, so waiting for the screen would be too late.
  expect(img).not.toHaveAttribute('loading')
  expect(passing.waiting.size).toBe(0)
  await arrive(img)

  // Coming back, the browser has the file.
  passing.now = true
  expect(image(show('/passed.jpg'))).toBeInTheDocument()
  expect(image(show('/other.jpg'))).toBeNull()
})

it('asks for the photos on the screen first', () => {
  const at = (top: number) => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top,
      bottom: top + 200,
    } as DOMRect)
    const { container } = render(<GridPicture src={`/at${top}.jpg`} />)
    vi.restoreAllMocks()
    return image(container)!.fetchPriority
  }
  expect(at(100)).toBe('high')
  expect(at(-300)).not.toBe('high')
  expect(at(window.innerHeight + 10)).not.toBe('high')
})

it('stops loading when the tile is gone', async () => {
  const { container, unmount } = render(
    <StrictMode>
      <GridPicture src="/gone.jpg" srcSet="/gone.jpg 256w" />
    </StrictMode>
  )
  const img = image(container)!
  Object.defineProperty(img, 'complete', { value: false })
  await act(async () => {})
  expect(img).toHaveAttribute('src', '/gone.jpg')
  unmount()
  await act(async () => {})
  expect(img).not.toHaveAttribute('src')
  expect(img).not.toHaveAttribute('srcset')
})
