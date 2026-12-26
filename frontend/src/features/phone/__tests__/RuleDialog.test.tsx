import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { BackupRule, BackupStatus } from '../../../shared/backup'
import RuleDialog from '../RuleDialog'
import { useBackup } from '../useBackup'

let user = 'first'
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: user } }) }))

const app = window as Window & { Capacitor?: unknown }
const status = {
  enabled: true,
  account: 'first',
  permitted: true,
  albums: [{ id: '1', name: 'Camera', photos: 10, chosen: true, rule: 'r1' }],
  rules: [{ id: 'r1', albums: ['1'], project: 'p1', title: 'Everyday' } as BackupRule],
} as BackupStatus

beforeEach(() => {
  app.Capacitor = { isNativePlatform: () => true, nativePromise: async () => status }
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
