import { afterEach, expect, it, vi } from 'vitest'
import { read, requestEarly } from '../early'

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
