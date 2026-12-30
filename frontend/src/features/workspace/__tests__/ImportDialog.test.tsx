import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linkAssetsToProject } from '../../../shared/api/assets'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { pathOf, takeDropped } from '../../../shared/droppedFiles'
import { placeOf } from '../../../shared/windowFolder'
import ImportDialog from '../components/ImportDialog'

let selectFromLibrary: (photos: ImageHubAsset[]) => void
vi.mock('../ImageHubImportPane', () => ({
  default: (props: { onSelectionChange: typeof selectFromLibrary }) => {
    selectFromLibrary = props.onSelectionChange
    return null
  },
}))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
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
  expect(screen.getByText('2 files are no photos or videos and were left out.')).toBeInTheDocument()
  fireEvent.click(button('Import 1 photo'))
  expect(onFiles).toHaveBeenCalledExactlyOnceWith([raw])
})

it('shows a year by its folders, and imports photos, RAW files and videos', () => {
  const { choose, onFiles } = setup()
  const inside = (path: string, type = '') => {
    const chosen = file(path.split('/').pop()!, type)
    Object.defineProperty(chosen, 'webkitRelativePath', { value: path })
    return chosen
  }
  const raw = inside('2026/05/Original/1.CR3')
  const video = inside('2026/05/Videos/1.MP4', 'video/mp4')
  const jpeg = inside('2026/05/Export/1.jpg', 'image/jpeg')
  const other = inside('2026/06/1.jpg', 'image/jpeg')
  choose([raw, video, jpeg, other, inside('2026/06/._1.jpg', 'image/jpeg')], 'Folder to import')
  expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
    '2026/05/Export',
    '2026/05/Original',
    '2026/05/Videos',
    '2026/06',
  ])
  expect(button('Import 3 photos and 1 video')).toBeEnabled()
  fireEvent.click(screen.getByLabelText('2026/05/Export'))
  fireEvent.click(button('Photos in 2026/06'))
  fireEvent.click(button('1.jpg'))
  fireEvent.click(button('Import 1 photo and 1 video'))
  expect(onFiles).toHaveBeenCalledExactlyOnceWith([raw, video])
})

