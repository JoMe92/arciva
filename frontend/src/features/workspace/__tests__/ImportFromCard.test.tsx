import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CardStatus as Status } from '../../../shared/card'
import CardStatus from '../../hub/components/CardStatus'
import MobileDataQuestion from '../../phone/MobileDataQuestion'
import { setTexts } from '../../../shared/i18n'
import { resetMobileData } from '../../../shared/mobileData'
import ImportDialog from '../components/ImportDialog'

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))

const app = window as Window & { Capacitor?: unknown }
const card = { tree: 'content://card', name: 'DCIM', photos: 640, bytes: 32e9, canCopy: true }
let freeBytes: number
let chosen: object | undefined
let status: Status
let data: object | undefined
let calls: [method: string, options: Record<string, unknown>][]

beforeEach(() => {
  calls = []
  status = {}
  data = undefined
  resetMobileData()
  freeBytes = 90e9
  chosen = card
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (plugin: string, method: string, options: Record<string, unknown>) => {
      if (plugin === 'ArcivaOffline')
        return method === 'may' ? { allowed: false, reason: 'month' } : { projects: [], data }
      calls.push([method, options])
      if (method === 'choose') return chosen && { ...chosen, freeBytes }
      if (method === 'start') status = { name: 'DCIM', copy: options.copy === true, photos: 640 }
      if (method === 'close') status = {}
      if (method === 'tryAgain') status = { ...status, finished: false, problem: null }
      return status
    },
  }
})
afterEach(() => {
  delete app.Capacitor
})

const setup = (props: { projectId?: string; projectName?: string } = {}) => {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CardStatus />
      <MobileDataQuestion />
      <ImportDialog {...props} onClose={onClose} onFiles={vi.fn()} />
    </QueryClientProvider>
  )
  return onClose
}
const openCard = () => fireEvent.click(screen.getByRole('button', { name: /Memory card or drive/ }))
const importAll = () => screen.findByRole('button', { name: 'Import 640 photos' })
const started = () => calls.find(([method]) => method === 'start')?.[1]

it('is not there in a browser', () => {
  delete app.Capacitor
  setup()
  expect(screen.queryByRole('button', { name: /Memory card/ })).toBeNull()
})

it('copies a card to the phone for a new project', async () => {
  const onClose = setup()
  openCard()
  const project = await screen.findByRole('textbox', { name: 'New project' })
  expect(project).toHaveClass('field')
  expect(project).toHaveAccessibleDescription(/Leave it empty/)
  fireEvent.change(project, { target: { value: ' Party ' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Copy to this phone first' }))
  fireEvent.click(await importAll())
  expect(await screen.findByText('Copying the photos…')).toBeInTheDocument()
  expect(onClose).toHaveBeenCalled()
  expect(started()).toMatchObject({
    tree: 'content://card',
    account: 'me',
    title: 'Party',
    copy: true,
    project: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-/),
  })
})

it('sends directly into the open project if the phone is full', async () => {
  freeBytes = 1e9
  setup({ projectId: '7', projectName: 'Party' })
  openCard()
  fireEvent.click(await importAll())
  await waitFor(() =>
    expect(started()).toMatchObject({ project: '7', folder: 'Party', copy: false })
  )
  expect(started()!.title).toBeUndefined()
})

it('stays as it is if no folder is chosen', async () => {
  chosen = undefined
  setup()
  openCard()
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Memory card or drive/ })).toBeEnabled()
  )
  expect(screen.getByText('Connect it, and choose its folder DCIM')).toBeInTheDocument()
})

