import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import texts from '../../locales/de/visitor'
import { SOURCES, textsOf } from '../../locales/__tests__/sources'
import { setTexts } from '../../shared/i18n'
import { DOUBLE_TAP_MS } from '../../shared/hooks/useSingleTap'
import type { Gallery } from '../api'
import VisitorPage from '../VisitorPage'

const photo = (number: number) => ({
  number,
  version: 1,
  width: 300,
  height: 200,
  chosen: false,
  stars: 0,
})
const GALLERY: Gallery = {
  title: 'Coast',
  sender: 'Studio',
  downloads: 'web',
  selection: true,
  selection_limit: 1,
  stars: true,
  comments_allowed: true,
  ends_at: null,
  photos: [photo(1), photo(2)],
  comments: [
    {
      id: 1,
      number: 2,
      text: '<img src=x onerror=alert(1)>',
      shape: {
        kind: 'area',
        points: [
          [0.1, 0.1],
          [0.5, 0.5],
        ],
      },
      created_at: '2026-12-26T12:00:00+00:00',
      done: false,
      by_owner: false,
      name: 'Miriam',
      mine: false,
    },
  ],
  me: null,
}

let calls: [string, string, unknown][]
let answers: Record<string, () => Response | Promise<Response>>
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const done = () => new Response(null, { status: 204 })

const delayPost = (path: string) => delay(`POST ${path}`)

function delay(request: string) {
  let finish!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => (finish = resolve))
  answers[request] = () => pending
  return (response: Response) => act(async () => finish(response))
}

beforeEach(() => {
  calls = []
  answers = { 'GET ': () => json(GALLERY) }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: string, init: RequestInit) => {
      const path = address.replace('/v1/shared/secret', '')
      calls.push([init.method!, path, init.body ? JSON.parse(String(init.body)) : undefined])
      return (answers[`${init.method} ${path}`] ?? done)()
    })
  )
})
afterEach(() => {
  setTexts({})
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const sayName = async (name: string) => {
  fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
}

it('asks for a name once, and only when it is needed', async () => {
  render(<VisitorPage token="secret" />)
  await screen.findByRole('heading', { name: 'Coast' })
  expect(calls).toEqual([['GET', '', undefined]])
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 1' }))
  await sayName('Jana')
  await screen.findByText('1 of 1')
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 2' }))
  await screen.findByText(/1 more than agreed/)
  // The counter changes before the queued selection has been saved.
  const send = screen.getByRole('button', { name: 'Send selection' })
  await waitFor(() => expect(send).toBeEnabled())
  expect(calls.slice(1)).toEqual([
    ['PUT', '/me', { name: 'Jana' }],
    ['PUT', '/marks/1', { chosen: true, stars: 0, version: 1 }],
    ['PUT', '/marks/2', { chosen: true, stars: 0, version: 1 }],
  ])
})

it('keeps the submitted visitor name until the host answers and allows a correction after failure', async () => {
  const answer = delay('PUT /me')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 1' }))
  await sayName('Jana')
  const name = screen.getByLabelText(/^Name/)
  expect(name).toHaveAttribute('readonly')
  expect(calls.at(-1)).toEqual(['PUT', '/me', { name: 'Jana' }])
  await answer(json({}, 409))
  expect(name).toHaveValue('Jana')
  expect(name).not.toHaveAttribute('readonly')
  expect(screen.getByRole('alert')).toBeVisible()
  expect(calls.some(([, path]) => path.startsWith('/marks'))).toBe(false)
})

it('changes nothing without a name', async () => {
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 1' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(calls).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Select photo 1' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
})

it('takes a mark back that the host refuses', async () => {
  answers['GET '] = () => json({ ...GALLERY, me: { name: 'Jana', sent: false } })
  answers['PUT /marks/1'] = () => json({}, 409)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 1' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('not possible any more')
  expect(screen.getByText('0 of 1')).toBeInTheDocument()
})

function markPoint(x = 50) {
  const viewer = within(screen.getByRole('dialog'))
  fireEvent.click(viewer.getByRole('button', { name: 'Point' }))
  const shapes = viewer.getByTestId('shapes')
  shapes.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
  const at = { clientX: x, clientY: 50, pointerId: 1, button: 0 }
  fireEvent.pointerDown(shapes, at)
  fireEvent.pointerUp(shapes, at)
}

it('keeps the compact controls below the photo on a wide, short screen (LAY-1)', async () => {
  vi.stubGlobal('innerWidth', 1100)
  vi.stubGlobal('innerHeight', 430)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const viewer = screen.getByRole('dialog', { name: 'Photo 1 of 2' })
  expect(viewer).toHaveClass('flex-col')
  expect(viewer).not.toHaveClass('lg:flex-row')
  fireEvent.click(within(viewer).getByRole('button', { name: 'Comment on this photo' }))
  expect(within(viewer).getByRole('button', { name: 'Close comments' })).toBeInTheDocument()

  vi.stubGlobal('innerHeight', 800)
  fireEvent(window, new Event('resize'))
  expect(viewer).toHaveClass('flex-row')
  expect(within(viewer).queryByRole('button', { name: 'Close comments' })).toBeNull()
})

it('sends a comment with the marked place, and shows text only as text', async () => {
  answers['GET '] = () => json({ ...GALLERY, me: { name: 'Jana', sent: false } })
  answers['POST /comments'] = () =>
    json({ ...GALLERY.comments[0], id: 2, text: 'Here', mine: true }, 201)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 2' }))
  const viewer = within(screen.getByRole('dialog'))
  expect(viewer.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
  markPoint()
  fireEvent.change(viewer.getByLabelText('Comment on this photo'), { target: { value: 'Here' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  await viewer.findByText('Here')
  expect(calls.at(-1)).toEqual([
    'POST',
    '/comments',
    { number: 2, version: 1, text: 'Here', shape: { kind: 'point', points: [[0.25, 0.5]] } },
  ])
  // The button has lost the focus, but the keys still work.
  ;(document.activeElement as HTMLElement).blur()
  fireEvent.keyDown(document.body, { key: 'Escape', bubbles: true })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByRole('dialog')).toBeNull()
})

async function openPhoto(number = 1) {
  answers['GET '] = () => json(named())
  const { unmount } = render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: `Open photo ${number}` }))
  const dialog = screen.getByRole('dialog')
  return { dialog, viewer: within(dialog), unmount }
}

it('keeps each photo draft and mark across photo changes and closing the viewer', async () => {
  const { dialog, viewer, unmount } = await openPhoto()
  markPoint()
  expect(viewer.getByRole('textbox')).toHaveFocus()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Left' } })
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  expect(viewer.getByRole('textbox')).toHaveValue('')
  expect(viewer.queryByText('Place marked')).toBeNull()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Second' } })
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
  expect(viewer.getByRole('textbox')).toHaveValue('Left')
  expect(viewer.getByRole('textbox')).not.toHaveFocus()
  expect(viewer.getByText('Place marked')).toBeInTheDocument()
  fireEvent.click(viewer.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Open photo 2' }))
  expect(within(screen.getByRole('dialog')).getByRole('textbox')).toHaveValue('Second')
  expect(calls).toHaveLength(1)
  unmount()
  const fresh = await openPhoto()
  expect(fresh.viewer.getByRole('textbox')).toHaveValue('')
  expect(fresh.viewer.queryByText('Place marked')).toBeNull()
})

it('keeps a photo draft when the phone comments sheet closes', async () => {
  vi.stubGlobal('innerWidth', 390)
  const { viewer } = await openPhoto()
  const open = () => fireEvent.click(viewer.getByRole('button', { name: 'Comment on this photo' }))
  open()
  markPoint()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Here' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Close comments' }))
  expect(viewer.queryByRole('textbox')).toBeNull()
  open()
  expect(viewer.getByRole('textbox')).toHaveValue('Here')
  expect(viewer.getByText('Place marked')).toBeInTheDocument()
})

