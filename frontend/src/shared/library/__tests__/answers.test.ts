import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone } from './fakePhone'

interface Recorded {
  photos: {
    id: string
    name: string
    type: string
    width: number
    height: number
    taken: string
    added: string
  }[]
  questions: {
    name: string
    method: string
    path: string
    status: number
    answer: unknown
    body?: unknown
  }[]
}

// Not a normal import: the build of the image also checks the types of the tests, and has no
// folder `backend`.
const FILES = Object.values(
  import.meta.glob<Recorded>('../../../../../backend/tests/fixtures/phone_library.json', {
    import: 'default',
    eager: true,
  })
)

/**
 * The local library answers like the real server. Both get the same questions, and the answers of
 * the server are in a file that `backend/tests/test_phone_library.py` keeps up to date. A test
 * that starts the server would need Python and Rust for the tests of the interface. With the file,
 * each side runs in its own workflow, and fails if it leaves the other one behind.
 */

/**
 * The pictures come from the app, and the phone says so. It does not remember from which project
 * a photo has its marks. No worker runs in the test of the server. The AI only suggests
 * photos on the server, and only there somebody can keep them. The interface reads none of the
 * others.
 */
const APART =
  /^(on_phone|cover_thumb|\w+_url|(metadata_)?source_project_id|import_state|format|images|ai_pick|ai_discard|keep)$/

/** As in `lists.ts`. */
const ON_PHONE = 8
const CHANGING = /^(created_at|updated_at|linked_at|last_modified|until|link_id|sha256)$/
const KNOWN = /^([0-9a-f])\1{7}-0000-4000-a000-0{12}$/
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** As `plain` of the test of the server. */
function plain(value: unknown, name = '', inEdits = false): unknown {
  if (Array.isArray(value)) return value.map((part) => plain(part, name, inEdits))
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, part]) => {
        // For the interface, null and nothing are the same.
        if (part === null || APART.test(key)) return []
        // The server writes out what an adjustment does not change.
        if (inEdits && part === 0) return []
        // Neither side uses it.
        if (name === 'metadata_state' && key === 'id') return []
        return [[key, plain(part, key, inEdits || /^(quick_fix|adjustments)$/.test(key))]]
      })
    )
  if (typeof value !== 'string') return value
  // Only the phone marks its own photos in the short list.
  if (name === 'kinds') return Array.from(atob(value), (bits) => bits.charCodeAt(0) & ~ON_PHONE)
  if (CHANGING.test(name) || (ID.test(value) && !KNOWN.test(value))) return '*'
  if (/^\d{4}-\d\d-\d\dT/.test(value)) return new Date(value).toISOString()
  return value.replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC/, '*')
}

const withTimes = (text: string) =>
  text
    .replaceAll('"NOW"', JSON.stringify(new Date()))
    .replaceAll('"HOUR AGO"', JSON.stringify(new Date(Date.now() - 3_600_000)))

let phone: FakePhone
beforeEach(() => {
  phone = new FakePhone('')
  vi.stubGlobal('fetch', () => Promise.reject(new Error('Nobody asks a server here.')))
})
afterEach(() => {
  phone.remove()
  vi.unstubAllGlobals()
})

it('answers like the server', async () => {
  expect(FILES, 'phone_library.json').toHaveLength(1)
  const [recorded] = FILES
  expect(recorded.questions.length).toBeGreaterThan(0)
  for (const { id, name, type, width, height, taken, added } of recorded.photos)
    phone.photo({
      id,
      name,
      type,
      width,
      height,
      taken: new Date(taken).getTime(),
      added: Date.parse(added),
    })
  const { startLibrary } = await import('../index')
  const { send } = await import('../../api/send')
  startLibrary()
  // Only the server can do this.
  const over = { id: 'mono', name: 'Mono', strength: 0.5, adjustments: { grain: { amount: 0.4 } } }
  const refused = await send('/v1/looks', {
    method: 'PUT',
    body: JSON.stringify({ name: 'Both', adjustments: {}, over }),
  })
  expect(refused.status).toBe(422)
  expect((await refused.json()).detail).toMatch(/^Without a server/)
  for (const question of recorded.questions) {
    const { name, method, path, status, answer } = question
    const body = 'body' in question ? withTimes(JSON.stringify(question.body)) : undefined
    const response = await send(path, { method, body })
    const text = await response.text()
    expect.soft(response.status, name).toBe(status)
    expect.soft(text ? plain(JSON.parse(text)) : null, name).toEqual(plain(answer))
    // Two changes in the same millisecond have no order.
    await new Promise((done) => setTimeout(done, 2))
  }
})