it('goes on after the card was pulled out', async () => {
  status = { name: 'DCIM', photos: 640, done: 12, finished: true, problem: 'card-gone' }
  setup()
  expect(await screen.findByText(/Put it in again and go on/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Importing the photos…')).toBeInTheDocument()
  expect(screen.getByText('12 of 640')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await waitFor(() => expect(screen.queryByLabelText('Import from the card')).toBeNull())
})

const metered = {
  network: 'metered',
  saver: false,
  choice: 'pictures',
  limitBytes: 1,
  state: 'full',
  reason: null,
  used: { total: 0, pictures: 0, uploads: 0 },
  allowed: null,
}
const question = () => screen.findByRole('dialog', { name: 'Use mobile data?' })

it('asks before a card is sent with mobile data, and passes the answer', async () => {
  data = metered
  setup()
  openCard()
  fireEvent.click(await importAll())
  fireEvent.click(within(await question()).getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByText('Use mobile data?')).toBeNull())
  expect(started()).toBeUndefined()
  fireEvent.click(await importAll())
  fireEvent.click(within(await question()).getByRole('button', { name: 'Use mobile data' }))
  await waitFor(() => expect(started()).toMatchObject({ mobileData: true, pastLimit: true }))
})

it('does not ask for copies on the phone', async () => {
  data = metered
  setup()
  openCard()
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Copy to this phone first' }))
  fireEvent.click(await importAll())
  await waitFor(() => expect(started()).toMatchObject({ copy: true }))
  expect(started()!.mobileData).toBeUndefined()
})

it('says that the rest of a card waits for Wi-Fi, and offers mobile data', async () => {
  data = metered
  status = { name: 'DCIM', photos: 640, done: 12, problem: 'wifi', bytesLeft: 5_000_000 }
  setup()
  expect(await screen.findByText(/The photos wait for Wi-Fi/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Use mobile data' }))
  const dialog = await question()
  expect(dialog).toHaveTextContent('4.77 MB')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Use mobile data' }))
  await waitFor(() =>
    expect(calls).toContainEqual(['tryAgain', { mobileData: true, pastLimit: true }])
  )
})

it('names the reason when the phone refuses a file, and offers to try again', async () => {
  const reason =
    'This phone does not accept this kind of file. Import the card without copying it to the phone first.'
  status = {
    name: 'DCIM',
    copy: true,
    photos: 640,
    done: 640,
    finished: true,
    failed: [{ name: 'IMG_1.CR3', reason }],
  }
  setTexts({}, { [reason]: 'Dieses Handy nimmt sie nicht an.' })
  setup()
  expect(await screen.findByText(/IMG_1\.CR3\. Dieses Handy nimmt sie nicht an\./)).toBeVisible()
  setTexts({}, {})
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(calls).toContainEqual(['tryAgain', {}]))
})

it.each([
  [true, '638 photos copied to this phone, 2 missing'],
  [false, '638 photos imported, 2 missing'],
])('warns of erasing the card if files are missing, copy: %s', async (copy, title) => {
  const failed = ['A.CR3', 'B.CR3'].map((name) => ({ name, reason: 'The file cannot be read.' }))
  status = { name: 'DCIM', copy, photos: 640, done: 640, finished: true, failed }
  setup()
  expect(await screen.findByText(title)).toBeVisible()
  expect(screen.getByText(/2 photos failed: A\.CR3, B\.CR3\./)).toBeVisible()
  expect(screen.getByText(/Do not erase the card yet/)).toBeVisible()
  expect(screen.queryByText(/You can take the card out/)).toBeNull()
})

it('says that the card can go only if all files are copied', async () => {
  status = { name: 'DCIM', copy: true, photos: 640, done: 640, finished: true, failed: [] }
  setup()
  expect(await screen.findByText('640 photos copied to this phone')).toBeVisible()
  expect(screen.getByText(/You can take the card out/)).toBeVisible()
})

it.each(['no-space', 'card-gone', 'unexpected'])('never lets the card go after "%s"', async (problem) => {
  status = { name: 'DCIM', copy: true, photos: 640, done: 12, finished: true, problem, besides: 3 }
  setup()
  expect(await screen.findByText('The import has stopped')).toBeVisible()
  expect(screen.queryByText(/You can take the card out|Only Arciva can see/)).toBeNull()
  expect(screen.queryByText(problem)).toBeNull()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
})

it('warns as well if the card had fewer files at the end than at the choice', async () => {
  status = { name: 'DCIM', copy: true, photos: 640, done: 600, finished: true, failed: [] }
  setup()
  expect(await screen.findByText('600 photos copied to this phone, 40 missing')).toBeVisible()
  expect(screen.getByText(/Do not erase the card yet/)).toBeVisible()
})

it('says that some copies are lost for the app if it is removed', async () => {
  status = { name: 'DCIM', copy: true, photos: 9, done: 9, finished: true, besides: 3 }
  setup()
  expect(await screen.findByText(/Do not remove the app before they are sent/)).toBeVisible()
})
