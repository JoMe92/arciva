import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SharedGallery from '../SharedGallery'
import { sharedToken } from '../../app/pages'

const GALLERY = {
  title: 'Norway',
  downloads: false,
  complete: true,
  photos: [
    { number: 1, width: 600, height: 400 },
    // The second one is in the trash.
    { number: 3, width: 400, height: 600 },
  ],
}
const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }))

function show(fetchMock: ReturnType<typeof answer>) {
  vi.stubGlobal('fetch', fetchMock)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SharedGallery token="secret" />
    </QueryClientProvider>
  )
}

describe('SharedGallery', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('shows the photos and asks for nothing else', async () => {
    const fetchMock = answer(GALLERY)
    show(fetchMock)
    expect(await screen.findByRole('heading', { name: 'Norway' })).toBeInTheDocument()
    expect(screen.getByText('2 photos')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open photo 2' }))
    const dialog = screen.getByRole('dialog', { name: 'Photo 2 of 2' })
    expect(screen.getByAltText('Photo 2').getAttribute('src')).toMatch(
      /\/v1\/shared\/secret\/photos\/3\/preview$/
    )
    expect(screen.queryByRole('link', { name: 'Download' })).toBeNull()
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(dialog).toHaveAccessibleName('Photo 2 of 2')
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(dialog).toHaveAccessibleName('Photo 1 of 2')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/shared\/secret$/), {
      credentials: 'include',
    })
  })

  it('asks for the password first', async () => {
    let entered = false
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/visit')) {
        entered = String(init?.body).includes('fjord')
        return entered
          ? new Response(null, { status: 204 })
          : Response.json({ detail: 'This password is wrong.' }, { status: 403 })
      }
      return entered ? Response.json(GALLERY) : Response.json({ detail: 'x' }, { status: 403 })
    })
    show(fetchMock as unknown as ReturnType<typeof answer>)
    const field = await screen.findByLabelText(/^Password/)
    const enter = (value: string) => {
      fireEvent.change(field, { target: { value } })
      fireEvent.click(screen.getByRole('button', { name: 'Show the photos' }))
    }
    enter('wrong')
    expect(await screen.findByRole('alert')).toHaveTextContent('This password is wrong.')
    enter('fjord')
    expect(await screen.findByRole('heading', { name: 'Norway' })).toBeInTheDocument()
  })

  it('offers downloads if the owner does', async () => {
    show(answer({ ...GALLERY, downloads: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open photo 1' }))
    expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toMatch(
      /\/photos\/1\/download$/
    )
  })

  it('explains a link that has ended', async () => {
    show(answer({ detail: 'This gallery does not exist any more.' }, 404))
    expect(
      await screen.findByRole('heading', { name: 'This gallery is not available' })
    ).toBeInTheDocument()
  })

  it('is told apart from the pages of the application', () => {
    expect(sharedToken('/g/abc_-1')).toBe('abc_-1')
    expect(sharedToken('/g/abc/')).toBe('abc')
    for (const path of ['/', '/g', '/g/', '/galleries', '/g/a/b', '/projects/g'])
      expect(sharedToken(path)).toBeNull()
  })

  it('lets visitors choose, write and send', async () => {
    const gallery = {
      ...GALLERY,
      selection: true,
      selection_limit: 1,
      selection_sent: false,
      photos: GALLERY.photos.map((photo) => ({ ...photo, chosen: false, note: '' })),
    }
    const sent: [string, unknown][] = []
    let refuse = false
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.method) return Response.json(gallery)
      if (refuse) return Response.json({ detail: 'Try later.' }, { status: 503 })
      sent.push([url.split('/secret/')[1], JSON.parse(String(init.body))])
      if (url.endsWith('/send')) gallery.selection_sent = true
      return new Response(null, { status: 204 })
    })
    show(fetchMock as unknown as ReturnType<typeof answer>)
    const second = await screen.findByRole('button', { name: 'Choose photo 2' })
    fireEvent.click(second)
    expect(second).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('1 of 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open photo 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    const note = screen.getByLabelText('Note about this photo')
    fireEvent.change(note, { target: { value: 'Brighter ' } })
    // Moves in the text, not to the next photo.
    fireEvent.keyDown(note, { key: 'ArrowRight' })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(sent).toEqual([
        ['choices/3', { chosen: true, note: '' }],
        ['choices/1', { chosen: false, note: 'Brighter' }],
      ])
    )

    refuse = true
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }))
    expect(await screen.findByText('Try later.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose' })).toHaveAttribute('aria-pressed', 'false')
    refuse = false

    fireEvent.click(await screen.findByRole('button', { name: 'Choose photo 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send selection' }))
    fireEvent.change(screen.getByLabelText(/^Message/), { target: { value: 'Thanks' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Your selection was sent. Thank you.')).toBeInTheDocument()
    expect(sent.at(-1)).toEqual(['choices/send', { message: 'Thanks' }])
  })
})
