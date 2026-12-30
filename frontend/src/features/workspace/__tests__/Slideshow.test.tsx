import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_KEY } from '../../ai/useAi'
import { setAgentOpen } from '../../agent/agentStore'
import { Slideshow } from '../components/Slideshow'
import type { Photo } from '../types'

const photo = (id: string) =>
  ({
    id,
    name: `${id}.jpg`,
    previewSrc: `/${id}.jpg`,
    thumbSrc: `/${id}-small.jpg`,
    pixelWidth: 2000,
    aspectRatio: 1,
  }) as Photo
const PHOTOS = ['a', 'b', 'c'].map(photo)

const onClose = vi.fn()
const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
client.setQueryData(AI_KEY, { company: 'Anthropic', enabled: true })
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)
const start = (props: Partial<React.ComponentProps<typeof Slideshow>> = {}) =>
  render(<Slideshow photos={PHOTOS} adjustments={new Map()} onClose={onClose} {...props} />, {
    wrapper,
  })
const shown = () => screen.getByRole('img').getAttribute('alt')
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const press = (key: string) => fireEvent.keyDown(screen.getByRole('dialog'), { key })

describe('Slideshow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    vi.useFakeTimers()
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows one photo after the other, and starts again', () => {
    start({ startId: 'b' })
    expect(shown()).toBe('b.jpg')
    wait(5000)
    expect(shown()).toBe('c.jpg')
    wait(5000)
    expect(shown()).toBe('a.jpg')
  })

  it('waits while it is paused', () => {
    start()
    press(' ')
    wait(60000)
    expect(shown()).toBe('a.jpg')
    press('ArrowLeft')
    expect(shown()).toBe('c.jpg')
    press(' ')
    wait(5000)
    expect(shown()).toBe('a.jpg')
  })

  it('remembers the time for each photo', () => {
    const { unmount } = start()
    fireEvent.click(screen.getByRole('radio', { name: '10 s' }))
    unmount()
    start()
    wait(9000)
    expect(shown()).toBe('a.jpg')
    wait(1000)
    expect(shown()).toBe('b.jpg')
  })

  it('stays at the same photo when others are loaded', () => {
    const { rerender } = start({ startId: 'b' })
    rerender(
      <Slideshow photos={[photo('new'), ...PHOTOS]} adjustments={new Map()} onClose={onClose} />
    )
    expect(shown()).toBe('b.jpg')
    expect(screen.getByText('3 of 4')).toBeInTheDocument()
  })

  it('closes only once, and keeps its keys to itself', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    start()
    press('Escape')
    press('Escape')
    window.removeEventListener('keydown', behind)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(behind).not.toHaveBeenCalled()
  })

  it('stays at a photo while the user asks the assistant about it', () => {
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }))
    wait(60000)
    expect(shown()).toBe('a.jpg')
    act(() => setAgentOpen(false))
    wait(5000)
    expect(shown()).toBe('b.jpg')
  })

  it('has nothing to play with a single photo', () => {
    start({ photos: [photo('a')] })
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    wait(60000)
    expect(shown()).toBe('a.jpg')
  })
})
