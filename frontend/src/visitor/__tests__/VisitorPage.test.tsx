import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import texts from '../../locales/de/visitor'
import { SOURCES, textsOf } from '../../locales/__tests__/sources'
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
  expect(calls.slice(1)).toEqual([
    ['PUT', '/me', { name: 'Jana' }],
    ['PUT', '/marks/1', { chosen: true, stars: 0, version: 1 }],
    ['PUT', '/marks/2', { chosen: true, stars: 0, version: 1 }],
  ])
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

it('writes in tap order and waits before letting the visitor send', async () => {
  answers['GET '] = () => json(named())
  let finish: (value: Response) => void = () => {}
  answers['PUT /marks/1'] = () =>
    new Promise<Response>((resolve) => {
      finish = resolve
    })
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select photo 1' }))
  await waitFor(() => expect(pressed()[0]).toBe(true))
  fireEvent.click(screen.getByRole('button', { name: 'Select photo 2' }))
  await waitFor(() => expect(pressed()[1]).toBe(true))
  const send = screen.getByRole('button', { name: 'Send selection to Studio' })
  expect(send).toBeDisabled()
  expect(calls.map(([, path]) => path)).toEqual(['', '/marks/1'])
  finish(done())
  await waitFor(() => expect(send).toBeEnabled())
  expect(calls.map(([, path]) => path)).toEqual(['', '/marks/1', '/marks/2'])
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
  expect(await viewer.findByRole('alert')).toHaveTextContent('Reload the gallery.')
  expect(star).toHaveAttribute('aria-pressed', 'false')
  expect(calls.at(-1)).toEqual(['PUT', '/marks/2', { chosen: false, stars: 1, version: 2 }])
})

it('sends a comment with the marked place, and shows text only as text', async () => {
  answers['GET '] = () => json({ ...GALLERY, me: { name: 'Jana', sent: false } })
  answers['POST /comments'] = () =>
    json({ ...GALLERY.comments[0], id: 2, text: 'Here', mine: true }, 201)
  render(<VisitorPage token="secret" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open photo 2' }))
  const viewer = within(screen.getByRole('dialog'))
  expect(viewer.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
  fireEvent.click(viewer.getByRole('button', { name: 'Point' }))
  const shapes = viewer.getByTestId('shapes')
  shapes.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
  const at = { clientX: 50, clientY: 50, pointerId: 1, button: 0 }
  fireEvent.pointerDown(shapes, at)
  fireEvent.pointerUp(shapes, at)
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