it('clears only the sent photo draft when its answer arrives on another photo', async () => {
  const finish = delayPost('/comments')
  const { dialog, viewer } = await openPhoto()
  markPoint()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'First' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  markPoint(150)
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Second' } })
  await finish(json({ ...GALLERY.comments[0], number: 1, id: 2, text: 'First' }, 201))
  expect(viewer.getByRole('textbox')).toHaveValue('Second')
  expect(viewer.getByText('Place marked')).toBeInTheDocument()
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
  expect(viewer.getByRole('textbox')).toHaveValue('')
  expect(viewer.queryByText('Place marked')).toBeNull()
  expect(viewer.getByText('First')).toBeInTheDocument()
})

it('keeps a newer photo draft and mark when sending finishes', async () => {
  const finish = delayPost('/comments')
  const { viewer } = await openPhoto(2)
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'First' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Second' } })
  markPoint()
  await finish(json({ ...GALLERY.comments[0], id: 2, text: 'First', shape: null }, 201))
  expect(viewer.getByRole('textbox')).toHaveValue('Second')
  expect(viewer.getByText('Place marked')).toBeInTheDocument()
  expect(viewer.getByRole('button', { name: 'Send comment' })).toBeEnabled()
})

it('keeps a pending or failed comment with its photo and retries with the same mark', async () => {
  const finish = delayPost('/comments')
  const { dialog, viewer } = await openPhoto()
  markPoint()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Here' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
  expect(viewer.getByRole('button', { name: 'Sending…' })).toBeDisabled()
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  await finish(json({}, 429))
  expect(viewer.queryByRole('alert')).toBeNull()
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
  expect(viewer.getByRole('alert')).toHaveTextContent('too often')
  expect(viewer.getByRole('textbox')).toHaveValue('Here')
  const body = {
    number: 1,
    version: 1,
    text: 'Here',
    shape: { kind: 'point', points: [[0.25, 0.5]] },
  }
  answers['POST /comments'] = () => json({ ...GALLERY.comments[0], id: 2, ...body }, 201)
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  await viewer.findByText('The comment has arrived.')
  const post = ['POST', '/comments', body]
  expect(calls.slice(1)).toEqual([post, post])
  expect(viewer.getByRole('textbox')).toHaveValue('')
  expect(viewer.queryByText('Place marked')).toBeNull()
})

it('keeps the draft and mark if the displayed photo has been replaced', async () => {
  answers['GET '] = () => json(named({ photos: [{ ...photo(1), version: 3 }], comments: [] }))
  answers['POST /comments'] = () => json({}, 412)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const viewer = within(screen.getByRole('dialog'))
  markPoint()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Here' } })
  fireEvent.click(viewer.getByRole('button', { name: 'Send comment' }))
  expect(await viewer.findByRole('alert')).toHaveTextContent('Reload the gallery.')
  expect(viewer.getByRole('textbox')).toHaveValue('Here')
  expect(viewer.getByText('Place marked')).toBeInTheDocument()
  expect(calls.at(-1)).toEqual([
    'POST',
    '/comments',
    { number: 1, version: 3, text: 'Here', shape: { kind: 'point', points: [[0.25, 0.5]] } },
  ])
})

