import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from '../../../shared/library/__tests__/fakePhone'
import { FakeServer } from '../../../shared/library/__tests__/fakeServer'
import { openLibrary, startLibrary } from '../../../shared/library'
import OtherLogin from '../OtherLogin'
import PhoneLeftovers from '../PhoneLeftovers'
import PhoneQuestions from '../PhoneQuestions'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'account', email: 'me@example.com' } }),
}))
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
  await openLibrary('account', 'me@example.com')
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
  expect(within(card).getByText('Which photos').closest('details')).not.toHaveClass('border')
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

/** Another list of the same page, which is read again more slowly after a change. */
function SlowList() {
  useQuery({
    queryKey: ['imagehub-slow'],
    queryFn: () => new Promise((done) => setTimeout(done, 300, 1)),
  })
  return null
}

it('does not show a dialog again that was answered', async () => {
  phone.photo({ id: ONE, state: 'gone' })
  show(
    <>
      <PhoneLeftovers />
      <SlowList />
    </>
  )
  const card = await screen.findByRole('region', { name: 'Photos that are gone' })
  fireEvent.click(within(card).getByRole('button', { name: 'Remove from Arciva…' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
  // It was the last card, and it leaves before the dialog has heard that everything is done.
  await waitFor(() => expect(card).not.toBeInTheDocument())
  await new Promise((done) => setTimeout(done, 500))
  phone.photo({ id: TWO, state: 'gone' })
  fireEvent(window, new Event('visibilitychange'))
  expect(await screen.findByRole('region', { name: 'Photos that are gone' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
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
  const dialog = screen.getByRole('dialog', { name: 'Changed by another app' })
  expect(dialog.querySelectorAll('.btn--primary, .btn--danger')).toHaveLength(1)
  expect(within(dialog).getByRole('button', { name: 'Delete edits' })).toHaveClass('btn--danger')
  expect(dialog.closest('[data-assistant]')).toHaveAttribute('data-assistant', 'covered')
  const take = within(dialog).getByRole('button', { name: 'Take over' })
  expect(take).toHaveClass('btn--secondary')
  fireEvent.click(take)
  await waitFor(() => expect(count('inProjects', `photo = '${THREE}' AND rating = 4`)).toBe(1))
  await waitFor(() =>
    expect(screen.queryByText('Another app has changed a photo')).not.toBeInTheDocument()
  )
})

/** Whose library it is, as the app has noted it. */
const usedWith = (email: string, scope: string) =>
  phone.db.exec(
    `INSERT INTO facts (scope, name, value) VALUES ('${scope}', 'login', 'mark of ${email}')`
  )

it('says the same about an email without a library, and about one of somebody else', async () => {
  rated(ONE, {}, 'server somebody')
  usedWith('somebody@example.com', 'server somebody')
  rated(TWO, {}, 'other account')
  usedWith('before@example.com', 'other account')
  const { container } = show(
    <>
      <PhoneQuestions />
      <PhoneLeftovers />
      <OtherLogin />
    </>
  )
  await new Promise((done) => setTimeout(done, 200))
  // Neither numbers nor a server.
  expect(container).toHaveTextContent(/^Take over photos of another login…$/)
  fireEvent.click(screen.getByRole('button', { name: 'Take over photos of another login…' }))
  const field = screen.getByLabelText('Email of the other login')
  for (const email of ['wrong@example.com', 'somebody@example.com']) {
    fireEvent.change(field, { target: { value: email } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There is nothing to take over for this email.'
    )
  }
  fireEvent.change(field, { target: { value: 'Before@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  const dialog = await screen.findByRole('dialog', { name: 'Photos of another server' })
  expect(within(dialog).queryByText('Begin empty')).not.toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Take over' }))
  await waitFor(() => expect(count('photos', "scope = 'server account'")).toBe(1))
  expect(count('photos', "scope = 'other account'")).toBe(1)
})

it('asks about the library of another server until there is an answer', async () => {
  rated(ONE, {}, 'other account')
  usedWith('me@example.com', 'other account')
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

it('lets the user choose if a login had photos with several servers', async () => {
  rated(ONE, {}, 'first account')
  usedWith('before@example.com', 'first account')
  rated(TWO, {}, 'second account')
  phone.photo({ id: THREE, scope: 'second account' })
  usedWith('before@example.com', 'second account')
  show(<OtherLogin />)
  fireEvent.click(screen.getByRole('button', { name: 'Take over photos of another login…' }))
  fireEvent.change(screen.getByLabelText('Email of the other login'), {
    target: { value: 'before@example.com' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(await screen.findByRole('radio', { name: /2 photos/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  const dialog = await screen.findByRole('dialog', { name: 'Photos of another server' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Take over' }))
  await waitFor(() => expect(count('photos', "scope = 'server account'")).toBe(2))
})

it('says that deleted edits are gone for good', async () => {
  rated(ONE, { state: 'old', replacedBy: THREE })
  phone.photo({ id: THREE })
  show(<PhoneQuestions />)
  fireEvent.click(await screen.findByRole('button', { name: 'Decide…' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('This cannot be undone.')
})

it('asks whose the photos of the phone become, and suggests no answer', async () => {
  phone.db.exec(`UPDATE projects SET scope = ''`)
  rated(ONE, {}, '')
  const news = 'This phone has projects without an account'
  const page = show(<PhoneQuestions />)
  expect(await screen.findByText(news)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Decide…' }))
  const dialog = screen.getByRole('dialog', { name: 'Photos of this phone' })
  expect(dialog).toHaveTextContent('belong to me@example.com from now on')
  const answers = ['Keep apart', 'Take over'].map((name) =>
    within(dialog).getByRole('button', { name })
  )
  for (const button of answers) {
    expect(button).toHaveClass('btn--secondary')
    expect(button).not.toHaveFocus()
  }
  expect(count('photos', "scope = ''")).toBe(1)
  fireEvent.click(answers[0])
  await waitFor(() => expect(screen.queryByText(news)).not.toBeInTheDocument())
  expect(count('photos', "scope = ''")).toBe(1)
  page.unmount()

  show(<PhoneLeftovers />)
  const card = await screen.findByRole('region', { name: 'Photos of this phone' })
  fireEvent.click(within(card).getByRole('button', { name: 'Take over…' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take over' }))
  await waitFor(() => expect(count('photos', "scope = 'server account'")).toBe(1))
  expect(count('photos', "scope = ''")).toBe(0)
})
