import { Suspense } from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadOnce } from '../../shared/api/server'
import { lazyFile } from '../lazyFile'

const online = (value: boolean) =>
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value)

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response())
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a file that is missing without a connection', () => {
  it('waits in its place, and follows by itself', async () => {
    online(false)
    const load = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ default: ({ name }: { name: string }) => <p>Page of {name}</p> })
    const Page = lazyFile<{ name: string }>(load, ({ name }) => <p>{name} waits</p>)
    render(
      <Suspense>
        <Page name="Norway" />
      </Suspense>
    )
    expect(await screen.findByText('Norway waits')).toBeInTheDocument()
    expect(load).toHaveBeenCalledOnce()

    online(true)
    act(() => void window.dispatchEvent(new Event('online')))
    expect(await screen.findByText('Page of Norway')).toBeInTheDocument()
  })

  it('does not load the app again, which would be gone then', async () => {
    const reload = vi.fn()
    online(false)
    await reloadOnce(reload)
    // Online, but the server does not answer.
    online(true)
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await reloadOnce(reload)
    expect(reload).not.toHaveBeenCalled()

    // After an update. Only once, as the file could be missing for good.
    await reloadOnce(reload)
    await reloadOnce(reload)
    expect(reload).toHaveBeenCalledOnce()
  })
})
