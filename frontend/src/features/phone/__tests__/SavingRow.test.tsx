import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MobileDataStatus } from '../../../shared/offline'

const { callNative } = vi.hoisted(() => ({ callNative: vi.fn() }))
vi.mock('../../../shared/native', async (original) => ({
  ...(await original<typeof import('../../../shared/native')>()),
  callNative,
  hasPlugin: () => true,
  isNative: () => true,
}))
import { noteMobileData, resetMobileData } from '../../../shared/mobileData'
import MissingPicture, { useBestPicture } from '../MissingPicture'
import SavingRow from '../SavingRow'
import { useAllowedProject } from '../useAllowedProject'

const saving: MobileDataStatus = {
  network: 'metered',
  saver: false,
  choice: 'lists',
  limitBytes: 1000,
  state: 'saving',
  reason: 'metered',
  used: { total: 0, pictures: 0, uploads: 0 },
  allowed: null,
}
const here = new Set<string>()
let data = saving

beforeEach(() => {
  resetMobileData()
  here.clear()
  data = saving
  callNative.mockReset()
  callNative.mockImplementation(async (_plugin, method, options) => {
    if (method === 'has') return { here: options.paths.filter((path: string) => here.has(path)) }
    if (method === 'load') return { loaded: 0, failed: 1, skipped: 0 }
    if (method === 'allow')
      data = options.project
        ? { ...saving, state: 'full', reason: null, allowed: { until: null, project: 'one' } }
        : saving
    return { connected: true, projects: [], data }
  })
})
afterEach(resetMobileData)

const show = (node: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)
const row = (onOnlyHere = vi.fn()) => (
  <SavingRow paths={['/a', '/b']} project="one" onlyHere={false} onOnlyHere={onOnlyHere} />
)

it('shows nothing where pictures cost nothing', () => {
  const { container } = show(row())
  expect(container).toBeEmptyDOMElement()
})

it('says how many are missing, and loads them when asked', async () => {
  here.add('/a')
  noteMobileData(saving)
  const onOnlyHere = vi.fn()
  show(row(onOnlyHere))
  expect(await screen.findByText(/1 photo here has no picture on this phone/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Load these 1/ }))
  expect(await screen.findByText(/1 picture could not be loaded/)).toBeInTheDocument()
  expect(callNative).toHaveBeenCalledWith('ArcivaOffline', 'load', { paths: ['/b'] })
  fireEvent.click(screen.getByRole('button', { name: 'With a picture on this phone' }))
  expect(onOnlyHere).toHaveBeenCalledWith(true)
})

it('takes the permission for a project back when somebody leaves it', async () => {
  noteMobileData(saving)
  const Page = () => {
    useAllowedProject('one')
    return row()
  }
  const { unmount } = show(<Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Allow for this project' }))
  await waitFor(() => expect(screen.queryByRole('group')).toBeNull())
  expect(callNative).toHaveBeenCalledWith('ArcivaOffline', 'allow', { project: 'one' })
  unmount()
  await waitFor(() => expect(callNative).toHaveBeenLastCalledWith('ArcivaOffline', 'allow', {}))
})

it('offers no loading without a connection', async () => {
  noteMobileData({ ...saving, state: 'none', reason: 'no-connection' })
  show(row())
  expect(await screen.findByText(/2 photos here have no picture on this phone/)).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(1)
})

it('offers two sizes of an open photo, then only the large one', async () => {
  noteMobileData(saving)
  const sizes = { thumb: '/t', grid: '/g', preview: '/p' }
  const { unmount } = show(<MissingPicture {...sizes} />)
  expect(await screen.findByText('This photo is not on this phone.')).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(2)
  unmount()
  resetMobileData()
  here.add('/g')
  noteMobileData(saving)
  show(<MissingPicture {...sizes} />)
  expect(await screen.findByRole('button', { name: /Large picture/ })).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(1)
})

it.each([
  ['an older server does not send it', undefined],
  ['a newer server sends it in another way', '%'],
])('shows the small picture without the blurred one: %s', async (_case, placeholder) => {
  const best = vi.fn()
  function Photo() {
    best(useBestPicture({ thumb: '/t', grid: '/g', preview: '/p', placeholder }))
    return null
  }
  noteMobileData(saving)
  show(<Photo />)
  await waitFor(() => expect(best).toHaveBeenLastCalledWith('/t'))
})
