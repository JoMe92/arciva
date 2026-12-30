import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import People from '../../../pages/People'
import Person from '../../../pages/Person'
import WhereElse from '../../../pages/WhereElse'
import { getAsset, type AssetDetail } from '../../../shared/api/assets'
import * as api from '../../../shared/api/things'
import type { RecognitionState, Subject, Thing } from '../../../shared/api/things'
import { ThemeProvider } from '../../../shared/theme'
import { createDefaultFilters } from '../../hub/utils'
import InThisPhoto from '../InThisPhoto'
import RecognitionSettings from '../RecognitionSettings'
import { SUBJECTS_KEY } from '../keys'
import { shownFilters } from '../shownFilters'

vi.mock('../../../shared/api/things')
vi.mock('../../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  getAsset: vi.fn(),
}))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const STATE: RecognitionState = {
  things: true,
  people: true,
  problem: null,
  new: 0,
  waiting: 0,
  done: 3,
  tell_names: false,
  failed: 0,
}
const BIKE: Thing = {
  id: 'bike',
  kind: 'thing',
  label: 'Bicycle',
  box: [0.1, 0.2, 0.3, 0.4],
  has_face: false,
  marked: false,
  subject: null,
  confirmed: false,
}
const ANNA: Thing = {
  ...BIKE,
  id: 'anna',
  kind: 'person',
  label: 'Person',
  has_face: true,
  subject: { id: 'group', name: 'Anna' },
}
const subject = (id: string, values: Partial<Subject>): Subject => ({
  id,
  name: null,
  kind: 'person',
  hidden: false,
  asset_count: 3,
  cover_thing_id: `${id}-cover`,
  ...values,
})

function Library() {
  const { state } = useLocation()
  return <p>Library {JSON.stringify(state)}</p>
}

function show(element: React.ReactNode, path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={element} />
            <Route path="/people" element={<People />} />
            <Route path="/people/:subjectId" element={<Person />} />
            <Route path="/where-else/:thingId" element={<WhereElse />} />
            <Route path="/library" element={<Library />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
  return client
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.getRecognition).mockResolvedValue(STATE)
  vi.mocked(api.fetchSubjects).mockResolvedValue([])
  vi.mocked(api.fetchQuestions).mockResolvedValue([])
  vi.mocked(api.thingPicture).mockImplementation((id) => `/picture/${id}`)
})

