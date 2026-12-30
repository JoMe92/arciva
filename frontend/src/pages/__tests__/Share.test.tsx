import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import Share from '../Share'
import { forgetSharedPhotos, loadSharedPhotos } from '../../features/hub/sharedPhotos'
import { createProject, listProjects, type ProjectApiResponse } from '../../shared/api/projects'
import { initDirectUpload, initUpload, putUpload } from '../../shared/api/uploads'
import german from '../../locales/de'
import { setTexts, t } from '../../shared/i18n'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../features/hub/sharedPhotos', () => ({
  loadSharedPhotos: vi.fn(),
  forgetSharedPhotos: vi.fn(),
}))
vi.mock('../../shared/api/projects', () => ({ listProjects: vi.fn(), createProject: vi.fn() }))
vi.mock('../../shared/api/uploads', () => ({
  initUpload: vi.fn(async () => ({ assetId: 'a', uploadToken: 't' })),
  initDirectUpload: vi.fn(async () => ({ assetId: 'a', uploadToken: 't' })),
  putUpload: vi.fn(),
  receivedBytes: vi.fn(async () => 0),
  completeUpload: vi.fn(),
}))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const project = (id: string, archived = false) =>
  ({ id, title: id, archived, preview_images: [] }) as unknown as ProjectApiResponse
const shared = (name: string) => ({ key: name, file: new File(['x'], name) })
const Project = () => <p>Project {useParams().id}</p>

function expectHeadings(detail?: string) {
  const title = screen.getByRole('heading', { level: 1 })
  expect(title).toHaveAccessibleName('Import')
  if (detail) {
    const heading = screen.getByRole('heading', { level: 2 })
    expect(title).toAppearBefore(heading)
    expect(heading).toHaveAccessibleName(detail)
  }
}

const show = () =>
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/share']}>
          <Link to="/share">Share more</Link>
          <Routes>
            <Route path="/share" element={<Share />} />
            <Route path="/library" element={<p>Library page</p>} />
            <Route path="/projects/:id" element={<Project />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )

describe('Share', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn((file: Blob) => `blob:${(file as File).name}`)
    URL.revokeObjectURL = vi.fn()
    vi.mocked(loadSharedPhotos).mockResolvedValue({
      photos: [shared('1.jpg'), shared('2.jpg')],
      missing: 0,
      lost: 0,
    })
    vi.mocked(listProjects).mockResolvedValue([project('Alps'), project('Old', true)])
    vi.mocked(createProject).mockResolvedValue(project('Baltic'))
  })

  it('keeps one import title and the photo count on a desktop and a phone', async () => {
    show()
    const main = screen.getByRole('main')
    const heading = () => screen.getByRole('heading', { level: 1 })
    expect(heading()).toHaveTextContent(/^Import$/)
    expect(main.firstElementChild).toHaveClass('page', 'page--reading')
    await screen.findByRole('button', { name: 'Alps' })
    expect(main).toContainElement(heading())
    expectHeadings('Import 2 photos')
    expect(screen.getByText('2 photos')).toBeInTheDocument()

    vi.stubGlobal('innerWidth', 390)
    try {
      fireEvent(window, new Event('resize'))
      expect(heading()).toHaveTextContent(/^Import$/)
      expect(main).not.toContainElement(heading())
      expectHeadings('Import 2 photos')
      expect(screen.getByText('2 photos')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('offers a retry instead of an empty page when reading shared photos fails', async () => {
    vi.mocked(loadSharedPhotos).mockRejectedValueOnce(new Error('Read failed'))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the shared photos.')
    expect(screen.queryByText('No shared photos')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Alps' })).toBeVisible()
    expectHeadings('Import 2 photos')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(forgetSharedPhotos).not.toHaveBeenCalled()
  })

  it('keeps the newest share when an older read finishes later', async () => {
    let finish!: () => void
    vi.mocked(loadSharedPhotos).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ photos: [shared('1.jpg')], missing: 0, lost: 1 })
        })
    )
    show()
    fireEvent.click(screen.getByRole('link', { name: 'Share more' }))
    await screen.findByText('2 photos')
    await act(async () => finish())
    expectHeadings('Import 2 photos')
    expect(screen.getByText(/^1 photo could not be read/)).toBeInTheDocument()
  })

  it('keeps the destination and photos when cancelling fails', async () => {
    let fail!: () => void
    vi.mocked(forgetSharedPhotos).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error('Discard failed'))
        })
    )
    show()
    const pick = await screen.findByRole('button', { name: 'Alps' })
    const title = screen.getByLabelText('Name of a new project')
    fireEvent.change(title, { target: { value: 'Summer' } })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.click(cancel)
    expect(cancel).toBeDisabled()
    expect(pick).toBeDisabled()
    fail()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not cancel the import.')
    expectHeadings('Import 2 photos')
    expect(title).toHaveValue('Summer')
    expect(pick).toBeEnabled()
    expect(cancel).toBeEnabled()
    expect(initUpload).not.toHaveBeenCalled()
  })

  it('imports into a project and opens it', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Alps' }))
    expect(await screen.findByText('Project Alps')).toBeInTheDocument()
    expect(initUpload).toHaveBeenCalledTimes(2)
    expect(forgetSharedPhotos).toHaveBeenCalledWith(['1.jpg', '2.jpg'])
    expect(screen.queryByText('Old')).toBeNull()
  })

  it('still says what was lost when more is shared while it is open', async () => {
    vi.mocked(loadSharedPhotos).mockResolvedValueOnce({ photos: [], missing: 0, lost: 2 })
    show()
    await screen.findByText(/^2 photos could not be read/)
    expectHeadings('No shared photos')
    fireEvent.click(screen.getByRole('link', { name: 'Share more' }))
    await screen.findByText('2 photos')
    expect(screen.getByText(/^2 photos could not be read/)).toBeInTheDocument()

    vi.mocked(loadSharedPhotos).mockResolvedValueOnce({ photos: [], missing: 0, lost: 1 })
    fireEvent.click(screen.getByRole('link', { name: 'Share more' }))
    await screen.findByText(/^3 photos could not be read/)
  })

  it('imports into a new project', async () => {
    show()
    fireEvent.change(await screen.findByLabelText('Name of a new project'), {
      target: { value: ' Baltic ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('Project Baltic')).toBeInTheDocument()
    expect(createProject).toHaveBeenCalledWith({ title: 'Baltic' })
  })

  it('keeps photos that could not be imported', async () => {
    show()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let finish!: () => void
    const uploading = new Promise<void>((resolve) => (finish = resolve))
    vi.mocked(putUpload).mockImplementation(async (_id, file) => {
      await uploading
      if ((file as File).name === '2.jpg') throw new Error('offline')
      return { ok: true, bytes: 1 }
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Only to the library' }))
    await screen.findByRole('progressbar', { name: 'Imported photos' })
    expectHeadings('Import 2 photos')
    finish()
    expect(await screen.findByRole('alert')).toHaveTextContent('1 photo could not be imported')
    expectHeadings('Import 1 photo')
    expect(screen.getByText('1 photo')).toBeInTheDocument()
    expect(forgetSharedPhotos).toHaveBeenCalledWith(['1.jpg'])

    vi.mocked(putUpload).mockResolvedValue({ ok: true, bytes: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Only to the library' }))
    expect(await screen.findByText('Library page')).toBeInTheDocument()
    // The photo that failed goes on where it broke off.
    await waitFor(() => expect(putUpload).toHaveBeenCalledTimes(3))
    expect(initDirectUpload).toHaveBeenCalledTimes(2)
  })

  it('says what the page is for when nothing was shared', async () => {
    vi.mocked(loadSharedPhotos).mockResolvedValue({ photos: [], missing: 0, lost: 0 })
    show()
    expect(await screen.findByRole('heading', { name: 'No shared photos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Import$/)
    fireEvent.click(screen.getByRole('button', { name: 'To the library' }))
    expect(await screen.findByText('Library page')).toBeInTheDocument()
  })

  describe.each(['en', 'de'])('page headings (%s)', (language) => {
    afterEach(() => {
      vi.unstubAllGlobals()
      setTexts({})
    })

    it.each([390, 1440])('keeps one title as photos arrive at %i px', async (width) => {
      vi.stubGlobal('innerWidth', width)
      if (language === 'de') setTexts(german.texts, german.fromServer)
      vi.mocked(loadSharedPhotos).mockResolvedValueOnce({ photos: [], missing: 0, lost: 0 })
      show()
      expect(screen.getByText(t('Loading the photos…'))).toBeInTheDocument()
      expectHeadings()

      await screen.findByText(t('No shared photos'))
      expectHeadings(t('No shared photos'))

      fireEvent.click(screen.getByRole('link', { name: 'Share more' }))
      await screen.findByText(language === 'de' ? '2 Fotos' : '2 photos')
      expectHeadings(language === 'de' ? '2 Fotos importieren' : 'Import 2 photos')
    })
  })
})
