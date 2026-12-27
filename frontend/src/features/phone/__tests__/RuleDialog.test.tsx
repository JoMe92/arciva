import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { BackupRule, BackupStatus } from '../../../shared/backup'
import RuleDialog from '../RuleDialog'
import { useBackup, useBackupChange } from '../useBackup'

let user = 'first'
let answer: BackupStatus
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: user } }) }))

const look = vi.hoisted(() => vi.fn(async () => {}))
const onServer = vi.hoisted(() => vi.fn(async (_: string) => true))
vi.mock('../../../shared/library', async (original) => ({
  ...(await original<object>()),
  lookAtGallery: look,
  isProjectOnServer: onServer,
}))

const app = window as Window & { Capacitor?: unknown }
const status = {
  enabled: true,
  account: 'first',
  permitted: true,
  albums: [{ id: '1', name: 'Camera', photos: 10, chosen: true, rule: 'r1' }],
  rules: [{ id: 'r1', albums: ['1'], project: 'p1', title: 'Everyday' } as BackupRule],
} as BackupStatus

beforeEach(() => {
  answer = status
  app.Capacitor = { isNativePlatform: () => true, nativePromise: async () => answer }
})
afterEach(() => {
  delete app.Capacitor
})

/** As a project opens it. */
function FromProject() {
  const { data } = useBackup()
  return data ? (
    <RuleDialog
      status={data}
      rule={data.rules?.find(({ project }) => project === 'p2')}
      project={{ id: 'p2', title: 'Alps' }}
      onClose={() => {}}
    />
  ) : null
}
const show = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FromProject />
    </QueryClientProvider>
  )
  return within(await screen.findByRole('dialog'))
}

it('names the project that has an album only to the account it belongs to', async () => {
  user = 'first'
  expect((await show()).getByText('Now in “Everyday”')).toBeInTheDocument()
})

it('names no project of another account, also not when its album is chosen', async () => {
  user = 'second'
  const dialog = await show()
  const album = dialog.getByLabelText(/Camera/)
  expect(dialog.queryByText(/Everyday/)).toBeNull()
  fireEvent.click(album)
  fireEvent.click(album)
  expect(dialog.queryByText(/Everyday/)).toBeNull()
})

const takesOver = /^Another account backs up this phone.*With this rule/
// What a newer app says to the second account while the first one backs up this phone.
const offered: BackupStatus = {
  ...status,
  enabled: false,
  account: null,
  othersBackup: true,
  offer: true,
  rules: [{ ...status.rules![0], project: null, title: null }],
}

it.each([
  ['with albums on offer', offered],
  ['without rules', { ...offered, offer: false, rules: [] }],
])('says before saving that the first rule takes over the backup, %s', async (_, given) => {
  user = 'second'
  answer = given
  expect((await show()).getByText(takesOver)).toBeInTheDocument()
})

it.each([
  ['nobody else has the backup', { ...offered, othersBackup: false }],
  ['the own rules only wait', { ...offered, offer: false }],
])('does not say so if %s', async (_, given) => {
  user = 'second'
  answer = given
  expect((await show()).queryByText(takesOver)).toBeNull()
})

it('changes an offered rule without a word about the backup, which stays as it is', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RuleDialog status={offered} rule={offered.rules![0]} onClose={() => {}} />
    </QueryClientProvider>
  )
  expect(screen.queryByText(takesOver)).toBeNull()
})

it('shows the photos of a new rule in the library at once, also if they wait for Wi-Fi', async () => {
  user = 'first'
  look.mockClear()
  const dialog = await show()
  fireEvent.click(dialog.getByLabelText(/Camera/))
  expect(look).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(look).toHaveBeenCalled())
})

it('looks at the library again after a rule was removed', async () => {
  look.mockClear()
  function Remove() {
    const change = useBackupChange()
    return <button onClick={() => change.mutate(async () => answer)}>Remove</button>
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Remove />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(look).toHaveBeenCalledTimes(1))
})

it.each([true, false])('says whether the server has the project: %s', async (there) => {
  user = 'first'
  onServer.mockResolvedValue(there)
  const saved: object[] = []
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_: string, method: string, options: object) => {
      if (method === 'saveRule') saved.push(options)
      return answer
    },
  }
  const dialog = await show()
  fireEvent.click(dialog.getByLabelText(/Camera/))
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saved).toHaveLength(1))
  expect(onServer).toHaveBeenLastCalledWith('p2')
  expect(saved[0]).toMatchObject({ project: 'p2', title: 'Alps', projectExists: there })
})