describe('In this photo', () => {
  beforeEach(() =>
    vi.mocked(api.fetchThings).mockResolvedValue({ status: 'done', things: [ANNA, BIKE] })
  )

  it('tells guesses apart, and takes a name', async () => {
    vi.mocked(api.nameThing).mockResolvedValue(BIKE)
    show(<InThisPhoto assetId="photo" />)
    expect(await screen.findByRole('button', { name: 'Anna, a suggestion' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bicycle' }))
    const dialog = screen.getByRole('dialog', { name: 'Bicycle' })
    expect(within(dialog).getByRole('link', { name: 'Where else?' })).toHaveAttribute(
      'href',
      '/where-else/bike'
    )
    fireEvent.change(within(dialog).getByLabelText('Which one is this?'), {
      target: { value: ' My bike ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(api.nameThing).toHaveBeenCalledWith('bike', 'My bike'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('takes back a wrong guess', async () => {
    show(<InThisPhoto assetId="photo" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Anna, a suggestion' }))
    fireEvent.click(screen.getByRole('button', { name: 'This is not Anna' }))
    await waitFor(() => expect(api.refuseName).toHaveBeenCalledWith('anna'))
  })

  it('finds what the user points at', async () => {
    const photo = { id: 'photo', preview_url: '/preview' } as AssetDetail
    vi.mocked(getAsset).mockResolvedValue(photo)
    vi.mocked(api.markThing).mockResolvedValue({ ...BIKE, id: 'new', label: null, marked: true })
    show(<InThisPhoto assetId="photo" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mark something' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Person' }))
    // Pressed with the keyboard, which has no place.
    fireEvent.click(await screen.findByRole('button', { name: /Choose a place/ }))
    await waitFor(() =>
      expect(api.markThing).toHaveBeenCalledWith('photo', { x: 0.5, y: 0.5, kind: 'person' })
    )
    expect(await screen.findByRole('dialog', { name: 'Thing' })).toBeInTheDocument()
  })

  it('leads to the photos that look alike', async () => {
    vi.mocked(api.fetchAlike).mockResolvedValue({ photos: ['photo', 'other'] })
    show(<InThisPhoto assetId="photo" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Photos that look like this' }))
    expect(await screen.findByText('Library {"alike":["photo","other"]}')).toBeInTheDocument()
  })

  it('shows nothing while it is off', async () => {
    vi.mocked(api.getRecognition).mockResolvedValue({ ...STATE, things: false, people: false })
    show(<InThisPhoto assetId="photo" />)
    await waitFor(() => expect(api.getRecognition).toHaveBeenCalled())
    expect(screen.queryByText('In this photo')).toBeNull()
    expect(api.fetchThings).not.toHaveBeenCalled()
  })
})

describe('Where else', () => {
  afterEach(() => {
    vi.useRealTimers()
    act(() => onlineManager.setOnline(true))
  })

  const match = (id: string, values: { confirmed?: boolean; probable?: boolean }) => ({
    thing_id: id,
    asset: { asset_id: `photo-${id}`, original_filename: `${id}.jpg`, type: 'JPEG' as const },
    confirmed: false,
    probable: false,
    ...values,
  })

  it('shows elapsed time without claiming a share or announcing each tick (FB-3)', () => {
    vi.useFakeTimers()
    vi.mocked(api.fetchMatches).mockReturnValue(new Promise(() => {}))
    show(null, '/where-else/bike')
    const bar = screen.getByRole('progressbar', { name: 'Comparing your photos…' })
    expect(bar).toHaveClass('progress-unknown')
    expect(bar).not.toHaveAttribute('aria-valuenow')
    expect(screen.queryByText('Not found anywhere else')).toBeNull()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('1 second elapsed')).toBeVisible()
    act(() => vi.advanceTimersByTime(3000))
    const elapsed = screen.getByText('4 seconds elapsed')
    expect(elapsed.closest('[role="status"], [aria-live]')).toBeNull()
  })

  it('waits for the connection before comparing (FB-18)', async () => {
    onlineManager.setOnline(false)
    vi.mocked(api.fetchMatches).mockResolvedValue({ subject: null, matches: [] })
    show(null, '/where-else/bike')
    expect(screen.getByText('No connection')).toBeVisible()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(api.fetchMatches).not.toHaveBeenCalled()
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByText('Not found anywhere else')).toBeVisible()
  })

  it('replaces progress with a failure and only shows empty results after retry', async () => {
    vi.mocked(api.fetchMatches)
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({ subject: null, matches: [] })
    show(null, '/where-else/bike')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not compare the photos.')
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByText('Not found anywhere else')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Not found anywhere else')).toBeVisible()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('includes the visible date and filename in the open action (KEY-10)', async () => {
    const item = match('one', {})
    vi.mocked(api.fetchMatches).mockResolvedValue({
      subject: null,
      matches: [{ ...item, asset: { ...item.asset, created_at: '2025-07-14T09:00:00Z' } }],
    })
    show(null, '/where-else/bike')
    const open = await screen.findByRole('button', { name: /Show one\.jpg/ })
    expect(open.textContent).toContain('2025')
    expect(open).toHaveAccessibleName(`${open.textContent}, Show one.jpg`)
  })

  it('never applies an answer to a hidden comparison selection (SEL-9)', async () => {
    vi.mocked(api.fetchMatches)
      .mockResolvedValueOnce({ subject: null, matches: [match('one', {})] })
      .mockResolvedValue({ subject: null, matches: [match('other', {})] })
    show(null, '/where-else/bike')
    fireEvent.click(await screen.findByRole('button', { name: 'Select one.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare with everything' }))
    const next = await screen.findByRole('button', { name: 'Select other.jpg' })
    expect(screen.queryByText('1 selected')).toBeNull()
    fireEvent.click(next)
    fireEvent.click(screen.getByRole('button', { name: 'The same' }))
    await waitFor(() => expect(api.answerMatches).toHaveBeenCalledWith('bike', { same: ['other'] }))
    expect(await screen.findByText('1 photo confirmed.')).toBeVisible()
  })

  it('keeps the submitted set intact while learning and keeps it for retry (SEL-9)', async () => {
    vi.mocked(api.fetchMatches).mockResolvedValue({
      subject: null,
      matches: [match('one', {}), match('two', {})],
    })
    let fail!: (reason: Error) => void
    vi.mocked(api.answerMatches).mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject
      })
    )
    show(null, '/where-else/bike')
    const one = await screen.findByRole('button', { name: 'Select one.jpg' })
    const two = screen.getByRole('button', { name: 'Select two.jpg' })
    fireEvent.click(one)
    fireEvent.click(screen.getByRole('button', { name: 'The same' }))
    await waitFor(() => expect(api.answerMatches).toHaveBeenCalledOnce())
    expect(two).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Select all' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Compare with everything' })).toBeDisabled()
    fail(new Error('Unavailable'))
    await waitFor(() => expect(two).toBeEnabled())
    expect(one).toHaveAttribute('aria-pressed', 'true')
    expect(two).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByText('1 selected')).toBeNull()
  })

  it('separates what is certain, and learns from the answers', async () => {
    vi.mocked(api.fetchMatches).mockResolvedValue({
      subject: null,
      matches: [
        match('one', { confirmed: true, probable: true }),
        match('two', { probable: true }),
        match('three', { probable: true }),
        match('four', {}),
      ],
    })
    show(null, '/where-else/bike')
    const probable = await screen.findByRole('region', { name: 'Probably the same' })
    expect(screen.queryByRole('progressbar')).toBeNull()
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent('Where else?')
    expect(screen.getByRole('main')).toContainElement(heading.closest('header'))
    expect(screen.getByRole('region', { name: 'Confirmed' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Similar' })).toBeInTheDocument()
    fireEvent.click(within(probable).getByRole('button', { name: 'Select all' }))
    fireEvent.click(screen.getByRole('button', { name: 'The same' }))
    await waitFor(() =>
      expect(api.answerMatches).toHaveBeenCalledWith('bike', { same: ['two', 'three'] })
    )
    expect(await screen.findByText('2 photos confirmed.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select four.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not the same' }))
    await waitFor(() =>
      expect(api.answerMatches).toHaveBeenCalledWith('bike', { different: ['four'] })
    )
  })

  it('says when nothing is close enough, and compares with everything', async () => {
    vi.mocked(api.fetchMatches)
      .mockResolvedValueOnce({ subject: null, matches: [] })
      .mockReturnValueOnce(new Promise(() => {}))
    show(null, '/where-else/bike')
    expect(await screen.findByText('Not found anywhere else')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Compare with everything' }))
    await waitFor(() => expect(api.fetchMatches).toHaveBeenCalledWith('bike', true))
    expect(screen.getByRole('progressbar', { name: 'Comparing your photos…' })).toBeVisible()
    expect(screen.queryByText('Not found anywhere else')).toBeNull()
  })
})

describe('People and things', () => {
  const photo = (id: string, confirmed = false) => ({
    thing_id: id,
    asset: { asset_id: `photo-${id}`, original_filename: `${id}.jpg`, type: 'JPEG' as const },
    confirmed,
  })
  const page = (values: Partial<api.ThingPhotos>): api.ThingPhotos => ({
    subject: { id: 'group', name: null },
    kind: 'person',
    hidden: false,
    total: 3,
    confirmed: 1,
    photos: [photo('one'), photo('two'), photo('three', true)],
    next_cursor: null,
    ...values,
  })

  it('shows who is known, and leads to all photos of somebody', async () => {
    vi.mocked(api.fetchSubjects).mockResolvedValue([
      subject('anna', { name: 'Anna' }),
      subject('group', {}),
      subject('ben', { name: 'Ben', hidden: true }),
    ])
    vi.mocked(api.fetchSubjectPhotos).mockResolvedValue(page({}))
    show(<People />)
    const people = await screen.findByRole('region', { name: 'People' })
    expect(within(people).getAllByRole('link')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Show hidden' }))
    expect(within(people).getAllByRole('link')).toHaveLength(2)
    expect(within(people).getByRole('link', { name: 'Ben, 3 photos, hidden' })).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: 'Who is this?, 3 photos' }))
    expect(await screen.findByRole('button', { name: 'Select one.jpg' })).toBeInTheDocument()
    expect(api.fetchSubjectPhotos).toHaveBeenCalledWith('group', 0)
  })

  it('keeps the previous entries when refreshing fails, then updates on retry (FB-16)', async () => {
    vi.mocked(api.fetchSubjects)
      .mockResolvedValueOnce([subject('anna', { name: 'Anna' })])
      .mockRejectedValueOnce(new Error('Lost connection'))
      .mockResolvedValueOnce([subject('ben', { name: 'Ben' })])
    const client = show(null, '/people')
    const anna = await screen.findByRole('link', { name: 'Anna, 3 photos' })
    await act(async () => {
      await client.invalidateQueries({ queryKey: SUBJECTS_KEY })
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Lost connection')
    expect(anna).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Ben, 3 photos' })).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('mentions connected helpers before the user turns on recognition', async () => {
    vi.mocked(api.getRecognition).mockResolvedValue({ ...STATE, people: false, things: false })
    show(null, '/people')
    expect(await screen.findByRole('heading', { name: 'Find people and things' })).toBeVisible()
    expect(
      screen.getByText(/on your server or on computers its owner has connected as helpers/)
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Open the settings' })).toBeVisible()
    expect(api.switchRecognition).not.toHaveBeenCalled()
  })

  it('links to the library when there are no entries yet (FB-19)', async () => {
    show(null, '/people')
    const link = await screen.findByRole('link', { name: 'To the library' })
    expect(link).toHaveAttribute('href', '/library')
    expect(screen.queryByRole('button', { name: 'Show hidden' })).toBeNull()
  })

  it.each([true, false])(
    'reveals hidden entries temporarily with recognition enabled = %s (FB-19)',
    async (enabled) => {
      vi.mocked(api.getRecognition).mockResolvedValue({
        ...STATE,
        people: enabled,
        things: enabled,
      })
      vi.mocked(api.fetchSubjects).mockResolvedValue([
        subject('ben', { name: 'Ben', hidden: true }),
      ])
      show(null, '/people')
      const toggle = await screen.findByRole('button', { name: 'Show hidden', pressed: false })
      const title = { name: 'All entries are hidden' }
      expect(screen.getByRole('heading', title)).toBeVisible()
      expect(screen.queryByText('Ben')).toBeNull()
      expect(api.thingPicture).not.toHaveBeenCalled()
      toggle.focus()
      fireEvent.click(toggle)
      expect(toggle).toHaveFocus()
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('heading', title)).toBeNull()
      expect(screen.getByRole('link', { name: 'Ben, 3 photos, hidden' })).toHaveAttribute(
        'href',
        '/people/ben'
      )
      fireEvent.click(toggle)
      expect(toggle).toHaveFocus()
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByText('Ben')).toBeNull()
      expect(screen.getByRole('heading', title)).toBeVisible()
      expect(api.changeSubject).not.toHaveBeenCalled()
    }
  )

  it('takes wrong photos out, and says what else has left', async () => {
    vi.mocked(api.fetchSubjectPhotos).mockResolvedValue(page({}))
    vi.mocked(api.answerPhotos).mockResolvedValue({ others: 2 })
    show(null, '/people/group')
    const guesses = await screen.findByRole('region', { name: 'Please check' })
    expect(within(guesses).getAllByRole('button', { name: /^Select .*jpg/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Select one.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not this person' }))
    await waitFor(() =>
      expect(api.answerPhotos).toHaveBeenCalledWith('group', { different: ['one'] })
    )
    expect(
      await screen.findByText('1 photo taken out, and 2 photos with similar faces.')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select two.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Belongs here' }))
    await waitFor(() =>
      expect(api.answerPhotos).toHaveBeenLastCalledWith('group', { same: ['two'] })
    )
  })

  it('names a group, and warns about a name that is taken', async () => {
    vi.mocked(api.fetchSubjects).mockResolvedValue([
      subject('anna', { name: 'Anna' }),
      subject('bike', { name: 'Rosi', kind: 'thing' }),
    ])
    vi.mocked(api.fetchSubjectPhotos).mockResolvedValue(page({}))
    vi.mocked(api.changeSubject).mockResolvedValue({ id: 'anna', name: 'Anna' })
    show(null, '/people/group')
    fireEvent.click(await screen.findByRole('button', { name: 'Give a name…' }))
    const field = await screen.findByRole('combobox', { name: 'Who is this?' })
    fireEvent.change(field, { target: { value: 'Rosi' } })
    expect(screen.queryByText(/Both become one/)).toBeNull()
    fireEvent.change(field, { target: { value: 'anna' } })
    expect(await screen.findByText(/Both become one/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(api.changeSubject).toHaveBeenCalledWith('group', { name: 'anna' }))
    // The page of the one they both are now.
    await waitFor(() => expect(api.fetchSubjectPhotos).toHaveBeenCalledWith('anna', 0))
  })

  it('retains the first faces when loading more fails and retries the failed page (FB-16)', async () => {
    vi.mocked(api.fetchUnknownFaces)
      .mockResolvedValueOnce(page({ subject: null, next_cursor: 3, total: 4 }))
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce(page({ subject: null, photos: [photo('four')], total: 4 }))
    show(null, '/people/unknown')
    fireEvent.click(await screen.findByRole('button', { name: 'Select one.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.getByRole('button', { name: 'Select one.jpg' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.click(retry)
    expect(await screen.findByRole('button', { name: 'Select four.jpg' })).toBeVisible()
    expect(api.fetchUnknownFaces).toHaveBeenNthCalledWith(3, 3)
    expect(screen.getByRole('button', { name: 'Select one.jpg' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('prevents a second selection from being cleared by a pending correction', async () => {
    vi.mocked(api.fetchSubjectPhotos).mockResolvedValue(page({}))
    let finish!: (result: { others: number }) => void
    vi.mocked(api.answerPhotos).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    show(null, '/people/group')
    fireEvent.click(await screen.findByRole('button', { name: 'Select one.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not this person' }))
    const other = screen.getByRole('button', { name: 'Select two.jpg' })
    await waitFor(() => expect(api.answerPhotos).toHaveBeenCalledOnce())
    expect(other).toBeDisabled()
    expect(screen.getAllByRole('button', { name: 'Select all' })[0]).toBeDisabled()
    finish({ others: 0 })
    await waitFor(() => expect(other).toBeEnabled())
  })

  it('names unknown faces, and loads more of them', async () => {
    vi.mocked(api.fetchUnknownFaces).mockImplementation(async (cursor) =>
      cursor
        ? page({ subject: null, photos: [photo('four')] })
        : page({ subject: null, total: 4, confirmed: 0, next_cursor: 3 })
    )
    vi.mocked(api.nameThings).mockResolvedValue({ id: 'eva', name: 'Eva' })
    show(null, '/people/unknown')
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Select four.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select one.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Say who this is…' }))
    const field = await screen.findByRole('combobox', { name: 'Who is this?' })
    fireEvent.change(field, { target: { value: 'Eva' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(api.nameThings).toHaveBeenCalledWith(['four', 'one'], 'Eva'))
    expect(await screen.findByText('2 photos now belong to Eva.')).toBeInTheDocument()
  })

  it('asks about two groups, one question after the other', async () => {
    const question = (other: string) => ({
      known: { id: 'anna', name: 'Anna' },
      other: { id: other, name: null },
      known_thing_id: 'anna-face',
      other_thing_id: `${other}-face`,
    })
    vi.mocked(api.fetchQuestions).mockResolvedValue([question('a'), question('b')])
    show(<People />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not sure' }))
    expect(api.answerPhotos).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    await waitFor(() =>
      expect(api.mergeSubjects).toHaveBeenCalledWith('anna', 'b', ['anna-face', 'b-face'])
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'No' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    await waitFor(() =>
      expect(api.answerPhotos).toHaveBeenCalledWith('anna', { different: ['b-face'] })
    )
  })

  it('opens the photos in the library, and asks before it forgets', async () => {
    const anna = page({ subject: { id: 'anna', name: 'Anna' } })
    vi.mocked(api.fetchSubjectPhotos).mockResolvedValue(anna)
    show(null, '/people/anna')
    fireEvent.click(await screen.findByRole('button', { name: 'Forget…' }))
    expect(api.forgetSubject).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Forget Anna' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Show in the library' }))
    expect(screen.getByText('Library {"subjects":["anna"]}')).toBeInTheDocument()
  })
})

describe('Settings', () => {
  it('turns on people alone, and asks before it deletes', async () => {
    vi.mocked(api.getRecognition).mockResolvedValue({ ...STATE, people: false, new: 12 })
    vi.mocked(api.switchRecognition).mockResolvedValue(STATE)
    show(<RecognitionSettings />)
    const people = await screen.findByRole('switch', { name: 'Recognise people' })
    await waitFor(() => expect(people).toBeEnabled())
    expect(people).toHaveAccessibleDescription(/biometric data/)
    expect(
      screen.getByRole('button', { name: 'Look at 12 photos from before' })
    ).toBeInTheDocument()
    fireEvent.click(people)
    await waitFor(() =>
      expect(api.switchRecognition).toHaveBeenCalledWith({ things: true, people: true })
    )
    await waitFor(() => expect(people).toBeChecked())
    fireEvent.click(screen.getByRole('switch', { name: 'Tell the assistant the names' }))
    await waitFor(() =>
      expect(api.switchRecognition).toHaveBeenLastCalledWith({
        things: true,
        people: true,
        tell_names: true,
      })
    )

    fireEvent.click(people)
    expect(api.switchRecognition).toHaveBeenCalledTimes(2)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off and delete' }))
    await waitFor(() =>
      expect(api.switchRecognition).toHaveBeenLastCalledWith({ things: true, people: false })
    )
  })
})

it('offers what is left, and names what is chosen', () => {
  const kinds = [
    { key: 'bicycle', name: 'Bicycle', asset_count: 3 },
    { key: 'dog', name: 'Dog', asset_count: 1 },
  ]
  const { selects, chosen } = shownFilters(
    { ...createDefaultFilters(), things: ['dog'], subjects: ['anna', 'group'] },
    kinds,
    [subject('anna', { name: 'Anna' }), subject('group', {})]
  )
  expect(selects.map(({ options }) => options.map(({ value }) => value))).toEqual([['bicycle'], []])
  expect(chosen.map(({ label }) => label)).toEqual(['Dog', 'Anna', 'Somebody or something'])
  expect(chosen[1].without).toEqual({ subjects: ['group'] })
  expect(shownFilters(createDefaultFilters()).selects).toEqual([])
})
