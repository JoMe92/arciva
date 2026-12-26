import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from '../../../shared/library/__tests__/fakePhone'
import { FakeServer } from '../../../shared/library/__tests__/fakeServer'
import { openLibrary, startLibrary } from '../../../shared/library'
import PhoneLeftovers from '../PhoneLeftovers'
import PhoneQuestions from '../PhoneQuestions'

configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 30_000 })

const P = idOf('aaaa')
const [ONE, TWO, THREE] = ['1111', '2222', '3333'].map(idOf)
let phone: FakePhone

beforeAll(() => {
  phone = new FakePhone()
  startLibrary()
})
beforeEach(async () => {
  for (const table of ['photos', 'projects', 'inProjects', 'changes', 'facts'])
    phone.db.exec(`DELETE FROM ${table}`)
  new FakeServer().project(P)
  await openLibrary('account')
  phone.db.exec(
    `INSERT INTO projects (id, scope, title, confirmed) VALUES ('${P}', 'server account', 'Trip', 1)`
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** With stars that no server has. */
const rated = (id: string, seed: object = {}, scope = 'server account') => {
  phone.photo({ id, scope, ...seed })
  phone.db.exec(`INSERT INTO inProjects (project, photo, rating) VALUES ('${P}', '${id}', 4)`)
  phone.db.exec(
    `INSERT INTO changes (id, scope, kind, project, photo, at)
     VALUES ('c-${id}', '${scope}', 'phone-marks', '${P}', '${id}', 1)`
  )
}
const count = (table: string, where: string) =>
  phone.rows<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE ${where}`)[0].n

const show = (page: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>
  )

it('shows nothing if nothing waits', async () => {
  const { container } = show(
    <>
      <PhoneQuestions />
      <PhoneLeftovers />
    </>
  )
  await new Promise((done) => setTimeout(done, 200))
  expect(container).toBeEmptyDOMElement()
})

it('says how many changes wait, and why', async () => {
  rated(ONE)
  rated(TWO)
  phone.db.exec(`UPDATE projects SET gone = 0`)
  show(<PhoneLeftovers />)
  const card = await screen.findByRole('region', { name: 'Changes that wait' })
  expect(card).toHaveTextContent('stars or edits of 2 photos')
  expect(card).toHaveTextContent('2 photos: Sent as soon as the photos are backed up.')
  // They are on their way, so there is no reason to delete them.
  expect(within(card).queryByRole('button')).not.toBeInTheDocument()
})

it('offers to delete changes that no server gets', async () => {
  rated(ONE)
  phone.db.exec(`UPDATE projects SET gone = 1`)
  show(<PhoneLeftovers />)
  fireEvent.click(await screen.findByRole('button', { name: 'Delete the changes of 1 photo…' }))
  const dialog = screen.getByRole('dialog', { name: 'Delete changes' })
  expect(dialog).toHaveTextContent('This cannot be undone.')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(count('changes', "kind = 'phone-marks'")).toBe(0))
  expect(count('photos', '1')).toBe(1)
})

it('removes photos that are gone only after a question', async () => {
  rated(ONE, { state: 'gone' })
  phone.photo({ id: TWO, state: 'gone' })
  show(<PhoneLeftovers />)
  const card = await screen.findByRole('region', { name: 'Photos that are gone' })
  expect(card).toHaveTextContent('2 photos are not in the gallery any more')
  expect(card).toHaveTextContent('1 of them has stars or edits')
  fireEvent.click(within(card).getByRole('button', { name: 'Remove from Arciva…' }))
  expect(count('photos', '1')).toBe(2)
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(count('photos', '1')).toBe(0))
  await waitFor(() => expect(card).not.toBeInTheDocument())
})

it('names photos that are in the trash of the server or were deleted there', async () => {
  phone.photo({ id: ONE, state: 'trashed' })
  rated(TWO, { state: 'deleted' })
  show(<PhoneLeftovers />)
  const trash = await screen.findByRole('region', { name: 'In the trash of Arciva' })
  expect(within(trash).getByRole('link', { name: 'Open the trash' })).toHaveAttribute(
    'href',
    '/trash'
  )
  expect(within(trash).queryByRole('button')).not.toBeInTheDocument()
  const deleted = screen.getByRole('region', { name: 'Deleted in Arciva' })
  expect(within(deleted).getByRole('button', { name: 'Delete their changes…' })).toBeEnabled()
})

it('asks once what happens with the edits of a photo that was changed', async () => {
  rated(ONE, { state: 'old', replacedBy: THREE })
  phone.photo({ id: THREE })
  show(
    <>
      <PhoneQuestions />
      <PhoneLeftovers />
    </>
  )
  expect(await screen.findByText('Another app has changed a photo')).toBeInTheDocument()
  // It is asked, not counted as waiting for the backup.
  expect(screen.queryByRole('region', { name: 'Changes that wait' })).not.toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: 'Decide…' })[0])
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take over' }))
  await waitFor(() => expect(count('inProjects', `photo = '${THREE}' AND rating = 4`)).toBe(1))
  await waitFor(() =>
    expect(screen.queryByText('Another app has changed a photo')).not.toBeInTheDocument()
  )
})

it('asks about the library of another server until there is an answer', async () => {
  rated(ONE, {}, 'other account')
  const news = 'This phone has photos of another server'
  const page = show(<PhoneQuestions />)
  expect(await screen.findByText(news)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Decide…' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Begin empty' }))
  await waitFor(() => expect(screen.queryByText(news)).not.toBeInTheDocument())
  page.unmount()

  // It is still offered on "This phone", and not any more once it was taken over.
  show(<PhoneLeftovers />)
  const card = await screen.findByRole('region', { name: 'Photos of another server' })
  fireEvent.click(within(card).getByRole('button', { name: 'Take over…' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take over' }))
  await waitFor(() => expect(count('photos', "scope = 'server account'")).toBe(1))
  await waitFor(() => expect(card).not.toBeInTheDocument())
  expect(count('photos', "scope = 'other account'")).toBe(1)
})
