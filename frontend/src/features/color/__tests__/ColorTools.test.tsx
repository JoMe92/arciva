import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import * as profiles from '../../../shared/api/colorProfiles'
import * as api from '../../../shared/api/lookupTables'
import { createDefaultQuickFixState, type QuickFixState } from '../../workspace/quickFixState'
import { CalibrationTool, OwnFilms } from '../CalibrationTool'
import { TableTool } from '../TableTool'

vi.mock('../../../shared/api/colorProfiles', async (original) => ({
  ...(await original<typeof profiles>()),
  fetchColorProfiles: vi.fn(),
}))
vi.mock('../../../shared/api/lookupTables', async (original) => ({
  ...(await original<typeof api>()),
  fetchLookupTables: vi.fn(),
  importLookupTable: vi.fn(),
  lookupTableOfEdits: vi.fn(),
}))
vi.mock('../../workspace/components/LookPreview', () => ({ LookPreview: () => null }))

const table = (name: string): api.LookupTable => ({
  id: name,
  name,
  content: `content of ${name}`,
  source: 'file',
  created_at: '2026-12-24T12:00:00Z',
})
const LOOK = { matrix: [0, 0, 0, 0, 0, 0] } as unknown as profiles.FilmFit['look']
const entry = (id: string, more: Partial<profiles.ColorProfile>): profiles.ColorProfile => ({
  id,
  name: `Name of ${id}`,
  kind: 'calibration',
  camera: null,
  calibration: null,
  film: null,
  created_at: '2026-12-24T12:00:00Z',
  ...more,
})
const LIGHTS = [{ kelvin: 5400, matrix: [0.1, 0, 0, 0, 0, 0], label: 'Sun' }]

const show = (element: React.ReactNode, client = new QueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>
  )

function showTables(state: QuickFixState) {
  const onChange = vi.fn()
  show(
    <TableTool
      state={state}
      disabled={false}
      onChange={onChange}
      onSlide={vi.fn()}
      sliderEvents={{ onStart: vi.fn(), onEnd: vi.fn() } as never}
    />
  )
  return onChange
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchLookupTables).mockResolvedValue([table('Warm'), table('Cold')])
})

it('chooses a lookup table, and none', async () => {
  const state = createDefaultQuickFixState()
  state.lut = { name: 'Warm', content: 'content of Warm', intensity: 0.4 }
  const onChange = showTables(state)
  expect(await screen.findByRole('radio', { name: 'Warm' })).toBeChecked()
  // The strength belongs to the photo and not to the table.
  fireEvent.click(screen.getByRole('radio', { name: 'Cold' }))
  expect(onChange).toHaveBeenLastCalledWith({
    name: 'Cold',
    content: 'content of Cold',
    intensity: 0.4,
  })
  fireEvent.click(screen.getByRole('radio', { name: 'None' }))
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it('still shows a table of the photo that was deleted', async () => {
  const state = createDefaultQuickFixState()
  state.lut = { name: 'Gone', content: 'x', intensity: 1 }
  showTables(state)
  expect(await screen.findByRole('radio', { name: 'Cold' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Gone' })).toBeChecked()
})

it('imports files, uses the first one and names those that failed', async () => {
  vi.mocked(api.importLookupTable)
    .mockResolvedValueOnce(table('Film'))
    .mockRejectedValueOnce(new Error('This is no lookup table.'))
  const onChange = showTables(createDefaultQuickFixState())
  fireEvent.change(screen.getByLabelText('File of a lookup table'), {
    target: { files: [new File(['a'], 'Film.cube'), new File(['b'], 'Bad.cube')] },
  })
  expect(await screen.findByText('Bad.cube: This is no lookup table.')).toBeInTheDocument()
  expect(vi.mocked(api.importLookupTable).mock.calls[0][1]).toBe('Film')
  expect(onChange).toHaveBeenCalledWith({ name: 'Film', content: 'content of Film', intensity: 1 })
})

it('saves the colors of a photo as a table', async () => {
  vi.mocked(api.lookupTableOfEdits).mockResolvedValue(table('Mine'))
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 1
  state.grain.amount = 0.5
  showTables(state)
  fireEvent.click(screen.getByRole('button', { name: /^Make one of the colors/ }))
  fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: ' Mine ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.lookupTableOfEdits).toHaveBeenCalled())
  const [name, edits] = vi.mocked(api.lookupTableOfEdits).mock.calls[0]
  expect(name).toBe('Mine')
  expect(Object.keys(edits)).toEqual(['exposure'])
})

it('offers the calibrations of this camera only', async () => {
  vi.mocked(profiles.fetchColorProfiles).mockResolvedValue([
    entry('mine', { camera: 'X-T5', calibration: { lights: LIGHTS } }),
    entry('other', { camera: 'Z 6', calibration: { lights: LIGHTS } }),
  ])
  const client = new QueryClient()
  client.setQueryData(['photo-profiles', 'a1'], { camera: 'X-T5', profiles: [] })
  const onChange = vi.fn()
  show(
    <CalibrationTool
      photoId="a1"
      calibration={null}
      neutral={[0.5, 1, 0.6]}
      disabled={false}
      onChange={onChange}
    />,
    client
  )
  fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'mine' } })
  expect(onChange).toHaveBeenCalledWith({
    camera: {
      id: 'mine',
      name: 'Name of mine',
      lights: [{ kelvin: 5400, matrix: LIGHTS[0].matrix }],
    },
  })
  expect(screen.queryByRole('option', { name: /other/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(onChange).toHaveBeenLastCalledWith({ neutral: null })
})

it('offers finished film profiles for RAW photos', async () => {
  const film = { film: '', light: '', charts: [], exposure: 0, color: true }
  vi.mocked(profiles.fetchColorProfiles).mockResolvedValue([
    entry('ready', { kind: 'film', film: { ...film, source: 'raw', look: LOOK } }),
    entry('started', { kind: 'film', film: { ...film, source: 'raw' } }),
    entry('pictures', { kind: 'film', film: { ...film, source: 'picture', look: LOOK } }),
  ])
  const onChange = vi.fn()
  show(<OwnFilms value={undefined} disabled={false} onChange={onChange} />)
  fireEvent.click(await screen.findByRole('radio', { name: 'Name of ready' }))
  expect(onChange).toHaveBeenCalledWith({ id: 'ready', name: 'Name of ready', look: LOOK })
  expect(screen.getAllByRole('radio')).toHaveLength(1)
})
