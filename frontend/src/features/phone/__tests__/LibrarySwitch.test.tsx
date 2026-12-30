// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { allowsServer, phoneLibraryState } from '../../../shared/native'
import * as outbox from '../../../shared/saving/outbox'
import LibrarySwitch from '../LibrarySwitch'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function phone() {
  const change = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('Capacitor', {
    isNativePlatform: () => true,
    plugins: ['ArcivaLibrary', 'ArcivaServer'],
    nativePromise: async (plugin: string, method: string, options: object) => {
      if (plugin === 'ArcivaServer' && method === 'state')
        return { alone: true, canConnect: true, canSwitch: true, parked: true }
      if (plugin === 'ArcivaServer' && method === 'switchLibrary') return change(options)
      throw new Error(method)
    },
  })
  expect(await phoneLibraryState()).toBe(true)
  expect(allowsServer()).toBe(false)
  render(
    <MemoryRouter>
      <LibrarySwitch albums />
    </MemoryRouter>
  )
  await screen.findByRole('button', { name: 'Phone', pressed: true })
  return change
}

it('opens local albums and returns to the saved server without entering its address', async () => {
  const change = await phone()
  expect(screen.getByText('Cloud paused')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Albums' })).toHaveAttribute('href', '/this-phone')
  fireEvent.click(screen.getByRole('button', { name: 'Cloud', pressed: false }))
  await waitFor(() =>
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ phone: false }))
  )
  expect(screen.getByRole('status')).toHaveTextContent('Opening the cloud…')
})

it('stays on Phone when the write or the switch fails and lets the user retry', async () => {
  const change = await phone()
  vi.spyOn(outbox, 'keepBeforeSwitch').mockRejectedValueOnce(new Error('full'))
  const cloud = () => fireEvent.click(screen.getByRole('button', { name: 'Cloud' }))
  cloud()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
  expect(change).not.toHaveBeenCalled()
  change.mockRejectedValueOnce(new Error('busy'))
  cloud()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not switch')
  cloud()
  await waitFor(() => expect(change).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('alert')).toBeNull()
})
