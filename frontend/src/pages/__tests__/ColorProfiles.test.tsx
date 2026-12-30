import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../shared/api/colorProfiles'
import { getAsset } from '../../shared/api/assets'
import * as tables from '../../shared/api/lookupTables'
import { triggerBrowserDownload } from '../../shared/downloads'
import ColorProfiles from '../ColorProfiles'
import FilmProfile from '../FilmProfile'

vi.mock('../../shared/api/colorProfiles', async (original) => ({
  ...(await original<typeof api>()),
  fetchColorProfiles: vi.fn(),
  addColorProfile: vi.fn(),
  changeColorProfile: vi.fn(),
  deleteColorProfile: vi.fn(),
  fitFilm: vi.fn(),
  lookupTableOfFilm: vi.fn(),
  readColorChart: vi.fn(),
}))
vi.mock('../../shared/api/lookupTables', async (original) => ({
  ...(await original<typeof tables>()),
  fetchLookupTables: vi.fn(),
  deleteLookupTable: vi.fn(),
}))
vi.mock('../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  getAsset: vi.fn(async () => ({ original_filename: 'chart.tif', thumb_url: null })),
}))
vi.mock('../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))
vi.mock('../../features/agent/Agent', () => ({ AgentButton: () => null }))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))
// The library has tests of its own.
vi.mock('../../features/hub/ImageHubBrowser', () => ({
  default: ({ onSelect }: { onSelect: (tiles: object[], selected: boolean) => void }) => {
    const file = (id: string, type: string) => ({
      asset_id: id,
      type,
      original_filename: `${id}.x`,
      preview_url: '/p.jpg',
      projects: [{ metadata_state: { edits: { quick_fix: { film: { base: 1 } } } } }],
    })
    const tile = { id: 't', primary: file('jpeg', 'JPEG'), secondary: file('raw', 'RAW') }
    return (
      <button type="button" onClick={() => onSelect([tile], true)}>
        Photo in the library
      </button>
    )
  },
}))

const colors = (value: number) =>
  Array.from({ length: 24 }, (): api.Triple => [value, value, value])
const LOOK = { matrix: [0, 0, 0, 0, 0, 0] } as unknown as api.FilmFit['look']
const FILM: api.ColorProfile = {
  id: 'f1',
  name: 'Portra',
  kind: 'film',
  camera: null,
  calibration: null,
  film: {
    film: 'Portra 400',
    light: 'Daylight',
    source: 'raw',
    charts: [],
    exposure: 0,
    color: true,
  },
  created_at: '2026-12-24T12:00:00Z',
}
const CAMERA: api.ColorProfile = {
  ...FILM,
  id: 'c1',
  name: 'My X-T5',
  kind: 'calibration',
  camera: 'X-T5',
  film: null,
  calibration: {
    lights: [{ kelvin: 5400, matrix: [0, 0, 0, 0, 0, 0], label: 'Sun' }],
    from_xyz: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  },
}
const FIT: api.FilmFit = {
  look: LOOK,
  color: true,
  average: 1.1,
  worst: 3,
  before: 7.5,
  exposures: [0.1],
  exposure: 0,
  wanted: [colors(0.4)],
  shown: [colors(0.5)],
}
const reading = {
  colors: colors(0.2),
  calibrated: colors(0.3),
  used: colors(0).map(() => true),
  differences: colors(0).map(() => 1),
  average: 1,
  worst: 2,
  before: 3,
  matrix: [0, 0, 0, 0, 0, 0],
  warnings: [],
  shown_wanted: colors(0.5),
  shown_measured: colors(0.5),
  shown_calibrated: colors(0.5),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([CAMERA, FILM])
  vi.mocked(api.changeColorProfile).mockResolvedValue(FILM)
  vi.mocked(api.deleteColorProfile).mockResolvedValue(undefined)
  vi.mocked(api.fitFilm).mockResolvedValue(FIT)
  vi.mocked(api.readColorChart).mockResolvedValue({
    miss: null,
    corners: [
      [0.2, 0.2],
      [0.8, 0.2],
      [0.8, 0.6],
      [0.2, 0.6],
    ],
    reading,
    raw: true,
    camera: 'X-T5',
    kelvin: 5400,
    neutral: [1, 1, 1],
    from_xyz: null,
    to_rec2020: null,
  })
  vi.mocked(tables.fetchLookupTables).mockResolvedValue([])
})

const show = (path = '/color-profiles') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/color-profiles" element={<ColorProfiles />} />
          <Route path="/color-profiles/film/:id" element={<FilmProfile />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )

it('lists calibrations, films and tables with what each one is for', async () => {
  show()
  const cameras = await screen.findByRole('region', { name: 'Cameras' })
  // Each camera has its calibrations below it.
  expect(within(cameras).getByRole('heading', { level: 3, name: 'X-T5' })).toBeInTheDocument()
  const ofCamera = within(cameras).getByRole('list', { name: 'X-T5' })
  expect(within(ofCamera).getByText('My X-T5')).toBeInTheDocument()
  expect(within(ofCamera).getByText('Sun (5400 K)')).toBeInTheDocument()
  const films = screen.getByRole('region', { name: 'Films' })
  expect(within(films).getByRole('link')).toHaveAttribute('href', '/color-profiles/film/f1')
  expect(within(films).getByText('Portra 400 · Daylight · not finished')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Lookup tables' })).toHaveTextContent('Import .cube')
})

it('calibrates a camera with a photo of the library, without a project', async () => {
  vi.mocked(api.changeColorProfile).mockResolvedValue(CAMERA)
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Calibrate a camera…' }))
  fireEvent.click(screen.getByRole('button', { name: 'Photo in the library' }))
  fireEvent.click(screen.getByRole('button', { name: 'Read the chart' }))

  const dialog = await screen.findByRole('dialog', { name: 'Calibrate a camera' })
  // The RAW file of the shot, as only that calibrates a camera.
  await waitFor(() => expect(vi.mocked(api.readColorChart).mock.calls[0][0]).toBe('raw'))
  // The camera has a calibration already, so this adds a light to it.
  expect(await within(dialog).findByRole('combobox', { name: 'Calibration' })).toHaveValue('c1')
  // Nothing is applied here, so there are no photos to choose and no white balance.
  expect(within(dialog).queryByRole('combobox', { name: 'Apply to' })).toBeNull()
  expect(within(dialog).queryByRole('checkbox')).toBeNull()

  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.changeColorProfile).toHaveBeenCalled())
  const [id, change] = vi.mocked(api.changeColorProfile).mock.calls[0]
  expect(id).toBe('c1')
  expect(change.calibration?.lights.map(({ label }) => label)).toEqual(['Sun', 'Daylight'])
  expect(await screen.findByText('Calibration “My X-T5” saved.')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('says how to begin without a calibration', async () => {
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([FILM])
  show()
  const cameras = await screen.findByRole('region', { name: 'Cameras' })
  expect(cameras).toHaveTextContent('choose “Calibrate a camera”')
  expect(within(cameras).getByRole('button', { name: 'Calibrate a camera…' })).toBeEnabled()
})

it('downloads, renames and deletes', async () => {
  show()
  const open = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for My X-T5' }))
  await open()
  fireEvent.click(await screen.findByRole('menuitem', { name: /\.dcp/ }))
  expect(vi.mocked(triggerBrowserDownload).mock.calls[0][0]).toContain('/c1/file?format=dcp')

  await open()
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename…' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: ' Fuji ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
  await waitFor(() => expect(api.changeColorProfile).toHaveBeenCalledWith('c1', { name: 'Fuji' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await open()
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
  expect(screen.getByText(/keep its values|keep its/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(api.deleteColorProfile).toHaveBeenCalledWith('c1'))
})

it('does not report a lost chart photo during a slow or failed read (FB-16)', async () => {
  let fail!: (reason: Error) => void
  vi.mocked(getAsset).mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject
    })
  )
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([
    { ...FILM, film: { ...FILM.film!, charts: [{ camera: colors(0.3), camera_photo: 'raw' }] } },
  ])
  show('/color-profiles/film/f1')
  const slot = await screen.findByRole('button', { name: /Change the photo: RAW photo/ })
  expect(slot).toHaveAccessibleDescription('Reading the filename…')
  fail(new Error('Unavailable'))
  const group = screen.getByRole('group', { name: 'RAW photo, exposure 1' })
  const retry = await within(group).findByRole('button', { name: 'Try again' })
  expect(slot).toHaveAccessibleDescription('Photo unavailable. Its colors are kept.')
  fireEvent.click(retry)
  await waitFor(() => expect(slot).toHaveAccessibleDescription('chart.tif'))
  expect(getAsset).toHaveBeenNthCalledWith(2, 'raw')
  expect(api.changeColorProfile).not.toHaveBeenCalled()
})

it('starts a film profile and opens it', async () => {
  vi.mocked(api.addColorProfile).mockResolvedValue(FILM)
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'New film profile' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Portra' },
  })
  fireEvent.click(within(dialog).getByRole('radio', { name: /Two finished pictures/ }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create profile' }))
  expect(await screen.findByText('1. Photos of the chart')).toBeInTheDocument()
  expect(vi.mocked(api.addColorProfile).mock.calls[0][0]).toMatchObject({
    kind: 'film',
    name: 'Portra',
    film: { source: 'picture', light: 'Daylight', charts: [] },
  })
})

it('calculates and saves the profile as soon as an exposure has both photos', async () => {
  show('/color-profiles/film/f1')
  const take = async (slot: RegExp) => {
    fireEvent.click(await screen.findByRole('button', { name: slot }))
    fireEvent.click(await screen.findByRole('button', { name: 'Photo in the library' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read the chart' }))
    const use = await screen.findByRole('button', { name: 'Use this chart' })
    await waitFor(() => expect(use).toBeEnabled())
    fireEvent.click(use)
  }
  await take(/Choose a photo… RAW photo, exposure 1/)
  expect(api.fitFilm).not.toHaveBeenCalled()
  await take(/Choose a photo… Film, exposure 1/)

  expect(await screen.findByText(/On average 1.1, and 7.5/)).toBeInTheDocument()
  const asked = vi.mocked(api.readColorChart).mock.calls
  expect(asked[0][0]).toBe('raw')
  expect(asked[0][1]).toMatchObject({ role: 'camera' })
  expect(asked[1][0]).toBe('jpeg')
  // A negative is read as it was developed.
  expect(asked[1][1]).toMatchObject({ role: 'picture', film: { base: 1 } })
  const [charts, source] = vi.mocked(api.fitFilm).mock.calls[0]
  expect(source).toBe('raw')
  expect(charts).toEqual([
    expect.objectContaining({ camera: colors(0.3), picture: colors(0.2), camera_photo: 'raw' }),
  ])
  await waitFor(() =>
    expect(vi.mocked(api.changeColorProfile).mock.lastCall?.[1].film).toMatchObject({
      look: LOOK,
      average: 1.1,
    })
  )
  expect(screen.getByRole('button', { name: 'Make a lookup table' })).toBeInTheDocument()
})

it('says when a change was not saved, and tries it again', async () => {
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([
    {
      ...FILM,
      film: { ...FILM.film!, look: LOOK, charts: [{ camera: colors(0.3), picture: colors(0.2) }] },
    },
  ])
  vi.mocked(api.changeColorProfile).mockRejectedValue(new Error('No connection.'))
  show('/color-profiles/film/f1')
  const remove = await screen.findByRole('button', { name: 'Remove exposure 1' })
  remove.focus()
  fireEvent.click(remove)
  const keep = screen.getByRole('button', { name: 'Keep' })
  expect(keep).toHaveFocus()
  expect(screen.getByText(/The photos stay in your library/)).toBeVisible()
  fireEvent.click(keep)
  const restored = screen.getByRole('button', { name: 'Remove exposure 1' })
  expect(restored).toHaveFocus()
  expect(api.changeColorProfile).not.toHaveBeenCalled()
  fireEvent.click(restored)
  fireEvent.click(
    within(screen.getByRole('alert')).getByRole('button', { name: 'Remove exposure 1' })
  )
  expect(await screen.findByText(/No connection/)).toBeInTheDocument()
  vi.mocked(api.changeColorProfile).mockResolvedValue(FILM)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.queryByText(/No connection/)).toBeNull())
  expect(vi.mocked(api.changeColorProfile).mock.lastCall?.[1].film?.charts).toEqual([])
})

it('waits for the displayed film profile to be saved before making a table', async () => {
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([
    { ...FILM, film: { ...FILM.film!, charts: [{ camera: colors(0.3), picture: colors(0.2) }] } },
  ])
  vi.mocked(api.changeColorProfile).mockRejectedValueOnce(new Error('No connection.'))
  show('/color-profiles/film/f1')
  const retry = await screen.findByRole('button', { name: 'Try again' })
  const make = screen.getByRole('button', { name: 'Make a lookup table' })
  expect(make).toBeDisabled()
  fireEvent.click(make)
  expect(api.lookupTableOfFilm).not.toHaveBeenCalled()
  fireEvent.click(retry)
  await waitFor(() => expect(make).toBeEnabled())
  fireEvent.click(make)
  await waitFor(() => expect(api.lookupTableOfFilm).toHaveBeenCalledWith('f1', 'Portra'))
})

it('retries the film calculation with the same pair of photos', async () => {
  const charts = [{ camera: colors(0.3), picture: colors(0.2) }]
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([
    { ...FILM, film: { ...FILM.film!, charts } },
  ])
  vi.mocked(api.fitFilm).mockRejectedValueOnce(new Error('No connection.'))
  show('/color-profiles/film/f1')
  const alert = await screen.findByRole('alert')
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/On average 1.1, and 7.5/)).toBeInTheDocument()
  expect(api.fitFilm).toHaveBeenCalledTimes(2)
  expect(api.fitFilm).toHaveBeenLastCalledWith(charts, 'raw')
})
