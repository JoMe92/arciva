import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import { getAsset, type AssetDetail } from '../../../shared/api/assets'
import FilmDataDialog from '../FilmDataDialog'

vi.mock('../../../shared/api/assets')
vi.mock('../../../shared/api/hub', () => ({ listFilmData: async () => ({ camera: ['Leica M6'] }) }))

const open = (photoIds: string[]) => {
  const onChange = vi.fn(async () => {})
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FilmDataDialog photoIds={photoIds} onChange={onChange} onClose={vi.fn()} />
    </QueryClientProvider>
  )
  return onChange
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

it('sends only what was entered for several photos', async () => {
  const onChange = open(['a', 'b'])
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  type('Film', '  Kodak  Portra 400 ')
  type('Aperture', 'f/5,6')
  type('Number the frames, beginning with', '12')
  save()
  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith({
      film: { stock: 'Kodak Portra 400', aperture: 5.6 },
      first_frame: 12,
    })
  )
})

it('removes what is emptied for one photo', async () => {
  vi.mocked(getAsset).mockResolvedValue({
    film: { stock: 'Tri-X', iso: 400, frame: 3 },
  } as AssetDetail)
  const onChange = open(['a'])
  await screen.findByLabelText('Film', { selector: 'input' })
  type('Film', '')
  type('Exposed at ISO', '')
  save()
  await waitFor(() => expect(onChange).toHaveBeenCalledWith({ film: { stock: '', iso: null } }))
})

it('refuses what is no number', () => {
  const onChange = open(['a', 'b'])
  type('Exposed at ISO', 'fast')
  save()
  expect(screen.getByRole('alert')).toHaveTextContent('enter numbers')
  expect(onChange).not.toHaveBeenCalled()
})
