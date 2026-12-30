import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it.each([true, false])('changes order without reloading the photos, phone: %s', async (phone) => {
  const requests: string[] = []
  await openSmallProject([file('one'), file('two'), file('three')], {
    phone,
    answer(path) {
      if (path.endsWith('/assets') || path.endsWith('/assets/order')) requests.push(path)
      if (path.endsWith('/assets/order')) return ['three', 'one', 'two']
    },
  })
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort' }), { target: { value: 'oldest' } })
  await waitFor(() => {
    const tiles = screen.getAllByRole('button', { name: /^Open .*\.jpg/, hidden: true })
    expect(tiles[0]).toHaveAccessibleName('Open three.jpg')
    expect(tiles[1]).toHaveAccessibleName('Open one.jpg')
    expect(tiles[2]).toHaveAccessibleName('Open two.jpg')
  })
  expect(requests).toEqual(['/v1/projects/p/assets', '/v1/projects/p/assets/order'])
})
