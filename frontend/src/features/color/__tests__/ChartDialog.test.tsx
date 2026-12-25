import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../../shared/api/colorProfiles'
import { ChartDialog } from '../ChartDialog'

vi.mock('../../../shared/api/colorProfiles', async (original) => ({
  ...(await original<typeof api>()),
  fetchColorProfiles: vi.fn(),
  readColorChart: vi.fn(),
  addColorProfile: vi.fn(),
  changeColorProfile: vi.fn(),
}))

const gray = Array.from({ length: 24 }, (): api.Triple => [0.5, 0.5, 0.5])
const READING: api.ChartReading = {
  colors: gray,
  calibrated: gray,
  used: gray.map(() => true),
  matrix: [0.1, 0, 0, 0, 0, 0],
  differences: gray.map(() => 1),
  average: 1.2,
  worst: 3.4,
  before: 5.6,
  warnings: [],
  shown_wanted: gray,
  shown_measured: gray,
  shown_calibrated: gray,
}
const CHART: api.ColorChart = {
  miss: null,
  corners: [
    [0.2, 0.2],
    [0.8, 0.2],
    [0.8, 0.6],
    [0.2, 0.6],
  ],
  reading: READING,
  raw: true,
  camera: 'X-T5',
  kelvin: 5400,
  neutral: [0.5, 1, 0.7],
  from_xyz: null,
  to_rec2020: null,
}
const LAMP: api.ColorProfile = {
  id: 'c1',
  name: 'My X-T5',
  kind: 'calibration',
  camera: 'X-T5',
  calibration: { lights: [{ kelvin: 2900, matrix: [0, 0, 0, 0, 0, 0], label: 'Lamp light' }] },
  film: null,
  created_at: '2026-12-24T12:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([])
  vi.mocked(api.readColorChart).mockResolvedValue(CHART)
  vi.mocked(api.addColorProfile).mockImplementation(async (draft) => ({
    ...LAMP,
    id: 'new',
    calibration: null,
    ...draft,
  }))
  vi.mocked(api.changeColorProfile).mockImplementation(async (id, change) => ({
    ...LAMP,
    id,
    ...change,
  }))
})

function show(onApply = vi.fn(async () => {}), selectionCount = 1) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChartDialog
        photo={{ id: 'a1', name: 'chart.RAF' }}
        src="/chart.jpg"
        selectionCount={selectionCount}
        onApply={onApply}
        onClose={onClose}
      />
    </QueryClientProvider>
  )
  return { onApply, onClose }
}

it('saves a calibration and applies it with the white balance', async () => {
  const { onApply, onClose } = show()
  expect(await screen.findByText(/On average 1.2, and 5.6/)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('X-T5')
  expect(screen.getByRole('textbox', { name: 'Light' })).toHaveValue('Daylight')
  fireEvent.change(screen.getByRole('combobox', { name: 'Apply to' }), {
    target: { value: 'camera' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save and apply' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onApply).toHaveBeenCalledWith(
    {
      calibration: {
        id: 'new',
        name: 'X-T5',
        lights: [{ kelvin: 5400, matrix: [0.1, 0, 0, 0, 0, 0] }],
      },
      neutral: [0.5, 1, 0.7],
    },
    'camera',
    'X-T5'
  )
})

it('adds another light to the calibration of the same camera', async () => {
  vi.mocked(api.fetchColorProfiles).mockResolvedValue([LAMP])
  const { onClose } = show()
  expect(await screen.findByRole('option', { name: 'Add to My X-T5' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save and apply' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(api.addColorProfile).not.toHaveBeenCalled()
  const [id, change] = vi.mocked(api.changeColorProfile).mock.calls[0]
  expect(id).toBe('c1')
  expect(change.calibration?.lights.map(({ kelvin }) => kelvin)).toEqual([2900, 5400])
})

it('stays open with the reason when applying fails', async () => {
  const { onClose } = show(vi.fn().mockRejectedValue(new Error('No connection.')))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'True colors of the camera' }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  expect(await screen.findByText('No connection.')).toBeInTheDocument()
  expect(api.addColorProfile).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
})

it('lets the user mark a chart that was not found', async () => {
  vi.mocked(api.readColorChart).mockResolvedValueOnce({
    ...CHART,
    miss: 'nothing',
    corners: null,
    reading: null,
  })
  show()
  expect(await screen.findByText(/No ColorChecker Classic was found/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save and apply' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Mark it myself' }))
  await waitFor(() => expect(api.readColorChart).toHaveBeenCalledTimes(2))
  expect(vi.mocked(api.readColorChart).mock.calls[1][1].corners).toHaveLength(4)
  expect(await screen.findByText(/On average/)).toBeInTheDocument()
})

it('does not calibrate with a finished picture', async () => {
  vi.mocked(api.readColorChart).mockResolvedValue({ ...CHART, raw: false })
  show()
  expect(await screen.findByText(/Only RAW photos/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save and apply' })).toBeDisabled()
})
