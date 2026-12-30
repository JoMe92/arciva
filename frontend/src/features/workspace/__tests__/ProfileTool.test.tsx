import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchPhotoProfiles,
  fetchProfileNames,
  type PhotoProfiles,
} from '../../../shared/api/profiles'
import { ProfileTool } from '../components/ProfileTool'

vi.mock('../../../shared/api/profiles', async (original) => ({
  ...(await original<typeof import('../../../shared/api/profiles')>()),
  fetchPhotoProfiles: vi.fn(),
  fetchProfileNames: vi.fn(),
}))

const profile = (id: string, name: string, in_camera = true, measured = true) => ({
  id,
  name,
  description: `About ${name}`,
  in_camera,
  measured,
})
const FUJI: PhotoProfiles = {
  available: true,
  colors_known: true,
  camera: 'X-T3',
  used: 'fujifilm-classic-chrome',
  profiles: [
    profile('arciva-standard', 'Arciva Standard'),
    profile('fujifilm-provia', 'PROVIA'),
    profile('fujifilm-classic-chrome', 'Classic Chrome'),
    profile('fujifilm-reala-ace', 'REALA ACE', false, false),
  ],
}
const VELVIA: PhotoProfiles = {
  ...FUJI,
  used: 'fujifilm-velvia-v2',
  profiles: [
    ...FUJI.profiles,
    {
      ...profile('fujifilm-velvia-v2', 'Velvia / Vivid', true, false),
      previous: { id: 'fujifilm-velvia', description: 'Original colors', measured: true },
    },
  ],
}

function show(value: string | null, answer: () => Promise<PhotoProfiles>, disabled = false) {
  vi.mocked(fetchPhotoProfiles).mockImplementation(answer)
  const onChange = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ProfileTool
        photo={{
          id: 'a1',
          type: 'RAW',
          previewSrc: 'http://server/v1/assets/a1/preview?v=abc-p.r1',
        }}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    </QueryClientProvider>
  )
  return onChange
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchProfileNames).mockReturnValue(new Promise(() => {}))
})

