import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import DownloadNotice from '../../features/phone/DownloadNotice'
import ModalShell from '../../components/modals/ModalShell'
import german from '../../locales/de'
import { setTexts } from '../i18n'
import ChangeServer from '../../features/auth/ChangeServer'
import de from '../../locales/de'
import ConnectServer from '../../pages/ConnectServer'
import { triggerBrowserDownload } from '../downloads'
import { setTexts } from '../i18n'
import { settingsToMove } from '../movedSettings'
import { addSharing, hasPlugin, isNative, needsServer, serverOrigin } from '../native'
import { primeTheme } from '../theme'

let allSaved = true
vi.mock('../saving/outbox', async (original) => ({
  ...(await original<object>()),
  sendNow: async () => allSaved,
}))

type Call = [plugin: string, method: string, options: Record<string, unknown>]

const app = window as Window & { Capacitor?: unknown }
let calls: Call[]
let answer: (method: string) => Promise<unknown>

beforeEach(() => {
  calls = []
  answer = async (method) => (method === 'create' ? { id: `file-${calls.length}` } : undefined)
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: (...call: Call) => {
      calls.push(call)
      return answer(call[1])
    },
  }
})

afterEach(() => {
  setTexts({})
  delete app.Capacitor
  delete (navigator as { share?: unknown }).share
  delete (navigator as { canShare?: unknown }).canShare
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  setTexts({})
})

const methods = () => calls.map(([, method]) => method)

