import { vi } from 'vitest'
import type { FakePhone } from './fakePhone'
import { idOf } from './fakePhone'
import type { FakeServer } from './fakeServer'

/** What the tests of the local library share. */

export const DAY = 86_400_000
export const JUNE = Date.UTC(2026, 5, 10, 12)
export const [P, Q] = ['aaaa', 'bbbb'].map(idOf)
export const [ONE, TWO, THREE] = ['1111', '2222', '3333'].map(idOf)
export const GRAIN = { grain: { amount: 0.5 } }

let closeLast = async () => {}

/** The page after a start of the app, before anybody is known. */
export async function loadPage(phone: FakePhone) {
  // Timers of the page before would still send something.
  await closeLast()
  phone.forgetPage()
  vi.resetModules()
  const library = await import('../index')
  library.startLibrary()
  closeLast = library.closeLibrary
  const { send } = await import('../../api/send')
  const box = await import('../../saving/outbox')
  const { currentLibrary } = await import('../open')
  const ask = async (path: string, method = 'GET', body?: unknown) => {
    const answer = await send(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return {
      status: answer.status,
      body: answer.status === 204 ? null : ((await answer.json()) as any),
    }
  }
  return { ...library, ask, box, currentLibrary }
}

/** The same, with the library of this account. */
export async function start(
  phone: FakePhone,
  server: FakeServer,
  account = 'account',
  email = 'me@example.com'
) {
  server.account = account
  const page = await loadPage(phone)
  await page.openLibrary(account, email)
  await page.lookAtGallery()
  return page
}

export const ruleFor = (project: string | null, more: object = {}) => ({
  id: 'camera',
  project,
  title: 'Trip',
  projectGone: false,
  ...more,
})
export const mark = (project: string, ids: string[], marks: object) =>
  [
    `/v1/projects/${project}/assets/interactions:apply`,
    'POST',
    { asset_ids: ids, ...marks },
  ] as const
export const edit = (project: string, id: string, adjustments: object) =>
  [
    `/v1/projects/${project}/assets/quick-fix:batch`,
    'POST',
    { items: [{ asset_id: id, adjustments }] },
  ] as const

/** Lets something happen right before a call of a plugin, such as a change by the app itself. */
export function beforeCall(happens: (method: string, options: any) => unknown) {
  const { Capacitor } = window as any
  const real = Capacitor.nativePromise
  Capacitor.nativePromise = async (plugin: string, method: string, options: object) => {
    await happens(method, options)
    return real(plugin, method, options)
  }
}
