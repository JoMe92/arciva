import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExportDialog } from '../ExportDialog'
import { exportAsImages, exportSelectedPhotos } from '../../../shared/api/exports'
import { triggerBrowserDownload } from '../../../shared/downloads'
import { setTexts } from '../../../shared/i18n'
import { FULL_SIZE, rememberExportSettings } from '../exportPresets'
import type { Photo } from '../types'

vi.mock('../../../shared/api/exports', () => ({
  exportAsImages: vi.fn(),
  exportSelectedPhotos: vi.fn(),
}))
const home = vi.hoisted(() => ({ connected: false, there: true }))
vi.mock('../../../shared/hooks/useHomeWaiting', () => ({ useHomeWaiting: () => home }))
vi.mock('../../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))

const photo = (id: string) => ({ id, name: `${id}.jpg`, type: 'JPEG' }) as unknown as Photo
const share = vi.fn()

function open(photos: Photo[], everything = false) {
  return render(
    <ExportDialog
      isOpen
      photos={photos}
      everything={everything}
      projectId="project"
      onClose={() => {}}
    />
  )
}

const setPointer = (coarse: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: coarse,
    addEventListener() {},
    removeEventListener() {},
  }))
const choose = (group: string, name: string) =>
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name })
  )
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Export' }))
const startOnDevice = () => fireEvent.click(screen.getByRole('button', { name: 'Export as JPEG' }))
const purpose = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement
const connection = (connected: boolean) =>
  act(() => void window.dispatchEvent(Object.assign(new Event('arciva:connection'), { connected })))

