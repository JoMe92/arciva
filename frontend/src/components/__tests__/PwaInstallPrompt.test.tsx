import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import InstallSettings from '../InstallSettings'
import PwaInstallPrompt from '../PwaInstallPrompt'

const offer = () => {
  const prompt = vi.fn(async () => {})
  act(() => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }))
  })
  return prompt
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
})

it('takes no for an answer, and leaves the way in the settings', async () => {
  const first = render(<PwaInstallPrompt />)
  offer()
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
  expect(screen.queryByText('Install Arciva')).toBeNull()
  first.unmount()

  render(<PwaInstallPrompt />)
  const prompt = offer()
  expect(screen.queryByText('Install Arciva')).toBeNull()

  render(<InstallSettings />)
  fireEvent.click(screen.getByRole('button', { name: 'Install' }))
  expect(prompt).toHaveBeenCalledOnce()
  // The browser does not let the same offer be used twice.
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Install' })).toBeNull())
})
