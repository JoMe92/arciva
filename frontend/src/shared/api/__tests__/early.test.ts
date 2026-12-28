import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NEWER_ANSWER, read, requestEarly, requestKept, endEarlyQuestions } from '../early'

const answer = (text: string, status = 200) => new Response(text, { status })

afterEach(() => vi.unstubAllGlobals())

it('takes over an early answer once', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(answer('early')).mockResolvedValueOnce(answer('new'))
  vi.stubGlobal('fetch', fetch)
  requestEarly('/v1/projects')
  expect(await (await read('/v1/projects')).text()).toBe('early')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(await (await read('/v1/projects')).text()).toBe('new')
})

it.each([
  ['the visitor was not logged in yet', () => Promise.resolve(answer('', 401))],
  ['the connection failed', () => Promise.reject(new TypeError('offline'))],
])('asks again if %s', async (_, failure) => {
  const fetch = vi.fn().mockImplementationOnce(failure).mockResolvedValueOnce(answer('ok'))
  vi.stubGlobal('fetch', fetch)
  requestEarly('/v1/projects')
  expect(await (await read('/v1/projects')).text()).toBe('ok')
})

it('takes over a refusal if that is an answer', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(answer('', 401))
  vi.stubGlobal('fetch', fetch)
  requestEarly('/auth/me', ({ status }) => status === 401)
  expect((await read('/auth/me')).status).toBe(401)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('does not use outdated answers', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(answer('old')).mockResolvedValueOnce(answer('new'))
  vi.stubGlobal('fetch', fetch)
  const now = vi.spyOn(performance, 'now').mockReturnValue(0)
  requestEarly('/v1/projects')
  now.mockReturnValue(60_000)
  expect(await (await read('/v1/projects')).text()).toBe('new')
  now.mockRestore()
})

it('ends an early request nobody waits for any more', async () => {
  const signals: AbortSignal[] = []
  const fetch = vi.fn((_url: string, { signal }: { signal: AbortSignal }) => {
    signals.push(signal)
    return new Promise<Response>((_, reject) => {
      const end = () => reject(new DOMException('ended', 'AbortError'))
      if (signal.aborted) end()
      signal.addEventListener('abort', end)
    })
  })
  vi.stubGlobal('fetch', fetch)
  requestEarly('/v1/projects/p/assets')
  const page = new AbortController()
  const waiting = read('/v1/projects/p/assets', { signal: page.signal })
  page.abort()
  await expect(waiting).rejects.toThrow('ended')
  expect(signals.every(({ aborted }) => aborted)).toBe(true)
})

describe('in the app for phones', () => {
  const kept = (text: string) => new Response(text, { headers: { 'X-Arciva-Kept': '1' } })
  const newer = vi.fn()
  const listen = (event: Event) => newer((event as CustomEvent<string>).detail)

  beforeEach(() => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    window.addEventListener(NEWER_ANSWER, listen)
  })
  afterEach(() => {
    window.removeEventListener(NEWER_ANSWER, listen)
    newer.mockReset()
  })

  /** Answers the first question with a kept text, and the second one on demand. */
  const phone = () => {
    let answerNow = (_: Response) => {}
    const fresh = new Promise<Response>((resolve) => (answerNow = resolve))
    const fetch = vi.fn().mockResolvedValueOnce(kept('old')).mockReturnValueOnce(fresh)
    vi.stubGlobal('fetch', fetch)
    return { fetch, answerNow: (response: Response) => answerNow(response) }
  }
  const text = async (path: string) => (await read(path)).text()
  const settled = () => new Promise((done) => setTimeout(done, 10))

  it('shows what was kept, and then what the server has', async () => {
    const { fetch, answerNow } = phone()
    requestKept('/v1/projects')
    expect(await text('/v1/projects')).toBe('old')
    expect(fetch.mock.calls[0][1].headers).toEqual({ 'X-Arciva-Kept': 'first' })
    expect(fetch.mock.calls[1][1].headers).toBeUndefined()
    answerNow(answer('new'))
    await vi.waitFor(() => expect(newer).toHaveBeenCalledWith('/v1/projects'))
    expect(await text('/v1/projects')).toBe('new')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['nothing changed', () => answer('old')],
    ['there is no connection', () => kept('old')],
    ['the server has an error', () => answer('', 500)],
  ])('stays as it is if %s', async (_, response) => {
    const { answerNow } = phone()
    requestKept('/v1/projects')
    await text('/v1/projects')
    answerNow(response())
    await settled()
    expect(newer).not.toHaveBeenCalled()
  })

  it('shows the new answer at once if it comes before the page needs it', async () => {
    const { answerNow } = phone()
    requestKept('/v1/projects')
    answerNow(answer('new'))
    await settled()
    expect(await text('/v1/projects')).toBe('new')
    expect(newer).not.toHaveBeenCalled()
  })

  it('brings nothing back after a logout', async () => {
    const { answerNow } = phone()
    requestKept('/v1/projects')
    await text('/v1/projects')
    endEarlyQuestions()
    answerNow(answer('new'))
    await settled()
    expect(newer).not.toHaveBeenCalled()
  })

  it('says that the login is over', async () => {
    const { answerNow } = phone()
    requestKept('/auth/me', ({ ok, status }) => ok || status === 401)
    await text('/auth/me')
    answerNow(answer('', 401))
    await vi.waitFor(() => expect(newer).toHaveBeenCalledWith('/auth/me'))
    expect((await read('/auth/me')).status).toBe(401)
  })
})
