import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { linkAssetsToProject } from '../../../shared/api/assets'
import type { ImageHubAsset } from '../../../shared/api/hub'
import ImportDialog from '../components/ImportDialog'

let selectFromLibrary: (photos: ImageHubAsset[]) => void
vi.mock('../ImageHubImportPane', () => ({
  default: (props: { onSelectionChange: typeof selectFromLibrary }) => {
    selectFromLibrary = props.onSelectionChange
    return null
  },
}))
vi.mock('../../../shared/api/settings', () => ({
  getImageHubSettings: vi.fn(async () => ({ metadata_inheritance: 'ask' })),
}))
vi.mock('../../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  linkAssetsToProject: vi.fn(async () => ({ items: [] })),
}))

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

const file = (name: string, type = 'image/jpeg') => new File([name], name, { type })
const setup = () => {
  const handlers = { onClose: vi.fn(), onFiles: vi.fn(), onAdded: vi.fn() }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ImportDialog projectId="project" {...handlers} />
    </QueryClientProvider>
  )
  const choose = (files: File[], label = 'Photos to import') =>
    fireEvent.change(screen.getByLabelText(label), { target: { files } })
  return { ...handlers, choose }
}
const button = (name: string) => screen.getByRole('button', { name })

it('imports the chosen photos without those that were taken out', () => {
  const { choose, onFiles } = setup()
  const [one, two, three] = [file('1.jpg'), file('2.jpg'), file('3.jpg')]
  choose([one, two])
  // The same photo again is not added twice.
  choose([two, three])
  fireEvent.click(button('2.jpg'))
  fireEvent.click(button('Import 2 photos'))
  expect(onFiles).toHaveBeenCalledExactlyOnceWith([one, three])
})

it('leaves out files of a folder that are no photos', () => {
  const { choose, onFiles } = setup()
  const raw = file('DSC_1.NEF', '')
  choose([raw, file('.DS_Store', ''), file('notes.txt', 'text/plain')], 'Folder to import')
  expect(screen.getByText('2 files are no photos and were left out.')).toBeInTheDocument()
  fireEvent.click(button('Import 1 photo'))
  expect(onFiles).toHaveBeenCalledExactlyOnceWith([raw])
})

it('does not offer folders on phones', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  try {
    setup()
    expect(screen.queryByText('choose a folder')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('adds photos of the library with their edits from other projects', async () => {
  const { onAdded } = setup()
  fireEvent.click(screen.getByText('From the library'))
  const photo = { asset_id: 'a', projects: [{ project_id: 'other' }] } as ImageHubAsset
  selectFromLibrary([photo])
  expect(await screen.findByLabelText(/Keep ratings/)).toBeChecked()
  await vi.waitFor(() => expect(button('Add 1 photo')).toBeEnabled())
  fireEvent.click(button('Add 1 photo'))
  await vi.waitFor(() => expect(onAdded).toHaveBeenCalled())
  expect(linkAssetsToProject).toHaveBeenCalledWith('project', {
    assetIds: ['a'],
    inheritLatest: true,
  })
})
