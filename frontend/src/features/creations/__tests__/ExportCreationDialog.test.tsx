import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportCreation } from '../../../shared/api/creations'
import { fetchExportedFiles } from '../../../shared/api/exports'
import { triggerBrowserDownload } from '../../../shared/downloads'
import ExportCreationDialog from '../ExportCreationDialog'

vi.mock('../../../shared/api/creations', () => ({ exportCreation: vi.fn() }))
vi.mock('../../../shared/api/exports', () => ({ fetchExportedFiles: vi.fn() }))
vi.mock('../../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))

const share = vi.fn()
const onClose = vi.fn()
const file = new File(['book'], 'book.pdf', { type: 'application/pdf' })
const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
}

beforeEach(async () => {
  vi.clearAllMocks()
  share.mockReset()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:book')
      static revokeObjectURL = vi.fn()
    }
  )
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal(
    'navigator',
    Object.assign(Object.create(navigator), { share, canShare: () => true })
  )
  vi.mocked(exportCreation).mockResolvedValue({ url: '/book', filename: file.name })
  vi.mocked(fetchExportedFiles).mockResolvedValue([file])
  render(
    <ExportCreationDialog id="book" unit="mm" pages={2} save={async () => true} onClose={onClose} />
  )
  await click('Export')
})

afterEach(() => vi.unstubAllGlobals())

it('keeps the PDF after a failed share and only downloads it on request', async () => {
  share.mockRejectedValue(new Error('private details'))
  await click('Share or save')
  expect(triggerBrowserDownload).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(/could not share/i)
  await click('Try again')
  expect(share.mock.calls[1][0].files[0]).toBe(file)
  expect(exportCreation).toHaveBeenCalledTimes(1)
  expect(triggerBrowserDownload).not.toHaveBeenCalled()
  await click('Download')
  expect(URL.createObjectURL).toHaveBeenCalledWith(file)
  expect(triggerBrowserDownload).toHaveBeenCalledWith('blob:book', file.name)
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('closes after a successful retry without fetching the PDF again', async () => {
  share.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined)
  await click('Share or save')
  await click('Try again')
  expect(share.mock.calls[1][0].files[0]).toBe(file)
  expect(fetchExportedFiles).toHaveBeenCalledTimes(1)
  expect(triggerBrowserDownload).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('keeps a cancelled share quiet and clears the failure after changing the format', async () => {
  share.mockRejectedValueOnce(new DOMException('', 'AbortError')).mockRejectedValueOnce(new Error())
  await click('Share or save')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
  await click('Share or save')
  expect(screen.getByRole('alert')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'PNG' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  expect(triggerBrowserDownload).not.toHaveBeenCalled()
})
