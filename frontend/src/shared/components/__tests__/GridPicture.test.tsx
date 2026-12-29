import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react'
import { ImageHistory, RecentImages } from '../../recentImages'
import { preferPreview } from '../../imageQueue'
import { PassingContext, useFastScroll } from '../../hooks/useFastScroll'
import { GridPicture } from '../GridPicture'

const image = (container: HTMLElement) => container.querySelector('img')
const place = (container: HTMLElement) => container.querySelector<HTMLElement>('.photo-place')
/** What the browser does when the file has arrived and can be painted. */
const arrive = (img: HTMLImageElement) => act(async () => void fireEvent.load(img))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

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

it('bounds recently shown addresses and separates accounts even if the URLs match', async () => {
  const first = new RecentImages('first', 2)
  const second = new RecentImages('second', 2)
  const passing = { now: false, waiting: new Set<() => void>() }
  const tile = (history: RecentImages, src: string) => (
    <ImageHistory value={history}>
      <PassingContext value={passing as React.ContextType<typeof PassingContext>}>
        <GridPicture src={src} />
      </PassingContext>
    </ImageHistory>
  )
  const { container, rerender } = render(tile(first, '/a'))
  for (const src of ['/a', '/b', '/a', '/c']) {
    rerender(tile(first, src))
    await arrive(image(container)!)
  }
  expect(first.get('/a')).toBe('/a')
  expect(first.get('/b')).toBeUndefined()
  passing.now = true
  rerender(tile(first, '/a'))
  expect(image(container)).toHaveAttribute('src', '/a')
  rerender(tile(second, '/a'))
  expect(image(container)).not.toHaveAttribute('src')
})

it('waits for the open photo, including when it fails', async () => {
  vi.useFakeTimers()
  const { container } = render(
    <>
      <GridPicture src="/wait-for-the-preview" />
      <img alt="" src="/preview" ref={preferPreview} />
    </>
  )
  const [tile, preview] = container.querySelectorAll('img')
  expect(tile).not.toHaveAttribute('src')
  fireEvent.error(preview)
  await act(() => vi.advanceTimersByTimeAsync(20))
  expect(tile).toHaveAttribute('src', '/wait-for-the-preview')
})

it('retains the last 1,024 pairs of addresses after visiting 50,000 photos', () => {
  const history = new RecentImages('first')
  for (let i = 1; i <= 50_000; i++) history.note(`/thumb/${i}`, `/medium/${i}`)
  const hits = (prefix: string, count: number) => {
    let found = 0
    for (let i = 50_000; i > 50_000 - count; i--)
      if (history.get(`/${prefix}/${i}`) === `/medium/${i}`) found++
    return found
  }
  expect(hits('thumb', 128)).toBe(128)
  expect(hits('thumb', 50_000)).toBe(1024)
  expect(hits('medium', 50_000)).toBe(1024)
})

it('spends the pixel budget on the selected file and releases it after a failed decode', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { deviceMemory: 2 })
  const { container } = render(
    <>
      {[1, 2, 3, 4].map((i) => (
        <GridPicture
          key={i}
          src={`/budget${i}`}
          sizes="256px"
          srcSet={`/budget${i} 256w, /big${i} 1024w`}
        />
      ))}
    </>
  )
  const imgs = [...container.querySelectorAll('img')]
  const finish: Array<() => void> = []
  for (const [i, img] of imgs.entries()) {
    // At 4x the browser reports a logical width of 256 even for the 1024 file.
    Object.defineProperties(img, {
      naturalWidth: { value: 256 },
      naturalHeight: { value: 256 },
      // currentSrc is absolute, even when the API base is a relative path.
      currentSrc: { value: new URL(`/big${i + 1}`, document.baseURI).href },
    })
    img.decode = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          finish[i] = i === 0 ? () => reject(new Error('decode failed')) : resolve
        })
    )
    await arrive(img)
  }
  expect(imgs.map((img) => vi.mocked(img.decode).mock.calls.length)).toEqual([1, 1, 0, 0])
  imgs[2].getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 10, 256, 256)
  await act(async () => {
    finish[0]()
    await vi.advanceTimersByTimeAsync(20)
  })
  expect(imgs[0]).toHaveAttribute('data-there')
  expect(imgs[2].decode).not.toHaveBeenCalled()
  expect(imgs[3].decode).toHaveBeenCalledOnce()
  await act(async () => {
    finish[1]()
    await vi.advanceTimersByTimeAsync(20)
  })
  expect(imgs[2].decode).toHaveBeenCalledOnce()
})

it('resumes when visible, but leaves the reserve alone on a slow network', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { connection: { saveData: true } })
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const { container } = render(
    <>
      <GridPicture src="/inside" />
      <GridPicture src="/outside" />
    </>
  )
  const [inside, outside] = container.querySelectorAll('img')
  expect(inside).not.toHaveAttribute('src')
  outside.getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 2, 100, 100)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await act(() => vi.advanceTimersByTimeAsync(20))
  expect(inside).toHaveAttribute('src', '/inside')
  expect(outside).not.toHaveAttribute('src')
  outside.getBoundingClientRect = () => new DOMRect(0, 200, 100, 100)
  fireEvent.scroll(window)
  await act(() => vi.advanceTimersByTimeAsync(20))
  expect(outside).toHaveAttribute('src', '/outside')
})

it('does not reveal a replacement until its own decode has ended', async () => {
  const { container, rerender } = render(<GridPicture src="/old" />)
  const old = image(container)!
  let finish!: () => void
  old.decode = () => new Promise((resolve) => (finish = resolve))
  await arrive(old)
  rerender(<GridPicture src="/replacement" />)
  await act(async () => finish())
  expect(image(container)).not.toHaveAttribute('data-there')
  await arrive(image(container)!)
  expect(image(container)).toHaveAttribute('data-there')
})

it('gives the next reserve slot to the direction of travel inside a smaller grid', async () => {
  vi.useFakeTimers()
  const scroller = document.createElement('div')
  scroller.getBoundingClientRect = () => new DOMRect(0, 100, 400, 400)
  Object.defineProperty(scroller, 'clientHeight', { value: 400 })
  scroller.scrollTop = 500
  const { result } = renderHook(() => useFastScroll(scroller))
  scroller.scrollTop = 480
  fireEvent.scroll(scroller)
  const active = render(
    <>
      {Array.from({ length: 24 }, (_, i) => (
        <GridPicture key={i} src={`/active-${i}`} />
      ))}
    </>
  )
  const below = render(
    <PassingContext value={result.current}>
      <GridPicture src="/below" />
    </PassingContext>
  )
  const above = render(
    <PassingContext value={result.current}>
      <GridPicture src="/above" />
    </PassingContext>
  )
  image(below.container)!.getBoundingClientRect = () => new DOMRect(0, 501, 50, 50)
  image(above.container)!.getBoundingClientRect = () => new DOMRect(0, 10, 50, 50)
  await arrive(image(active.container)!)
  await act(() => vi.advanceTimersByTimeAsync(20))
  expect(image(above.container)).toHaveAttribute('src', '/above')
  expect(image(below.container)).not.toHaveAttribute('src')
})