it('does not offer folders on phones', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  try {
    setup()
    expect(screen.queryByText('A whole folder')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('offers its sources as equal rows that open something, and reacts to files above it', () => {
  const { onFiles } = setup()
  const list = screen.getByRole('list', { name: 'Where the photos come from' })
  const rows = within(list).getAllByRole('button')
  expect(rows.map((row) => row.querySelector('.text-body')?.textContent)).toEqual([
    'From this device',
    'A whole folder',
    'From the library',
  ])
  // One look for all of them, with an icon and a sign that it goes on, and none is chosen.
  for (const row of rows) {
    expect(row.className).toBe('action-row')
    expect(row.querySelectorAll('svg')).toHaveLength(2)
    expect(row).not.toHaveAttribute('aria-pressed')
  }
  const area = screen.getByText('Drop photos, videos or folders here')
  expect(area).toHaveClass('drop-area')
  expect(area).not.toHaveAttribute('data-over')
  fireEvent.dragOver(area, { dataTransfer: { types: ['Files'] } })
  expect(screen.getByText('Drop to add the photos')).toHaveAttribute('data-over', 'true')
  expect(onFiles).not.toHaveBeenCalled()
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

const folder = (name: string, children: object[]) => ({
  kind: 'directory',
  name,
  values: async function* () {
    yield* children
  },
})
const inFolder = (name: string, ready: Promise<unknown> = Promise.resolve()) => ({
  kind: 'file',
  name,
  getFile: () => ready.then(() => file(name)),
})
const withPicker = async (picker: () => Promise<unknown>, test: () => Promise<void>) => {
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('showDirectoryPicker', picker)
  try {
    await test()
  } finally {
    vi.unstubAllGlobals()
  }
}

it('shows how far it is while it reads a folder, and then the folders', async () => {
  let goOn = () => {}
  const slow = new Promise<void>((resolve) => (goOn = resolve))
  const year = folder('2026', [
    folder('06', [inFolder('3.jpg', slow)]),
    folder('05', [inFolder('2.jpg'), inFolder('1.jpg')]),
  ])
  await withPicker(
    async () => year,
    async () => {
      const { onFiles } = setup()
      fireEvent.click(screen.getByText('A whole folder'))
      expect(await screen.findByText('Reading the folder…')).toBeInTheDocument()
      expect(screen.getByText(/files found/)).toBeInTheDocument()
      goOn()
      expect(await screen.findByRole('button', { name: 'Import 3 photos' })).toBeEnabled()
      expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
        '2026/05',
        '2026/06',
      ])
      fireEvent.click(button('Import 3 photos'))
      expect(onFiles.mock.lastCall?.[0].map(({ name }: File) => name)).toEqual([
        '1.jpg',
        '2.jpg',
        '3.jpg',
      ])
    }
  )
})

it('keeps every unreadable path available before importing the readable files', async () => {
  const locked = Array.from({ length: 5 }, (_, i) => ({
    kind: 'file',
    name: `locked-${i}.jpg`,
    getFile: async () => {
      throw new Error('Access denied')
    },
  }))
  const picker = vi
    .fn()
    .mockResolvedValueOnce(folder('May', [inFolder('1.jpg'), ...locked]))
    .mockResolvedValueOnce(folder('June', [inFolder('2.jpg')]))
  await withPicker(picker, async () => {
    const { onFiles } = setup()
    fireEvent.click(screen.getByText('A whole folder'))
    expect(await screen.findByRole('alert')).toHaveTextContent('May/locked-0.jpg')
    fireEvent.click(button('Add more'))
    await screen.findByRole('button', { name: 'Import 2 photos' })
    fireEvent.click(button('Show more names (2 left)'))
    const warning = screen.getByRole('alert')
    for (const { name } of locked) expect(warning).toHaveTextContent(`May/${name}`)
    fireEvent.click(button('Import 2 photos'))
    expect(onFiles.mock.lastCall?.[0].map(pathOf)).toEqual(['May/1.jpg', 'June/2.jpg'])
  })
})

it('clears the warning when a previously unreadable folder can be opened', async () => {
  const locked = {
    kind: 'directory',
    name: 'May',
    values: () => {
      throw new Error('Access denied')
    },
  }
  const picker = vi
    .fn()
    .mockResolvedValueOnce(folder('Year', [locked]))
    .mockResolvedValueOnce(folder('Year', [folder('May', [inFolder('1.jpg')])]))
  await withPicker(picker, async () => {
    setup()
    fireEvent.click(screen.getByText('A whole folder'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Year/May')
    expect(screen.queryByText(/There are no photos or videos/)).toBeNull()
    fireEvent.click(screen.getByText('A whole folder'))
    expect(await screen.findByRole('button', { name: 'Import 1 photo' })).toBeEnabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

it('begins with a folder that was dropped on the page', async () => {
  const photo = {
    isFile: true,
    fullPath: '/2026/1.jpg',
    file: (resolve: (file: File) => void) => resolve(file('1.jpg')),
  }
  const portions = [[photo], []]
  const entry = {
    isDirectory: true,
    fullPath: '/2026',
    createReader: () => ({
      readEntries: (resolve: (entries: object[]) => void) => resolve(portions.shift()!),
    }),
  }
  const data = { files: [], items: [{ webkitGetAsEntry: () => entry }] }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ImportDialog
        dropped={takeDropped(data as unknown as DataTransfer)}
        onClose={vi.fn()}
        onFiles={vi.fn()}
      />
    </QueryClientProvider>
  )
  expect(screen.getByText('Reading the folder…')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Import 1 photo' })).toBeEnabled()
})

it('says before and while the browser asks that it will ask, and why', async () => {
  let answer = (_: unknown) => {}
  await withPicker(
    () => new Promise((resolve) => (answer = resolve)),
    async () => {
      setup()
      expect(screen.getByText(/The browser then asks .* as Arciva looks for/)).toBeInTheDocument()
      fireEvent.click(screen.getByText('A whole folder'))
      expect(screen.getByRole('heading', { name: 'Waiting for the browser…' })).toBeInTheDocument()
      expect(screen.getByText(/Agree to it: Arciva only looks for photos/)).toBeInTheDocument()
      // Whoever cancels gets nothing, even if they agree afterwards.
      fireEvent.click(button('Cancel'))
      expect(screen.getByText('A whole folder')).toBeInTheDocument()
      answer(folder('2026', [inFolder('1.jpg')]))
      await new Promise((done) => setTimeout(done, 20))
      expect(screen.queryByRole('button', { name: /^Import 1/ })).toBeNull()
    }
  )
})

describe('in the window of the desktop application', () => {
  const answers: Record<string, object> = {}
  const asked: { path: string; init: RequestInit }[] = []
  const picker = vi.fn()

  beforeEach(() => {
    asked.length = 0
    picker.mockClear()
    sessionStorage.setItem('arciva:window', 'key of the window')
    vi.stubGlobal('isSecureContext', true)
    // WebView2 has it, and asks its question with the address of the server.
    vi.stubGlobal('showDirectoryPicker', picker)
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url)
      const path = pathname.replace('/v1/window-folders', '')
      asked.push({ path, init })
      const inside = path === '/content' ? JSON.parse(init.body as string).path : ''
      return new Response(JSON.stringify(answers[`${path}:${inside}`]))
    })
    answers[':'] = { id: 'number', name: '2026' }
    answers['/content:'] = {
      files: [{ name: 'notes.txt', size: 3, modified: 1 }],
      folders: ['06', '05'],
    }
    answers['/content:05'] = {
      files: [
        { name: '1.jpg', size: 10, modified: 1 },
        { name: 'locked.jpg', size: null, modified: 0 },
      ],
      folders: [],
    }
    answers['/content:06'] = { files: [{ name: '2.CR3', size: 20, modified: 2 }], folders: [] }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage.clear()
  })

  it('opens the dialog of the system, and the browser asks nothing', async () => {
    const { onFiles } = setup()
    expect(screen.queryByText(/The browser then asks/)).toBeNull()
    fireEvent.click(screen.getByText('A whole folder'))
    expect(screen.getByText('Waiting for the folder…')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Import 2 photos' })).toBeEnabled()
    expect(picker).not.toHaveBeenCalled()
    expect(new Headers(asked[0].init.headers).get('X-Arciva-Window')).toBe('key of the window')
    expect(screen.getByText('Could not be read: 2026/05/locked.jpg')).toBeInTheDocument()

    // The photos come from the server, as the page has no files.
    fireEvent.click(screen.getByRole('button', { name: 'Photos in 2026/05' }))
    const shown = button('1.jpg').querySelector('img')
    expect(shown?.src).toContain('/v1/window-folders/download?folder=number&path=05%2F1.jpg')

    fireEvent.click(button('Import 2 photos'))
    const files: File[] = onFiles.mock.lastCall?.[0]
    expect(files.map(pathOf)).toEqual(['2026/05/1.jpg', '2026/06/2.CR3'])
    expect(files.map(placeOf)).toEqual([
      { folder: 'number', path: '05/1.jpg' },
      { folder: 'number', path: '06/2.CR3' },
    ])
  })

  it('goes back without a word if the dialog is closed', async () => {
    answers[':'] = { id: null, name: null }
    setup()
    fireEvent.click(screen.getByText('A whole folder'))
    expect(await screen.findByText('A whole folder')).toBeInTheDocument()
    expect(screen.queryByText(/No folder was opened/)).toBeNull()
  })
})

it('stops reading a folder on request', async () => {
  let goOn = () => {}
  const slow = new Promise<void>((resolve) => (goOn = resolve))
  await withPicker(
    async () => folder('2026', [inFolder('1.jpg', slow)]),
    async () => {
      setup()
      fireEvent.click(screen.getByText('A whole folder'))
      await screen.findByText('Reading the folder…')
      fireEvent.click(button('Cancel'))
      goOn()
      await new Promise((done) => setTimeout(done, 20))
      expect(screen.getByText('A whole folder')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Import 1/ })).toBeNull()
    }
  )
})

it('says so when the browser opens no folder', async () => {
  await withPicker(
    async () => {
      throw new DOMException('', 'AbortError')
    },
    async () => {
      setup()
      fireEvent.click(screen.getByText('A whole folder'))
      expect(await screen.findByText(/No folder was opened/)).toBeInTheDocument()
    }
  )
})

it('explains what the browser does if it reads the folder itself', () => {
  setup()
  fireEvent.click(screen.getByText('A whole folder'))
  expect(screen.getByText('Waiting for the browser…')).toBeInTheDocument()
  fireEvent(screen.getByLabelText('Folder to import'), new Event('cancel'))
  expect(screen.getByText('A whole folder')).toBeInTheDocument()
})

it('shows only some of thousands of photos at once', () => {
  const { choose } = setup()
  choose(Array.from({ length: 1300 }, (_, index) => file(`${index}.jpg`)))
  expect(button('Import 1,300 photos')).toBeEnabled()
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(120)
  fireEvent.click(button('Show more (1,180 left)'))
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(360)
})

it.each([
  ['its rule needs Wi-Fi', 'me', 'project', false, false],
  ['its rule allows mobile data', 'me', 'project', true, true],
  ['only another project may use mobile data', 'me', 'other', true, false],
  ['only the library may use mobile data', 'me', null, true, false],
  ['the rule is of another account', 'other', 'project', true, false],
])('leaves picked files to the backup of the app: %s', async (...row) => {
  const [, account, project, allowed, mobileData] = row
  const calls: [string, object][] = []
  const app = window as Window & { Capacitor?: unknown }
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_plugin: string, method: string, options: object) => {
      calls.push([method, options])
      return method === 'pick'
        ? { files: 2 }
        : { enabled: true, account, mobileData: allowed, rules: [{ project, mobileData: allowed }] }
    },
  }
  try {
    setup()
    await screen.findByText(/sent also while the app is closed/)
    fireEvent.click(screen.getByRole('button', { name: /^From this device/ }))
    expect(
      await screen.findByText(
        mobileData ? /^2 photos on the way to this project/ : /^2 photos go to this project as soon as/
      )
    ).toBeInTheDocument()
    expect(calls).toContainEqual(['pick', { project: 'project', title: null, mobileData }])
  } finally {
    delete app.Capacitor
  }
})