describe('app for phones', () => {
  it('knows what the app can do and where the server is', () => {
    // The app for Android has every part, and the address of the server.
    expect(hasPlugin('ArcivaCard')).toBe(true)
    expect(serverOrigin()).toBe(window.location.origin)
    Object.assign(app.Capacitor!, {
      plugins: ['ArcivaFiles'],
      server: 'https://photos.example.com',
    })
    expect([hasPlugin('ArcivaFiles'), hasPlugin('ArcivaCard')]).toEqual([true, false])
    expect(serverOrigin()).toBe('https://photos.example.com')
  })

  it('changes nothing in a browser', () => {
    delete app.Capacitor
    addSharing()
    expect(isNative()).toBe(false)
    expect(needsServer()).toBe(false)
    expect(hasPlugin('ArcivaFiles')).toBe(false)
    expect(serverOrigin()).toBe(window.location.origin)
    expect('share' in navigator).toBe(false)
  })

  it('shares large files in parts', async () => {
    addSharing()
    const bytes = new Uint8Array(3 * 256 * 1024 + 5).map((_, index) => index % 251)
    const files = [
      new File([bytes], 'a.jpg', { type: 'image/jpeg' }),
      new File([], 'b.jpg', { type: 'image/jpeg' }),
    ]
    expect(navigator.canShare({ files })).toBe(true)
    await navigator.share({ files, title: 'Harbour', url: 'https://example.com' })

    expect(methods()).toEqual(['create', 'append', 'append', 'create', 'share'])
    const sent = calls
      .filter(([, method]) => method === 'append')
      .map(([, , { data }]) => atob(data as string))
      .join('')
    expect(sent.length).toBe(bytes.length)
    expect(sent.charCodeAt(bytes.length - 1)).toBe(bytes[bytes.length - 1])
    expect(calls[4][2]).toEqual({
      ids: ['file-1', 'file-4'],
      title: 'Harbour',
      text: 'https://example.com',
    })
  })

  it('saves files that the page has made', async () => {
    render(<DownloadNotice />)
    let finish!: () => void
    const saved = new Promise<void>((resolve) => {
      finish = resolve
    })
    const respond = answer
    answer = async (method) => (method === 'save' ? saved : respond(method))
    const fetched = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['x'], { type: 'image/png' }),
    }))
    vi.stubGlobal('fetch', fetched)
    triggerBrowserDownload('blob:https://photos.example.com/1', 'collage.png')
    await waitFor(() => expect(methods()).toEqual(['create', 'append', 'save']))
    expect(calls[0][2]).toEqual({ name: 'collage.png', type: 'image/png' })
    expect(screen.queryByRole('status')).toBeNull()
    await act(async () => finish())
    expect(screen.getByRole('status')).toHaveTextContent('Saved “collage.png” on this device.')
  })

  it('lets the user retry a failed save after the original link has expired', async () => {
    const view = render(
      <>
        <DownloadNotice />
        <ModalShell title="Export ready" onClose={() => {}}>
          collage.png
        </ModalShell>
      </>
    )
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const fetched = vi.fn().mockResolvedValueOnce({
      ok: true,
      blob: async () => new Blob(['x'], { type: 'image/png' }),
    })
    vi.stubGlobal('fetch', fetched)
    const respond = answer
    answer = async (method) => {
      if (method === 'save') throw new Error('internal detail')
      return respond(method)
    }
    triggerBrowserDownload('blob:https://photos.example.com/1', 'collage.png')
    const dialog = within(screen.getByRole('dialog', { name: 'Export ready' }))
    const failure = await dialog.findByRole('alert')
    expect(alert).not.toHaveBeenCalled()
    expect(failure).toHaveTextContent('Could not save “collage.png”')
    expect(failure).not.toHaveTextContent('internal detail')
    expect(within(failure).getByRole('button', { name: 'Try again' })).toBeEnabled()
    const close = within(failure).getByRole('button', { name: 'Close message' })
    act(() => close.focus())
    fireEvent.keyDown(close, { key: 'Tab' })
    expect(close).not.toHaveFocus()
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    expect(screen.queryByRole('status')).toBeNull()
    view.rerender(
      <>
        <DownloadNotice />
      </>
    )
    answer = respond
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved “collage.png” on this device.'
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(methods()).toEqual(['create', 'append', 'save', 'create', 'append', 'save'])
    expect(calls[3][2]).toEqual(calls[0][2])
  })

  it('explains an expired file in German without retrying an unreadable link', async () => {
    setTexts(german.texts)
    render(<DownloadNotice />)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Failed to fetch')))
    triggerBrowserDownload('blob:expired', 'collage.png')
    const failure = await screen.findByRole('alert')
    expect(failure).toHaveTextContent(
      'Die Datei konnte nicht gelesen werden. Exportiere sie erneut.'
    )
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
    fireEvent.click(within(failure).getByRole('button', { name: 'Meldung schließen' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls).toEqual([])
  })

  it('keeps failures when the next file succeeds and drops retries on account change', async () => {
    const view = render(<DownloadNotice key="first" />)
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob([]) }))
    const respond = answer
    answer = async (method) => {
      if (method === 'save') throw new Error('Arciva may not save files on this device.')
      return respond(method)
    }
    triggerBrowserDownload('blob:first', 'first.pdf')
    const failure = await screen.findByRole('alert')
    expect(failure).toHaveTextContent('Could not save “first.pdf”. Allow Arciva')
    answer = respond
    await act(async () => {
      triggerBrowserDownload('blob:next', 'next.pdf')
    })
    expect(methods()).toEqual(['create', 'save', 'create', 'save'])
    expect(failure).toBeInTheDocument()
    view.rerender(<DownloadNotice key="second" />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows icons of the system that fit the theme', () => {
    window.localStorage.setItem('arciva-theme-mode', 'dark')
    primeTheme()
    window.localStorage.removeItem('arciva-theme-mode')
    expect(calls).toEqual([['SystemBars', 'setStyle', { style: 'DARK' }]])
  })

  it.each([
    [
      'This is no address of a server.',
      'Gib eine gültige Serveradresse ein, etwa photos.example.com.',
    ],
    [
      'There is a server, but no Arciva at this address.',
      'Unter dieser Adresse läuft kein Arciva. Prüfe die Adresse im Browser.',
    ],
    [
      'No server answers at this address. Is this device in the same network?',
      'Unter dieser Adresse antwortet kein Server. Prüfe die Adresse und die Netzwerkverbindung.',
    ],
    [
      'The certificate of this server is not trusted. Install it on this device first.',
      'Dieses Gerät vertraut dem Serverzertifikat nicht. Kläre die Adresse und das Zertifikat mit dem Betreiber.',
    ],
  ])('describes "%s" at the focused address in German', async (message, translated) => {
    setTexts(de.texts, de.fromServer)
    answer = async () => {
      throw new Error(message)
    }
    render(<ConnectServer />)
    const input = screen.getByRole('textbox', { name: 'Adresse' })
    const connect = screen.getByRole('button', { name: 'Verbinden' })
    fireEvent.change(input, { target: { value: 'raspberrypi:8000' } })
    connect.focus()
    fireEvent.click(connect)
    expect(await screen.findByRole('alert')).toHaveTextContent(translated)
    expect(input).toHaveAccessibleDescription(translated)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveFocus()
    expect(input).toHaveValue('raspberrypi:8000')
    expect(connect).toBeEnabled()
    fireEvent.change(input, { target: { value: 'photos.example.com' } })
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['This app works only on this phone.', 'Diese App funktioniert nur auf diesem Handy.'],
    ['A new server message.', 'A new server message.'],
  ])('keeps "%s" on the form and leaves the address valid', async (message, expected) => {
    setTexts(de.texts, de.fromServer)
    answer = async () => {
      throw new Error(message)
    }
    render(<ConnectServer />)
    const input = screen.getByRole('textbox', { name: 'Adresse' })
    fireEvent.change(input, { target: { value: 'photos.example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verbinden' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(expected)
    expect(alert).toHaveClass('message--danger')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveFocus()
  })

  it('asks for the server, and says why it did not work', async () => {
    answer = async () => {
      throw new Error('No server answers at this address. Is this device in the same network?')
    }
    render(<ConnectServer />)
    const input = screen.getByLabelText('Address')
    fireEvent.change(input, { target: { value: 'raspberrypi:8000' } })
    fireEvent.submit(input.closest('form')!)
    expect(input).toHaveAttribute('readonly')
    expect(await screen.findByRole('alert')).toHaveTextContent('No server answers')
    expect(input).not.toHaveAttribute('readonly')
    expect(input).toHaveFocus()
    expect(calls).toEqual([
      ['ArcivaServer', 'connect', { address: 'raspberrypi:8000', settings: settingsToMove() }],
    ])
    const connect = screen.getByRole('button', { name: 'Connect' })
    expect(connect).toBeEnabled()
    answer = async () => undefined
    fireEvent.click(connect)
    await waitFor(() => expect(methods()).toEqual(['connect', 'connect']))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(needsServer('arciva.invalid')).toBe(true)
  })

  it('leaves the address only when every change is in the library of the phone', async () => {
    allSaved = false
    render(<ConnectServer />)
    const input = screen.getByLabelText('Address')
    fireEvent.change(input, { target: { value: 'raspberrypi:8000' } })
    fireEvent.submit(input.closest('form')!)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not every change is saved')
    expect(alert).toHaveClass('message--danger')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(calls).toEqual([])
    allSaved = true
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(methods()).toEqual(['connect']))
  })

  it('leads from the login back to the phone only if it was used without a server', async () => {
    answer = async () => ({ alone: false, before: false })
    const page = render(<ChangeServer />)
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.getByRole('button')).toHaveTextContent('Change server')
    page.unmount()
    answer = async () => ({ alone: false, before: true })
    render(<ChangeServer />)
    expect(
      await screen.findByRole('button', { name: /Back to this phone without a server/ })
    ).toBeEnabled()
  })
})
