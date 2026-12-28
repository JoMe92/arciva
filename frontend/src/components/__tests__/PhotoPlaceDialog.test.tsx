import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { usePhotoPlaces } from '../../shared/hooks/usePhotoPlaces'
import PhotoPlaceDialog from '../modals/PhotoPlaceDialog'

vi.mock('../../features/hub/components/PlacePicker', () => ({
  default: ({ onPick }: { onPick: (place: object) => void }) => (
    <button type="button" onClick={() => onPick({ latitude: 1, longitude: 2 })}>
      Tap
    </button>
  ),
}))
vi.mock('../../features/hub/components/useMap', () => ({
  fetchWorldMap: async () => ({
    towns: [
      ['São Paulo', -23.55, -46.63, 3],
      ['Saopa', 1, 1, 9],
      ['Geneva', 46.21, 6.14, 3, 'Genf'],
    ],
  }),
}))

const notify = vi.fn()
const onClose = vi.fn()
const bodies: Record<string, unknown>[] = []
let changed: object[] = []
let detail: object = {}

function Places({ ids, takenAt }: { ids: string[]; takenAt?: string }) {
  const change = usePhotoPlaces({ refresh: () => {}, notify })
  return (
    <PhotoPlaceDialog
      photoIds={ids}
      takenAt={takenAt}
      onChange={(what) => change(ids, what)}
      onClose={onClose}
    />
  )
}
const show = (ids: string[], takenAt?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Places ids={ids} takenAt={takenAt} />
    </QueryClientProvider>
  )
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

beforeEach(() => {
  detail = {}
  changed = [{ asset_id: 'a', place: { latitude: 1, longitude: 2 }, previous: null }]
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).includes('assets:place')) {
      bodies.push(JSON.parse(String(init?.body)))
      return Response.json(changed)
    }
    return Response.json(String(url).includes('places') ? { places: [], tiles: null } : detail)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  bodies.length = 0
})

it('takes a place from the map and can undo it', async () => {
  detail = { latitude: 48.5, longitude: 11 }
  show(['a'])
  expect(await screen.findByLabelText('Town or coordinates')).toHaveValue('48.5, 11')
  fireEvent.click(await screen.findByRole('button', { name: 'Tap' }))
  save()
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(bodies[0]).toEqual({ asset_ids: ['a'], place: { latitude: 1, longitude: 2 } })
  const { message, step } = notify.mock.calls[0][0]
  expect(message).toBe('Place of 1 photo changed.')
  await step.undo()
  expect(bodies[1]).toEqual({ photos: [{ asset_id: 'a', place: null }] })
})

it('finds a town by both of its names', async () => {
  show(['a', 'b'])
  fireEvent.change(await screen.findByLabelText('Town or coordinates'), {
    target: { value: 'genf' },
  })
  expect(await screen.findByRole('button', { name: 'Geneva' })).toBeInTheDocument()
})

it('finds towns without their accents', async () => {
  show(['a', 'b'])
  fireEvent.change(await screen.findByLabelText('Town or coordinates'), {
    target: { value: 'sao p' },
  })
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.click(await screen.findByRole('button', { name: 'São Paulo' }))
  save()
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0].place).toEqual({ latitude: -23.55, longitude: -46.63 })
})

it('sends a track with the time zone, and stays open if nothing fits', async () => {
  changed = []
  show(['a', 'b'], '2026-05-01T12:00:00Z')
  fireEvent.click(await screen.findByLabelText('Track'))
  const point = '<trkpt lat="1" lon="2"><time>1970-01-01T00:01:00Z</time></trkpt>'
  const file = new File([`<gpx>${point}</gpx>`], 'walk.gpx')
  // The DOM of the tests has files without this method.
  file.text = async () => `<gpx>${point}</gpx>`
  fireEvent.change(screen.getByLabelText('GPX files'), { target: { files: [file] } })
  expect(await screen.findByText(/walk.gpx/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Time zone of the camera clock'), {
    target: { value: '330' },
  })
  save()
  expect(await screen.findByRole('alert')).toHaveTextContent('No photo fits')
  expect(bodies[0].track).toEqual({ points: [[60, 1, 2]], utc_offset_minutes: 330, replace: false })
  expect(onClose).not.toHaveBeenCalled()
})

it('removes places, or returns to those in the files', async () => {
  show(['a', 'b'])
  fireEvent.click(await screen.findByLabelText('None'))
  save()
  await waitFor(() => expect(bodies).toHaveLength(1))
  expect(bodies[0].place).toEqual({ latitude: null, longitude: null })
  cleanup()
  show(['a', 'b'])
  fireEvent.click(await screen.findByLabelText('From file'))
  save()
  await waitFor(() => expect(bodies[1]).toEqual({ asset_ids: ['a', 'b'], from_file: true }))
})