describe('ExportDialog', () => {
  beforeEach(() => {
    localStorage.clear()
    setPointer(false)
    share.mockReset().mockResolvedValue(undefined)
    vi.mocked(triggerBrowserDownload).mockReset()
    vi.mocked(exportAsImages)
      .mockReset()
      .mockImplementation(async ({ photoIds }) =>
        photoIds.map((id) => new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }))
      )
    vi.mocked(exportSelectedPhotos).mockReset().mockResolvedValue({
      url: 'https://server/photos.zip',
      filename: 'photos.zip',
    })
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    Object.assign(navigator, { canShare: () => true, share })
  })
  afterEach(() => {
    cleanup()
    connection(true)
    setTexts({})
    home.connected = false
    vi.unstubAllGlobals()
  })

  it('waits until all photos are known', () => {
    const dialog = (incomplete: boolean) => (
      <ExportDialog
        isOpen
        photos={[photo('a'), photo('b')]}
        everything
        incomplete={incomplete}
        projectId="project"
        onClose={() => {}}
      />
    )
    const { rerender } = render(dialog(true))
    expect(screen.getByText(/Not all photos are loaded yet/)).toBeInTheDocument()
    expect(screen.queryByText(/2 photos/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
    rerender(dialog(false))
    expect(screen.getByText('Export all 2 photos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  })

  it('names what will be exported', () => {
    open([photo('a'), photo('b')], true)
    expect(screen.getByRole('dialog', { name: 'Export all 2 photos' })).toBeTruthy()
    expect(screen.getByText(/ZIP archive/)).toBeTruthy()
    expect(purpose(/Full size/).checked).toBe(true)
  })

  it('stores the photos at home, if there is a storage', async () => {
    const choice = () => screen.queryByRole('checkbox', { name: /Store on the storage at home/ })
    open([photo('a')])
    expect(choice()).toBeNull()
    cleanup()
    home.connected = true
    try {
      open([photo('a')])
      fireEvent.click(choice()!)
      start()
      expect(await screen.findByText(/It goes to the folder arciva-exports/)).toBeTruthy()
      expect(vi.mocked(exportSelectedPhotos).mock.calls[0][0].toHome).toBe(true)
      expect(triggerBrowserDownload).not.toHaveBeenCalled()
    } finally {
      home.connected = false
    }
  })

  it('saves and shares a native JPEG without a download or a second copy', async () => {
    const nativePromise = vi.fn(async () => ({}))
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, nativePromise })
    const { unmount } = render(
      <ExportDialog
        isOpen
        photos={[{ ...photo('a'), onPhone: true }]}
        projectId="p"
        onClose={() => {}}
        onDevice={async () => [{ nativeId: 'made', name: 'view.jpg' }]}
      />
    )
    startOnDevice()
    const save = await screen.findByRole('button', { name: 'Save to photos' })
    expect(screen.queryByText(/ZIP archive/)).toBeNull()
    fireEvent.click(save)
    expect(await screen.findByText('Saved in the Arciva album.')).toBeInTheDocument()
    expect(save).toBeDisabled()
    expect(nativePromise).toHaveBeenCalledWith('ArcivaFiles', 'save', { ids: ['made'] })
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() =>
      expect(nativePromise).toHaveBeenCalledWith('ArcivaFiles', 'share', { ids: ['made'] })
    )
    unmount()
    await waitFor(() =>
      expect(nativePromise).toHaveBeenCalledWith('ArcivaFiles', 'release', { ids: ['made'] })
    )
    expect(triggerBrowserDownload).not.toHaveBeenCalled()
  })

  it('hands several photos to the share sheet of a phone without a download', async () => {
    setPointer(true)
    open([photo('a'), photo('b'), photo('c')])
    start()
    fireEvent.click(await screen.findByRole('button', { name: 'Share or save to photos' }))
    await waitFor(() => expect(share).toHaveBeenCalledOnce())
    expect(share.mock.calls[0][0].files.map((file: File) => file.name)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
    ])
    expect(triggerBrowserDownload).not.toHaveBeenCalled()
  })

  it('packs many photos into an archive on a phone', async () => {
    setPointer(true)
    open(Array.from({ length: 11 }, (_, index) => photo(`p${index}`)))
    start()
    expect(await screen.findByText('11 photos in a ZIP archive')).toBeTruthy()
    expect(triggerBrowserDownload).toHaveBeenCalledWith('https://server/photos.zip', 'photos.zip')
  })

  it('does not claim the download has started while the app still needs permission', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    setPointer(true)
    open(Array.from({ length: 11 }, (_, index) => photo(`p${index}`)))
    start()
    await screen.findByText('11 photos in a ZIP archive')
    expect(screen.queryByText('The download has started.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
  })

  it('downloads at once on a computer', async () => {
    open([photo('a')])
    start()
    expect(await screen.findByRole('button', { name: 'Download again' })).toBeTruthy()
    expect(triggerBrowserDownload).toHaveBeenCalledWith('blob:x', 'a.jpg')
  })

  it('offers only the download if the device cannot share', async () => {
    setPointer(true)
    Object.assign(navigator, { canShare: () => false })
    open([photo('a')])
    start()
    expect(await screen.findByRole('button', { name: 'Download again' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull()
  })

  it('remembers the choice but not the location', async () => {
    open([photo('a')])
    fireEvent.click(purpose(/To share/))
    fireEvent.click(screen.getByRole('checkbox', { name: /Include where/ }))
    start()
    await screen.findByText('Export ready')
    expect(vi.mocked(exportAsImages).mock.calls[0][0]).toMatchObject({
      sizeMode: 'resize',
      longEdge: 2048,
      includeLocation: true,
    })
    cleanup()
    open([photo('a')])
    expect(purpose(/To share/).checked).toBe(true)
    expect(
      (screen.getByRole('checkbox', { name: /Include where/ }) as HTMLInputElement).checked
    ).toBe(false)
  })

  it('saves own settings as a preset and deletes it', () => {
    open([photo('a')])
    choose('JPEG quality', '70')
    expect(screen.getByText('Own settings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Save as preset/ }))
    fireEvent.change(screen.getByLabelText('Name of the preset'), { target: { value: 'Web' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(purpose(/Web/).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Delete preset/ }))
    expect(purpose(/Web/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete the preset' }))
    expect(screen.queryByRole('radio', { name: /Web/ })).toBeNull()
  })

  it('offers a quality for AVIF, but no largest size', () => {
    open([photo('a')])
    choose('Format', 'AVIF')
    expect(screen.getByLabelText('Quality')).toBeTruthy()
    expect(screen.queryByLabelText('Largest file in KB')).toBeNull()
    choose('Format', 'TIFF')
    expect(screen.queryByLabelText('Quality')).toBeNull()
  })

  it('keeps running when more photos arrive', async () => {
    vi.mocked(exportAsImages).mockReturnValue(new Promise(() => {}))
    const view = open([photo('a')], true)
    start()
    view.rerender(
      <ExportDialog
        isOpen
        photos={[photo('a'), photo('b')]}
        everything
        projectId="project"
        onClose={() => {}}
      />
    )
    expect(await screen.findByText('0 of 1 photos')).toBeTruthy()
  })

  it('exports with a watermark, own names and a largest size', async () => {
    open([photo('a')])
    fireEvent.change(screen.getByLabelText('Watermark'), { target: { value: '© Ada' } })
    fireEvent.change(screen.getByLabelText('Place of the watermark'), {
      target: { value: 'center' },
    })
    fireEvent.change(screen.getByLabelText('Largest file in KB'), { target: { value: '500' } })
    choose('Sharpen for the output', 'Low')
    fireEvent.change(screen.getByLabelText('File names'), { target: { value: 'own' } })
    const pattern = screen.getByLabelText('Pattern of the names')
    const button = screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement
    fireEvent.change(pattern, { target: { value: '{place}' } })
    expect(screen.getByRole('alert').textContent).toBe('{place} is unknown.')
    expect(button.disabled).toBe(true)
    fireEvent.change(pattern, { target: { value: '{date} {number}' } })
    start()
    await screen.findByText('Export ready')
    expect(vi.mocked(exportAsImages).mock.calls[0][0]).toMatchObject({
      watermark: { text: '© Ada', place: 'center' },
      maxFileKb: 500,
      sharpening: 'low',
      namePattern: '{date} {number}',
    })
  })

  it('knows presets of earlier versions', () => {
    const settings = { outputFormat: 'PNG', rawHandling: 'developed', sizeMode: 'original' }
    localStorage.setItem(
      'workspace-export-presets',
      JSON.stringify([{ id: 'old', name: 'Old one', settings }])
    )
    open([photo('a')])
    fireEvent.click(purpose(/Old one/))
    expect(purpose(/Old one/).checked).toBe(true)
  })

  it('names photos that were left out', async () => {
    vi.mocked(exportSelectedPhotos).mockImplementation(async (_, options) => {
      options?.onSkipped?.(['broken.jpg'])
      return { url: 'https://server/photos.zip', filename: 'photos.zip' }
    })
    open([photo('a'), photo('broken'), photo('c')])
    start()
    expect(await screen.findByText('broken.jpg')).toBeInTheDocument()
    expect(screen.getByText(/1 photo could not be read and was left/)).toBeInTheDocument()
    expect(screen.getByText('2 photos in a ZIP archive')).toBeInTheDocument()
  })

  it('offers only settings and presets the phone can apply to the whole selection', async () => {
    setPointer(true)
    home.connected = true
    const server = { ...FULL_SIZE, outputFormat: 'PNG' as const, namePattern: '{date}' }
    rememberExportSettings(server)
    const presets = [
      { name: 'Pocket', settings: { sizeMode: 'resize', longEdge: 800, jpegQuality: 70 } },
      { name: 'Print', settings: { outputFormat: 'PNG' } },
      { name: 'Stamped', settings: { watermark: { ...FULL_SIZE.watermark, text: '© Ada' } } },
      { name: 'Map', settings: { includeLocation: true } },
      { name: 'Sheet', settings: { contactSheetEnabled: true } },
      { name: 'Named', settings: { namePattern: '{number}' } },
      { name: 'Sharp', settings: { sharpening: 'low' } },
      { name: 'Limited', settings: { maxFileKb: 500 } },
      { name: 'Camera', settings: { rawHandling: 'raw' } },
    ]
    localStorage.setItem(
      'workspace-export-presets',
      JSON.stringify(presets.map((preset) => ({ ...preset, id: preset.name })))
    )
    const onDevice = vi.fn(async () => [new File(['x'], 'a.jpg')])
    const dialog = (onPhone: boolean) => (
      <ExportDialog
        isOpen
        photos={[
          { id: 'a', onPhone },
          { id: 'b', pairedAssetType: 'RAW', edited: true },
        ]}
        projectId="p"
        onClose={() => {}}
        onDevice={onDevice}
      />
    )
    const { rerender } = render(dialog(true))
    expect(screen.queryByRole('radio', { name: 'PNG' })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/1 photo.*only on this phone.*JPEG/)
    const purposes = within(screen.getByRole('group', { name: 'Purpose' }))
    expect(purposes.getAllByRole('radio')).toHaveLength(3)
    expect(purpose(/Largest available size/)).toBeChecked()
    expect(purpose(/To share/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByText('Settings'))
    expect(screen.getAllByRole('radiogroup')).toEqual([
      screen.getByRole('radiogroup', { name: 'JPEG quality' }),
    ])
    expect(screen.queryByRole('group', { name: 'Pairs of RAW and JPEG' })).toBeNull()
    for (const label of ['Watermark', 'File names', 'Largest file in KB']) {
      expect(screen.queryByLabelText(label)).toBeNull()
    }
    fireEvent.click(purpose(/Pocket/))
    expect(purpose(/Pocket/)).toBeChecked()
    expect(screen.getByLabelText('Longest side in pixels')).toHaveValue(800)
    rerender(dialog(false))
    expect(purpose(/^PNG$/)).toBeChecked()
    expect(screen.getByLabelText('Pattern of the names')).toHaveValue('{date}')
    expect(purpose(/Stamped/)).toBeInTheDocument()
    rerender(dialog(true))
    expect(purpose(/Pocket/)).toBeChecked()
    startOnDevice()
    await screen.findByText('Export ready')
    expect(onDevice).toHaveBeenCalledWith(
      { sizeMode: 'resize', longEdge: 800, jpegQuality: 70 },
      expect.anything()
    )
    expect(JSON.parse(localStorage.getItem('workspace-export-last')!)).toEqual(server)
    cleanup()
    render(dialog(true))
    expect(purpose(/Pocket/)).toBeChecked()
  })

  it('keeps hidden presets safe when saving a phone preset with the same name', () => {
    const stored = JSON.stringify([
      { id: 'one', name: 'Print', settings: { outputFormat: 'TIFF' } },
    ])
    localStorage.setItem('workspace-export-presets', stored)
    connection(false)
    render(
      <ExportDialog
        isOpen
        photos={[photo('a')]}
        projectId="p"
        onClose={() => {}}
        onDevice={vi.fn()}
      />
    )
    fireEvent.click(screen.getByText('Settings'))
    choose('JPEG quality', '70')
    fireEvent.click(screen.getByRole('button', { name: /Save as preset/ }))
    const name = screen.getByLabelText('Name of the preset')
    fireEvent.change(name, { target: { value: 'Print' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(localStorage.getItem('workspace-export-presets')).toBe(stored)
    fireEvent.change(name, { target: { value: 'Phone' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(purpose(/^Phone$/)).toBeChecked()
    connection(true)
    expect(purpose(/^Print$/)).toBeInTheDocument()
  })

  it('restores the server draft and validation when the connection comes back', async () => {
    home.connected = true
    const onDevice = vi.fn()
    render(
      <ExportDialog
        isOpen
        photos={[photo('a')]}
        projectId="project"
        onClose={() => {}}
        onDevice={onDevice}
      />
    )
    fireEvent.click(screen.getByText('Settings'))
    choose('Format', 'PNG')
    choose('Contact sheet', 'PDF')
    fireEvent.click(screen.getByRole('checkbox', { name: /Include where/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Store on the storage/ }))
    fireEvent.change(screen.getByLabelText('Watermark'), { target: { value: '© Ada' } })
    fireEvent.change(screen.getByLabelText('File names'), { target: { value: 'own' } })
    fireEvent.change(screen.getByLabelText('Pattern of the names'), { target: { value: '{bad}' } })
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
    connection(false)
    expect(screen.queryByRole('radio', { name: /To edit further/ })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/Without a connection.*JPEG/)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Export as JPEG' })).toBeEnabled()
    choose('JPEG quality', '70')
    const edge = screen.getByLabelText('Longest side in pixels')
    fireEvent.change(edge, { target: { value: '5' } })
    expect(screen.getByRole('button', { name: 'Export as JPEG' })).toBeDisabled()
    fireEvent.change(edge, { target: { value: '900' } })
    connection(true)
    expect(screen.getByRole('status')).toHaveTextContent(/server will export/)
    expect(purpose(/^PNG$/)).toBeChecked()
    expect(purpose(/^PDF$/)).toBeChecked()
    expect(screen.getByLabelText('Watermark')).toHaveValue('© Ada')
    expect(screen.getByLabelText('Pattern of the names')).toHaveValue('{bad}')
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Pattern of the names'), { target: { value: '{date}' } })
    start()
    await screen.findByText('Export ready')
    expect(vi.mocked(exportSelectedPhotos).mock.calls[0][0]).toMatchObject({
      outputFormat: 'PNG',
      contactSheetEnabled: true,
      contactSheetFormat: 'PDF',
      watermark: { text: '© Ada' },
      namePattern: '{date}',
      includeLocation: true,
      toHome: true,
      sizeMode: 'original',
    })
    expect(onDevice).not.toHaveBeenCalled()
  })

  it('makes the files on the device while there is no connection', async () => {
    const { default: german } = await import('../../../locales/de')
    setTexts(german.texts)
    const onDevice = vi.fn(async () => [new File(['x'], 'a.jpg', { type: 'image/jpeg' })])
    render(
      <ExportDialog
        isOpen
        photos={[photo('a'), photo('b')]}
        projectId="project"
        onClose={() => {}}
        onDevice={onDevice}
      />
    )
    expect(screen.queryByText(/Ohne Verbindung/)).toBeNull()
    connection(false)
    expect(screen.getByRole('status')).toHaveTextContent(/Ohne Verbindung.*JPEG.*Wasserzeichen/)
    expect(purpose(/Maximale Auflösung/)).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Als JPEG exportieren' }))
    await waitFor(() => expect(triggerBrowserDownload).toHaveBeenCalledWith('blob:x', 'a.jpg'))
    expect(onDevice).toHaveBeenCalledOnce()
    expect(exportSelectedPhotos).not.toHaveBeenCalled()
  })
})
