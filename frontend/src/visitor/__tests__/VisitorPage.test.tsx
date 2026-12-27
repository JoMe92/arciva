import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
let answers: Record<string, () => Response>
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
afterEach(() => vi.unstubAllGlobals())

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
    ['PUT', '/marks/1', { chosen: true, stars: 0 }],
    ['PUT', '/marks/2', { chosen: true, stars: 0 }],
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
    { number: 2, text: 'Here', shape: { kind: 'point', points: [[0.25, 0.5]] } },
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