it('keeps the text but never carries a draft mark onto a replacement photo', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const load = delay('GET ')
  render(<VisitorPage token="secret" />)
  await load(json(named({ complete: false })))
  fireEvent.click(screen.getByRole('button', { name: 'Open photo 1' }))
  const viewer = within(screen.getByRole('dialog'))
  markPoint()
  fireEvent.change(viewer.getByRole('textbox'), { target: { value: 'Here' } })
  expect(viewer.getByLabelText('Marked place +')).toBeInTheDocument()

  const refresh = delay('GET ')
  vi.advanceTimersByTime(3000)
  await refresh(json(named({ photos: [{ ...photo(1), version: 2 }] })))
  expect(viewer.queryByLabelText('Marked place +')).toBeNull()
  expect(viewer.getByRole('textbox')).toHaveValue('Here')
  expect(viewer.getByRole('alert')).toHaveTextContent('This photo has changed.')
  const send = viewer.getByRole('button', { name: 'Send comment' })
  expect(send).toBeDisabled()
  fireEvent.click(viewer.getByRole('button', { name: 'Remove the mark' }))
  markPoint(150)
  answers['POST /comments'] = () => json({ ...GALLERY.comments[0], number: 1, text: 'Here' }, 201)
  fireEvent.click(send)
  await viewer.findByText('The comment has arrived.')
  expect(calls.at(-1)).toEqual([
    'POST',
    '/comments',
    { number: 1, version: 2, text: 'Here', shape: { kind: 'point', points: [[0.75, 0.5]] } },
  ])
})