describe('ProfileTool', () => {
  it('starts with the standard and marks the look of the camera', async () => {
    show(null, () => Promise.resolve(FUJI))
    expect(await screen.findByRole('radio', { name: 'Arciva Standard' })).toBeChecked()
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByRole('radio', { name: 'In camera, Classic Chrome' })).not.toBeChecked()
  })

  it('only offers the latest version for new edits', async () => {
    show(null, () => Promise.resolve(VELVIA))
    expect(await screen.findByRole('radio', { name: 'Arciva Standard' })).toBeChecked()
    const choices = screen.getAllByRole('radio', { name: /Velvia/ })
    expect(choices).toHaveLength(1)
    expect(choices[0]).toHaveAccessibleName('In camera, Velvia / Vivid, approximated')
    expect(choices[0].querySelector('img')?.src).toContain('/developed/fujifilm-velvia-v2/')
  })

  it('keeps the previous version selected until the user chooses the new one', async () => {
    const onChange = show('fujifilm-velvia', () => Promise.resolve(VELVIA))
    const old = await screen.findByRole('radio', { name: 'v1 · Velvia / Vivid' })
    expect(old).toBeChecked()
    expect(old.tabIndex).toBe(0)
    expect(old.querySelector('img')?.src).toContain('/developed/fujifilm-velvia/')
    expect(old).toHaveAttribute('title', 'v1 · Velvia / Vivid: Original colors')
    expect(fetchProfileNames).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('radio', { name: 'Arciva Standard' })).not.toBeChecked()
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'In camera, Velvia / Vivid, approximated' }))
    expect(onChange).toHaveBeenCalledWith('fujifilm-velvia-v2')
  })

  it('shows the profiles before the file is read, and what is wrong with it afterwards', async () => {
    let finish = (_: PhotoProfiles) => {}
    vi.mocked(fetchProfileNames).mockResolvedValue(FUJI)
    show(null, () => new Promise((resolve) => (finish = resolve)))
    expect(await screen.findByRole('radio', { name: 'PROVIA' })).toBeEnabled()
    finish({ ...FUJI, available: false })
    expect(await screen.findByText(/cannot be developed/)).toBeInTheDocument()
  })

  it('switches to a profile and back to the standard', async () => {
    const onChange = show('fujifilm-provia', () => Promise.resolve(FUJI))
    fireEvent.click(await screen.findByRole('radio', { name: /Classic Chrome/ }))
    expect(onChange).toHaveBeenLastCalledWith('fujifilm-classic-chrome')
    fireEvent.click(screen.getByRole('radio', { name: 'Arciva Standard' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('shows the photo itself with each profile', async () => {
    show(null, () => Promise.resolve(FUJI))
    const option = await screen.findByRole('radio', { name: 'PROVIA' })
    expect(option.querySelector('img')).toHaveAttribute(
      'src',
      'http://server/v1/assets/a1/developed/fujifilm-provia/thumb?v=abc-p.r1'
    )
  })

  it('has the look of the camera right after the standard', async () => {
    show(null, () => Promise.resolve(FUJI))
    await screen.findByRole('radio', { name: 'PROVIA' })
    const names = screen.getAllByRole('radio').map((option) => option.getAttribute('aria-label'))
    expect(names).toEqual(['Arciva Standard', 'In camera, Classic Chrome', 'PROVIA'])
  })

  it('keeps the profiles in place for the next photo, without its pictures', async () => {
    vi.mocked(fetchPhotoProfiles).mockImplementation((id) =>
      id === 'a1' ? Promise.resolve(FUJI) : new Promise(() => {})
    )
    const client = new QueryClient()
    const tool = (id: string) => (
      <QueryClientProvider client={client}>
        <ProfileTool photo={{ id, type: 'RAW' }} value={null} disabled={false} onChange={vi.fn()} />
      </QueryClientProvider>
    )
    const { rerender } = render(tool('a1'))
    await screen.findByRole('radio', { name: 'PROVIA' })
    rerender(tool('a2'))
    const option = screen.getByRole('radio', { name: 'PROVIA' })
    expect(option).toBeDisabled()
    expect(option.querySelector('img')).toBeNull()
  })

  it('offers newer looks on request and says that they are approximated', async () => {
    show(null, () => Promise.resolve(FUJI))
    const more = await screen.findByRole('button', { name: 'Show 1 from other cameras' })
    expect(screen.queryByRole('radio', { name: /REALA/ })).toBeNull()
    fireEvent.click(more)
    expect(screen.getByRole('radio', { name: 'REALA ACE, approximated' })).toBeInTheDocument()
  })

  it('shows the chosen one even if it is from another camera', async () => {
    show('fujifilm-reala-ace', () => Promise.resolve(FUJI))
    expect(await screen.findByRole('radio', { name: /REALA/ })).toBeChecked()
  })

  it.each([
    ['fujifilm-velvia', 'v1 · Velvia / Vivid'],
    ['fujifilm-velvia-v2', 'Velvia / Vivid, approximated'],
  ])('shows only the copied version %s from another maker', async (value, label) => {
    const sony = {
      ...FUJI,
      camera: 'ILCE-6400',
      used: 'sony-neutral',
      profiles: [
        FUJI.profiles[0],
        profile('sony-neutral', 'Neutral'),
        profile('sony-film', 'Film', false),
      ],
    }
    vi.mocked(fetchProfileNames).mockImplementation(async (_, __, selected) =>
      selected ? VELVIA : sony
    )
    show(value, () => Promise.resolve(sony))
    const chosen = await screen.findByRole('radio', { name: label, checked: true })
    expect(chosen.querySelector('img')?.src).toContain(`/developed/${value}/`)
    expect(screen.getAllByRole('radio', { name: /Velvia/ })).toHaveLength(1)
    expect(screen.queryByRole('radio', { name: /PROVIA/ })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Arciva Standard' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'In camera, Neutral' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Show 1 from other cameras' })).toBeEnabled()
    expect(fetchProfileNames).toHaveBeenLastCalledWith('a1', expect.anything(), value)
    expect(fetchPhotoProfiles).toHaveBeenCalledTimes(1)
  })

  it('counts an unknown profile as the standard', async () => {
    vi.mocked(fetchProfileNames).mockResolvedValue(FUJI)
    show('gone', () => Promise.resolve(FUJI))
    expect(await screen.findByRole('radio', { name: 'Arciva Standard', checked: true })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Show 1 from other cameras' })).toBeEnabled()
  })

  it('is one stop for Tab, and the arrow keys choose', async () => {
    const onChange = show('fujifilm-provia', () => Promise.resolve(FUJI))
    const chosen = await screen.findByRole('radio', { name: 'PROVIA' })
    const stops = screen.getAllByRole('radio').filter((option) => option.tabIndex === 0)
    expect(stops).toEqual([chosen])
    chosen.focus()
    fireEvent.keyDown(chosen, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('radio', { name: 'Arciva Standard' })).toHaveFocus()
  })

  it('says when the camera chose the look itself', async () => {
    show(null, () => Promise.resolve({ ...FUJI, used: null, automatic: true }))
    expect(await screen.findByText('The camera was set to “Auto”.')).toBeInTheDocument()
  })

  it('explains files that cannot be developed', async () => {
    show(null, () => Promise.resolve({ ...FUJI, available: false }))
    expect(await screen.findByText(/cannot be developed/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('says when the camera is too new for exact colors', async () => {
    show(null, () => Promise.resolve({ ...FUJI, camera: 'X-T6', colors_known: false }))
    expect(await screen.findByRole('note')).toHaveTextContent('does not know the X-T6 yet')
    expect(screen.getByRole('radio', { name: 'Arciva Standard' })).toBeChecked()
  })

  it('says when the profiles cannot be loaded', async () => {
    show(null, () => Promise.reject(new Error('offline')))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
  })
})