it('keeps a newer draft about the whole gallery when a comment arrives', async () => {
  answers['GET '] = () => json(named())
  const finish = delayPost('/comments')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByText('About the whole gallery'))
  const field = screen.getByRole('textbox', { name: 'Write to the photographer' })
  fireEvent.change(field, { target: { value: 'First' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send comment' }))
  fireEvent.change(field, { target: { value: 'Second' } })
  await finish(json({ ...GALLERY.comments[0], number: null, text: 'First', shape: null }, 201))
  expect(screen.getByText('First')).toBeInTheDocument()
  expect(field).toHaveValue('Second')
})

it('keeps the selection message on closing and protects it during a slow send', async () => {
  answers['GET '] = () => json(named({ photos: [{ ...photo(1), chosen: true }] }))
  const finish = delayPost('/send')
  render(<VisitorPage token="secret" />)
  const send = await screen.findByRole('button', { name: 'Send selection' })
  fireEvent.click(send)
  fireEvent.change(screen.getByLabelText(/^Message/), { target: { value: 'Thanks' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(send)
  const message = screen.getByLabelText(/^Message/)
  expect(message).toHaveValue('Thanks')
  fireEvent.click(screen.getByRole('button', { name: 'Send 1 photo' }))
  expect(message).toHaveProperty('readOnly', true)
  await finish(json({}, 429))
  expect(screen.getByRole('alert')).toHaveTextContent('too often')
  expect(message).toHaveValue('Thanks')
  expect(message).toHaveProperty('readOnly', false)
})

it('asks before taking back an open comment of this visitor and allows a retry', async () => {
  const other = GALLERY.comments[0]
  const mine = { ...other, id: 2, name: 'Jana', text: 'Here', mine: true }
  answers['GET '] = () =>
    json(named({ comments: [other, mine, { ...mine, id: 3, text: 'Finished', done: true }] }))
  answers['DELETE /comments/2'] = () => json({}, 429)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 2' }))
  const viewer = within(screen.getByRole('dialog'))
  const ask = () => fireEvent.click(viewer.getByRole('button', { name: /^Take back/ }))
  ask()
  expect(calls.filter(([method]) => method === 'DELETE')).toEqual([])
  const keep = viewer.getByRole('button', { name: 'Keep' })
  expect(keep).toHaveFocus()
  fireEvent.click(keep)
  expect(viewer.queryByRole('alert')).toBeNull()
  ask()
  expect(viewer.getByRole('alert')).toHaveTextContent(
    'This comment and its mark will be deleted for good.'
  )
  const remove = viewer.getByRole('button', { name: 'Delete comment' })
  fireEvent.click(remove)
  expect(remove).toBeDisabled()
  expect(await viewer.findByText(/That was too often/)).toBeInTheDocument()
  expect(viewer.getByText('Here')).toBeInTheDocument()
  answers['DELETE /comments/2'] = done
  fireEvent.click(viewer.getByRole('button', { name: 'Delete comment' }))
  await waitFor(() => expect(viewer.queryByText('Here')).toBeNull())
  expect(viewer.getByText('Finished')).toBeInTheDocument()
  expect(viewer.queryByRole('alert')).toBeNull()
  expect(calls.slice(1)).toEqual([
    ['DELETE', '/comments/2', undefined],
    ['DELETE', '/comments/2', undefined],
  ])
})

it('shows nothing before the password', async () => {
  answers['GET '] = () => json({}, 403)
  answers['POST /visit'] = () => json({}, 400)
  render(<VisitorPage token="secret" />)
  fireEvent.change(await screen.findByLabelText(/^Password/), { target: { value: 'wrong' } })
  fireEvent.click(screen.getByRole('button', { name: 'Show the photos' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('not the password')
  answers['POST /visit'] = done
  answers['GET '] = () => json(GALLERY)
  fireEvent.click(screen.getByRole('button', { name: 'Show the photos' }))
  await screen.findByRole('heading', { name: 'Coast' })
})

it('opens no other addresses than websites', async () => {
  answers['GET '] = () =>
    json({ ...GALLERY, imprint: 'javascript:alert(1)', privacy: 'https://example.com' })
  render(<VisitorPage token="secret" />)
  await screen.findByRole('link', { name: 'Privacy' })
  expect(screen.queryByRole('link', { name: 'Imprint' })).toBeNull()
})

const named = (more: Partial<Gallery> = {}) => ({
  ...GALLERY,
  me: { name: 'Jana', sent: false },
  photos: [1, 2, 3, 4].map(photo),
  ...more,
})
const pressed = () =>
  screen
    .getAllByRole('button', { name: /^Select photo/ })
    .map((button) => button.getAttribute('aria-pressed') === 'true')

it('keeps the displayed version with each queued photo until both choices arrive', async () => {
  answers['GET '] = () => json(named({ photos: [photo(1), { ...photo(2), version: 3 }] }))
  const first = delay('PUT /marks/1')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 2' }))
  await screen.findByText('2 of 1')
  const send = screen.getByRole('button', { name: 'Send selection' })
  expect(send).toBeDisabled()
  expect(calls.map(([, path]) => path)).toEqual(['', '/marks/1'])
  await first(done())
  await waitFor(() => expect(send).toBeEnabled())
  expect(calls.slice(1)).toEqual([
    ['PUT', '/marks/1', { chosen: true, stars: 0, version: 1 }],
    ['PUT', '/marks/2', { chosen: true, stars: 0, version: 3 }],
  ])
})

it('keeps older annotations off a new photo and warns about a stale rating', async () => {
  answers['GET '] = () =>
    json(
      named({
        photos: [{ ...photo(2), version: 2 }],
        comments: [{ ...GALLERY.comments[0], version: 1 }],
      })
    )
  answers['PUT /marks/2'] = () => json({}, 412)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 2' }))
  const viewer = within(screen.getByRole('dialog'))
  expect(viewer.getByText('On an earlier version of this photo')).toBeInTheDocument()
  expect(viewer.queryByLabelText('Show place 1')).toBeNull()
  const star = viewer.getByRole('button', { name: '1 star' })
  fireEvent.click(star)
  const alert = await viewer.findByRole('alert')
  expect(alert).toHaveTextContent('Reload the gallery.')
  expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull()
  expect(star).toHaveAttribute('aria-pressed', 'false')
  expect(calls.at(-1)).toEqual(['PUT', '/marks/2', { chosen: false, stars: 1, version: 2 }])
})

it('cannot send the first photo alone while saving the second one', async () => {
  answers['GET '] = () => json(named({ photos: [{ ...photo(1), chosen: true }, photo(2)] }))
  const finish = delay('PUT /marks/2')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 2' }))
  await screen.findByText('2 of 1')
  const send = screen.getByRole('button', { name: 'Send selection' })
  expect(send).toBeDisabled()
  expect(screen.getByText('Saving changes…')).toBeInTheDocument()
  fireEvent.click(send)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(calls.map(([, path]) => path)).toEqual(['', '/marks/2'])
  await finish(done())
  expect(send).toBeEnabled()
  fireEvent.click(send)
  fireEvent.click(screen.getByRole('button', { name: 'Send 2 photos' }))
  expect(await screen.findByRole('dialog', { name: 'Selection sent' })).toHaveTextContent(
    '2 photos'
  )
  expect(calls.at(-1)).toEqual(['POST', '/send', { message: '' }])
})

it('keeps a later tap ahead of a slow bulk reply and waits for both saves', async () => {
  answers['GET '] = () => json(named())
  const all = delay('PUT /marks')
  const second = delay('PUT /marks/2')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select all (4)' }))
  await screen.findByText('4 of 1')
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 2' }))
  await screen.findByText('3 of 1')
  const send = screen.getByRole('button', { name: /Send selection/ })
  expect(send).toBeDisabled()
  expect(calls.slice(1)).toEqual([['PUT', '/marks', { numbers: [1, 2, 3, 4], chosen: true }]])
  await all(done())
  expect(calls.at(-1)).toEqual(['PUT', '/marks/2', { chosen: false, stars: 0, version: 1 }])
  expect(send).toBeDisabled()
  await second(done())
  expect(pressed()).toEqual([true, false, true, true])
  expect(send).toBeEnabled()
})

it('ignores a late refresh and does not poll over a pending selection', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const load = delay('GET ')
  const finish = delay('PUT /marks/1')
  render(<VisitorPage token="secret" />)
  // Flush the effect that starts polling before advancing the clock.
  await load(json(named({ complete: false })))
  const select = screen.getByRole('button', { name: 'Select photo 1' })
  const refresh = delay('GET ')
  vi.advanceTimersByTime(3000)
  expect(calls.map(([, path]) => path)).toEqual(['', ''])
  fireEvent.click(select)
  expect(screen.getByText('1 of 1')).toBeInTheDocument()
  await refresh(json(named({ complete: false, title: 'Stale gallery' })))
  expect(screen.getByRole('heading', { name: 'Coast' })).toBeInTheDocument()
  vi.advanceTimersByTime(3000)
  expect(calls.map(([, path]) => path)).toEqual(['', '', '/marks/1'])
  expect(select).toHaveAttribute('aria-pressed', 'true')
  await finish(done())
  expect(select).toHaveAttribute('aria-pressed', 'true')
  const next = delay('GET ')
  vi.advanceTimersByTime(3000)
  expect(calls.map(([, path]) => path)).toEqual(['', '', '/marks/1', ''])
  await next(json(named({ complete: true, photos: [{ ...photo(1), chosen: true }, photo(2)] })))
  expect(pressed()).toEqual([true, false])
})

it('offers a retry in the open photo when saving stars fails', async () => {
  vi.stubGlobal('innerWidth', 1440)
  answers['GET '] = () => json(named())
  answers['PUT /marks/1'] = () => json({}, 503)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const viewer = within(screen.getByRole('dialog'))
  fireEvent.click(viewer.getByRole('button', { name: '4 stars' }))
  const alert = await screen.findByRole('alert')
  expect(viewer.getByRole('alert')).toBe(alert)
  const send = screen.getByRole('button', { name: /Send selection/ })
  expect(send).toBeDisabled()
  const retry = delay('PUT /marks/1')
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
  expect(viewer.getByText('Saving changes…')).toHaveAttribute('role', 'status')
  expect(send).toBeDisabled()
  await retry(done())
  expect(send).toBeEnabled()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(viewer.getByRole('button', { name: '4 stars' })).toHaveAttribute('aria-pressed', 'true')
  expect(calls.slice(1)).toEqual([
    ['PUT', '/marks/1', { chosen: false, stars: 4, version: 1 }],
    ['PUT', '/marks/1', { chosen: false, stars: 4, version: 1 }],
  ])
})

it('retries a refused rating without replacing a later choice of the same photo', async () => {
  answers['GET '] = () => json(named())
  const first = delay('PUT /marks/1')
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const viewer = within(screen.getByRole('dialog'))
  fireEvent.click(viewer.getByRole('button', { name: '5 stars' }))
  fireEvent.click(viewer.getByRole('button', { name: 'Select' }))
  await first(json({}, 429))
  expect(viewer.getByRole('button', { name: 'Selected' })).toHaveAttribute('aria-pressed', 'true')
  expect(viewer.getByRole('alert')).toHaveTextContent('too often')
  answers['PUT /marks/1'] = done
  fireEvent.click(viewer.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /Send selection/ })).toBeEnabled())
  expect(calls.slice(1)).toEqual([
    ['PUT', '/marks/1', { chosen: false, stars: 5, version: 1 }],
    ['PUT', '/marks/1', { chosen: false, stars: 5, version: 1 }],
    ['PUT', '/marks/1', { chosen: true, stars: 5, version: 1 }],
  ])
})

it('keeps an unconfirmed selection and its retry visible on a phone and back in the grid', async () => {
  vi.stubGlobal('innerWidth', 390)
  setTexts(texts)
  answers['GET '] = () => json(named())
  answers['PUT /marks/1'] = () => Promise.reject(new TypeError())
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Foto 1 öffnen' }))
  const dialog = screen.getByRole('dialog')
  const viewer = within(dialog)
  fireEvent.click(viewer.getByRole('button', { name: 'Auswählen' }))
  expect(await viewer.findByRole('alert')).toHaveTextContent('Keine Verbindung')
  expect(viewer.getByRole('button', { name: 'Ausgewählt' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.keyDown(dialog, { key: 'f' })
  expect(viewer.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
  fireEvent.keyDown(dialog, { key: 'f' })
  expect(viewer.getByRole('button', { name: 'Erneut versuchen' })).toBeVisible()
  fireEvent.click(viewer.getByRole('button', { name: 'Kommentar zu diesem Foto' }))
  expect(viewer.getByRole('button', { name: 'Erneut versuchen' })).toBeInTheDocument()
  fireEvent.click(viewer.getByRole('button', { name: 'Schließen' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const send = screen.getByRole('button', { name: 'Auswahl senden' })
  expect(send).toBeDisabled()
  answers['PUT /marks/1'] = done
  fireEvent.click(
    within(screen.getByRole('alert')).getByRole('button', { name: 'Erneut versuchen' })
  )
  await waitFor(() => expect(send).toBeEnabled())
  expect(screen.getByText('1 von 1')).toBeInTheDocument()
})

const portrait = {
  cover: 1,
  photos: [{ ...photo(1), height: 450, bytes: 515072 }],
  comments: [],
  text: 'Thank you!',
  ends_at: '2030-01-29T12:00:00Z',
}

it('opens and selects the only photo right on its preview, without group actions (PHOTO-12)', async () => {
  const sender = 'A studio with a name too long for a narrow screen'
  answers['GET '] = () => json(named({ ...portrait, sender }))
  const { container } = render(<VisitorPage token="secret" />)
  const open = await screen.findByRole('button', { name: 'Open photo 1' })
  expect(container.querySelectorAll('img')).toHaveLength(1)
  const image = open.querySelector('img')
  expect(image).toHaveAttribute('src', '/v1/shared/secret/photos/1/preview?v=1')
  expect(image).toHaveClass('object-contain')
  expect(screen.getByRole('heading', { name: 'Coast' }).closest('header')).toHaveTextContent(sender)
  expect(screen.getByText('Thank you!')).toBeVisible()
  expect(screen.getAllByText(/available until/i)).toHaveLength(1)
  expect(screen.queryByRole('group', { name: 'Which photos' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
  expect(screen.getByRole('link')).toHaveClass('btn--secondary')
  const send = screen.getByRole('button', { name: 'Send selection' })
  expect(send).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 1' }))
  await waitFor(() => expect(send).toBeEnabled())
  fireEvent.click(send)
  expect(screen.getByRole('dialog')).toHaveAccessibleName(`Send selection to ${sender}`)
})

it('offers a direct file and a full viewer for a one-photo delivery', async () => {
  answers['GET '] = () =>
    json(named({ ...portrait, selection: false, stars: false, comments_allowed: false }))
  render(<VisitorPage token="secret" />)
  const link = await screen.findByRole('link', { name: 'Download photo (503 KB)' })
  expect(link).toHaveClass('btn--primary')
  expect(link).toHaveAttribute('href', '/v1/shared/secret/photos/1/download?v=1')
  expect(screen.queryByRole('button', { name: /Select/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open photo 1' }))
  const viewer = screen.getByRole('dialog')
  expect(viewer.querySelector('aside')).toBeNull()
  fireEvent.keyDown(viewer, { key: ' ' })
  expect(screen.queryByText(/Download selected/)).toBeNull()
})

it('keeps the series in order below a different cover and opens it at its position', async () => {
  answers['GET '] = () => json(named({ cover: 3 }))
  render(<VisitorPage token="secret" />)
  const cover = await screen.findByRole('button', { name: 'Open cover photo' })
  expect(
    screen
      .getAllByRole('button', { name: /^Open photo/ })
      .map((button) => button.getAttribute('aria-label'))
  ).toEqual([1, 2, 3, 4].map((number) => `Open photo ${number}`))
  fireEvent.click(cover)
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Photo 3 of 4')
})

it('retries a failed opening photo without duplicating the first thumbnail (PHOTO-7)', async () => {
  answers['GET '] = () => json(named({ cover: 1 }))
  const { container } = render(<VisitorPage token="secret" />)
  const open = await screen.findByRole('button', { name: 'Open photo 1' })
  expect(container.querySelectorAll('img')).toHaveLength(4)
  fireEvent.error(open.querySelector('img')!)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load photo 1.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.getByRole('button', { name: 'Open photo 1' }).querySelector('img')).toHaveAttribute(
    'src',
    '/v1/shared/secret/photos/1/preview?v=1'
  )
})

it.each(['Selected 0', 'With comments 0'])(
  'returns from %s without trying to select hidden photos (FB-12)',
  async (filter) => {
    answers['GET '] = () => json(named({ comments: [] }))
    render(<VisitorPage token="secret" />)
    fireEvent.click(await screen.findByText(filter))
    const message =
      filter === 'Selected 0' ? 'Nothing selected yet.' : 'No photo has a comment yet.'
    expect(screen.getByRole('heading', { name: message }).closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Open photo/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getAllByRole('button', { name: /Open photo/ })).toHaveLength(4)
  }
)

it('leaves selection mode when the last matching photo is deselected', async () => {
  answers['GET '] = () => json(named({ photos: [{ ...photo(1), chosen: true }, photo(2)] }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByText('Selected 1'))
  fireEvent.click(screen.getByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 1' }))
  await screen.findByRole('button', { name: 'Clear filters' })
  fireEvent.click(screen.getByText('All 2'))
  expect(screen.getByRole('button', { name: 'Open photo 1' })).toBeInTheDocument()
})

it('preserves a draft and focus when the next photo arrives', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  try {
    answers['GET '] = () => json(named({ ...portrait, complete: false }))
    await act(async () => {
      render(<VisitorPage token="secret" />)
    })
    fireEvent.click(screen.getByText('About the whole gallery'))
    const field = screen.getByRole('textbox', { name: 'Write to the photographer' })
    field.focus()
    fireEvent.change(field, { target: { value: 'My draft' } })
    answers['GET '] = () => json(named())
    await act(async () => {
      await vi.advanceTimersToNextTimerAsync()
    })
    expect(screen.getByText('All 4')).toBeInTheDocument()
    expect(field).toHaveFocus()
    expect(field).toHaveValue('My draft')
  } finally {
    vi.useRealTimers()
  }
})

it('keeps the comment label and one main action even while selecting (FORM-1, BTN-1)', async () => {
  const { container } = render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByText('About the whole gallery'))
  const field = screen.getByRole('textbox', { name: 'Write to the photographer' })
  fireEvent.change(field, { target: { value: 'A note' } })
  expect(screen.getByText('Write to the photographer')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Send comment' })).toHaveClass('btn--secondary')
  expect(screen.getByRole('button', { name: 'Done' })).toHaveClass('btn--secondary')
  expect(container.querySelectorAll('.btn--primary')).toHaveLength(1)
})

it('selects by tapping the photos, and many with one request', async () => {
  answers['GET '] = () => json(named())
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
  // The whole photo is the button now.
  expect(screen.queryByRole('button', { name: 'Open photo 1' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 1' }))
  await waitFor(() => expect(pressed()[0]).toBe(true))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 3' }), { shiftKey: true })
  await waitFor(() => expect(pressed()).toEqual([true, true, true, false]))
  fireEvent.click(screen.getByRole('button', { name: 'Select all (4)' }))
  await waitFor(() => expect(pressed()).toEqual([true, true, true, true]))
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection (4)' }))
  await waitFor(() => expect(pressed()).toEqual([false, false, false, false]))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(pressed()).toEqual([true, true, true, true]))
  await waitFor(() =>
    expect(calls.slice(1)).toEqual([
      ['PUT', '/marks/1', { chosen: true, stars: 0, version: 1 }],
      ['PUT', '/marks', { numbers: [2, 3], chosen: true }],
      ['PUT', '/marks', { numbers: [4], chosen: true }],
      ['PUT', '/marks', { numbers: [1, 2, 3, 4], chosen: false }],
      ['PUT', '/marks', { numbers: [1, 2, 3, 4], chosen: true }],
    ])
  )
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByRole('button', { name: 'Open photo 1' })).toBeInTheDocument()
})

it('uses the latest tap as the start of a backwards range', async () => {
  answers['GET '] = () => json(named())
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 4' }), { shiftKey: true })
  await waitFor(() => expect(pressed()).toEqual([false, false, false, true]))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 2' }), { shiftKey: true })
  await waitFor(() => expect(pressed()).toEqual([false, true, true, true]))
  expect(calls.slice(1)).toEqual([
    ['PUT', '/marks/4', { chosen: true, stars: 0, version: 1 }],
    ['PUT', '/marks', { numbers: [2, 3], chosen: true }],
  ])
})

it('clears only selected photos visible under the comments filter', async () => {
  answers['GET '] = () =>
    json(named({ photos: [1, 2].map((n) => ({ ...photo(n), chosen: true })) }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByText('With comments 1'))
  fireEvent.click(screen.getByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection (1)' }))
  await waitFor(() =>
    expect(calls).toContainEqual(['PUT', '/marks', { numbers: [2], chosen: false }])
  )
  expect(screen.getByText('Selected 1')).toBeInTheDocument()
})

it('takes many marks back that the host refuses', async () => {
  answers['GET '] = () =>
    json(named({ photos: [photo(7), { ...photo(1), chosen: true }, photo(2)] }))
  answers['PUT /marks'] = () => json({}, 429)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select all (3)' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('too often')
  expect(calls).toContainEqual(['PUT', '/marks', { numbers: [7, 2], chosen: true }])
  await waitFor(() => expect(pressed()).toEqual([false, true, false]))
})

it('offers both directions and five full touch targets on a phone', async () => {
  vi.stubGlobal('innerWidth', 360)
  answers['GET '] = () => json(named())
  render(<VisitorPage token="secret" />)
  const tile = await screen.findByRole('button', { name: 'Open photo 2' })
  tile.focus()
  fireEvent.click(tile)
  const dialog = screen.getByRole('dialog')
  const viewer = within(dialog)
  expect(dialog).toHaveFocus()
  expect(viewer.getByText('Studio')).toBeVisible()
  const stars = viewer.getAllByRole('button', { name: /^\d stars?$/ })
  expect(stars).toHaveLength(5)
  for (const star of stars) expect(star).toHaveClass('icon-button')
  const previous = viewer.getByRole('button', { name: 'Previous photo' })
  const next = viewer.getByRole('button', { name: 'Next photo' })
  for (const arrow of [previous, next]) expect(arrow).not.toHaveClass('max-lg:hidden')
  fireEvent.click(next)
  expect(dialog).toHaveAccessibleName('Photo 3 of 4')
  fireEvent.click(previous)
  previous.focus()
  fireEvent.click(previous)
  expect(dialog).toHaveAccessibleName('Photo 1 of 4')
  expect(viewer.queryByRole('button', { name: 'Previous photo' })).toBeNull()
  expect(dialog).toHaveFocus()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  await waitFor(() => expect(tile).toHaveFocus())
})

it('hides the entire viewer interface on a tap, keeping only navigation and a way back', async () => {
  vi.stubGlobal('innerWidth', 360)
  answers['GET '] = () => json(named())
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 2' }))
  const dialog = screen.getByRole('dialog')
  const viewer = within(dialog)
  const area = viewer.getByTestId('photo-area')
  const tap = (clientX: number, pointerType = 'touch') => {
    const finger = { pointerType, pointerId: 1, button: 0, clientX, clientY: 100 }
    fireEvent.pointerDown(area, finger)
    fireEvent.pointerUp(area, finger)
    act(() => vi.advanceTimersByTime(DOUBLE_TAP_MS))
  }
  vi.useFakeTimers()
  try {
    viewer.getByRole('button', { name: '3 stars' }).focus()
    tap(100)
    expect(dialog).toHaveFocus()
    expect(viewer.queryByRole('button')).toBeNull()
    expect(viewer.queryByRole('link')).toBeNull()
    expect(viewer.queryByText('Studio')).toBeNull()
    await act(async () => {
      fireEvent.keyDown(dialog, { key: ' ' })
    })
    expect(calls).toHaveLength(1)
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(dialog).toHaveAccessibleName('Photo 3 of 4')
    expect(viewer.queryByRole('button')).toBeNull()
    tap(200)
    expect(viewer.getByRole('button', { name: 'Next photo' })).toBeVisible()
    fireEvent.click(viewer.getByRole('button', { name: 'Only the photo' }))
    tap(100, 'mouse')
    expect(viewer.getByRole('button', { name: 'Close' })).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

it('keeps focus in the viewer and restores the panel after Only the photo', async () => {
  answers['GET '] = () => json(named({ sender: undefined }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const dialog = screen.getByRole('dialog')
  const viewer = within(dialog)
  expect(viewer.queryByText(/Studio|Jana|Photographer/)).toBeNull()
  const field = viewer.getByRole('textbox')
  fireEvent.change(field, { target: { value: 'A few words' } })
  fireEvent.keyDown(field, { key: 'f' })
  const only = () => viewer.getByRole('button', { name: 'Only the photo' })
  only().focus()
  fireEvent.click(only())
  expect(dialog).toHaveFocus()
  expect(viewer.queryByRole('button')).toBeNull()
  expect(viewer.queryByRole('textbox')).toBeNull()
  expect(field.closest('[inert]')).not.toBeNull()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(viewer.getByRole('textbox')).toHaveValue('A few words')
  fireEvent.keyDown(dialog, { key: 'F' })
  expect(viewer.queryByRole('link')).toBeNull()
  fireEvent.keyDown(dialog, { key: 'f' })
  expect(only()).toBeVisible()
  fireEvent.keyDown(dialog, { key: 'f' })
  expect(fireEvent.keyDown(dialog, { key: 'Tab' })).toBe(false)
  expect(only()).toBeVisible()
  expect(dialog).toHaveFocus()
})

it('keeps the filtered photos in the viewer when one is deselected', async () => {
  answers['GET '] = () =>
    json(named({ photos: [1, 2, 3].map((n) => ({ ...photo(n), chosen: n !== 2 })) }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByText('Selected 2'))
  fireEvent.click(screen.getByRole('button', { name: 'Open photo 1' }))
  const viewer = screen.getByRole('dialog', { name: 'Photo 1 of 2' })
  fireEvent.keyDown(viewer, { key: ' ' })
  await waitFor(() =>
    expect(calls).toContainEqual(['PUT', '/marks/1', { chosen: false, stars: 0, version: 1 }])
  )
  fireEvent.keyDown(viewer, { key: 'ArrowRight' })
  expect(viewer).toHaveAccessibleName('Photo 2 of 2')
  expect(within(viewer).getByRole('button', { name: 'Selected' })).toBeInTheDocument()
})

it('selects the open photo with the space bar', async () => {
  answers['GET '] = () => json(named())
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
  const viewer = screen.getByRole('dialog')
  fireEvent.keyDown(viewer, { key: ' ' })
  expect(await within(viewer).findByRole('button', { name: 'Selected' })).toBeInTheDocument()
  // In a text it is a space.
  fireEvent.keyDown(within(viewer).getByLabelText('Comment on this photo'), { key: ' ' })
  // On a button that was reached with the keys, it presses this button.
  fireEvent.keyDown(within(viewer).getByRole('button', { name: 'Close' }), { key: ' ' })
  expect(within(viewer).getByRole('button', { name: 'Selected' })).toBeInTheDocument()
  expect(calls).toHaveLength(2)
})

it('says what to do, until it is closed', async () => {
  const { unmount } = render(<VisitorPage token="secret" />)
  const guide = within(await screen.findByRole('region', { name: 'How to select' }))
  expect(guide.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
    'Tap the circle to select a photo. 1 photo is agreed.',
    'Open a photo to give it stars, write a wish or mark a place.',
    'Tap Send selection at the bottom.',
  ])
  fireEvent.click(guide.getByText('How to select'))
  await waitFor(() => expect(localStorage.getItem('arciva-visitor-knows-selection')).toBe('1'))
  unmount()
  render(<VisitorPage token="secret" />)
  const summary = await screen.findByText('How to select')
  expect(summary.closest('details')).not.toHaveAttribute('open')
  fireEvent.click(summary)
  expect(summary.closest('details')).toHaveAttribute('open')
})

it('has other words where nothing can be selected', async () => {
  answers['GET '] = () => json(named({ selection: false, downloads: null, stars: false }))
  const { unmount } = render(<VisitorPage token="secret" />)
  expect(await screen.findByRole('region', { name: 'How to give feedback' })).toHaveTextContent(
    'Everything arrives at Studio at once.'
  )
  expect(screen.queryByRole('button', { name: /Send selection/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
  unmount()
  answers['GET '] = () =>
    json(named({ selection: false, downloads: null, stars: false, comments_allowed: false }))
  render(<VisitorPage token="secret" />)
  await screen.findByRole('heading', { name: 'Coast' })
  expect(screen.queryByRole('region', { name: /^How to/ })).toBeNull()
})

it('says what sending means, and that it has worked', async () => {
  answers['GET '] = () => json(named({ photos: [{ ...photo(1), chosen: true }, photo(2)] }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Send selection' }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByText(/^Studio then sees your 1 photo and your comments/)).toBeInTheDocument()
  expect(dialog.getByText(/cannot change the selection any more/)).toBeInTheDocument()
  fireEvent.change(dialog.getByLabelText(/^Message/), { target: { value: 'Thanks' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Send 1 photo' }))
  await screen.findByRole('dialog', { name: 'Selection sent' })
  expect(calls.at(-1)).toEqual(['POST', '/send', { message: 'Thanks' }])
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByText(/^Selection sent on/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Send selection/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'How to select' })).toBeNull()
})

it('can be ended with comments alone', async () => {
  answers['GET '] = () => json(named())
  const { unmount } = render(<VisitorPage token="secret" />)
  // The comment that is there is of somebody else.
  expect(await screen.findByRole('button', { name: /Send selection/ })).toBeDisabled()
  unmount()
  answers['GET '] = () => json(named({ comments: [{ ...GALLERY.comments[0], mine: true }] }))
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: /Send selection/ }))
  expect(screen.getByText(/^You have selected no photos\. Studio has your/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Send without photos' }))
  await screen.findByRole('dialog', { name: 'Selection sent' })
})

it('downloads all photos or the selected ones, and says how much it is', async () => {
  const photos = [1, 2, 3].map((number) => ({ ...photo(number), bytes: 2_000_000 }))
  photos[1].chosen = true
  photos[2].chosen = true
  answers['GET '] = () => json(named({ photos }))
  render(<VisitorPage token="secret" />)
  expect(
    await screen.findByRole('link', { name: /^Download all \(3 photos, 5\.72 MB\)$/ })
  ).toHaveAttribute('href', '/v1/shared/secret/download')
  expect(
    screen.getByRole('link', { name: /^Download selected \(2 photos, 3\.81 MB\)$/ })
  ).toHaveAttribute('href', '/v1/shared/secret/download?numbers=2,3')
})

it('selects for a download without a name and without telling anybody', async () => {
  answers['GET '] = () =>
    json({ ...GALLERY, selection: false, stars: false, comments_allowed: false, comments: [] })
  render(<VisitorPage token="secret" />)
  expect(await screen.findByRole('region', { name: 'Your photos are ready' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Select' }))
  fireEvent.click(screen.getByRole('button', { name: 'Select all (2)' }))
  expect(await screen.findByRole('link', { name: 'Download selected (2 photos)' })).toHaveAttribute(
    'href',
    '/v1/shared/secret/download?numbers=1,2'
  )
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 1' }))
  // One photo needs no ZIP.
  expect(screen.getByRole('link', { name: 'Download selected (1 photo)' })).toHaveAttribute(
    'href',
    '/v1/shared/secret/photos/2/download?v=1'
  )
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(calls).toHaveLength(1)
})

it('offers no download while photos are added', async () => {
  answers['GET '] = () => json(named({ complete: false, selection: false }))
  render(<VisitorPage token="secret" />)
  await screen.findByRole('heading', { name: 'Coast' })
  expect(screen.queryByRole('link', { name: /Download/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
})

it('has all its texts in the one file that visitors load', () => {
  const shared = [
    'components/DeleteQuestion.tsx',
    'components/modals/ModalShell.tsx',
    'components/DialogHeader.tsx',
    'features/hub/components/ZoomablePhoto.tsx',
  ]
  const own = Object.keys(SOURCES).filter((path) => path.startsWith('visitor/'))
  const used = [...own, ...shared].flatMap(textsOf)
  expect(used.filter((text) => !(text in texts))).toEqual([])
})

it('says that downloads pause, and shows the photos all the same', async () => {
  answers['GET '] = () => json({ ...GALLERY, downloads_paused: true })
  render(<VisitorPage token="secret" />)
  expect(await screen.findByText(/download the photos again tomorrow/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Download/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open photo 1' })).toBeInTheDocument()
})
