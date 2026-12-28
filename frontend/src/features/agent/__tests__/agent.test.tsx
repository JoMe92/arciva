import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import de from '../../../locales/de'
import type { AgentAnswer, AgentPlace, AgentTurn } from '../../../shared/api/agent'
import { setTexts } from '../../../shared/i18n'
import { ThemeProvider } from '../../../shared/theme'
import { AI_KEY } from '../../ai/useAi'
import Agent, { AgentButton } from '../Agent'
// Loaded before the first test, which would else wait for it longer than it may.
import '../AgentPanel'
import { DEFAULT_WIDTH, setAgentWidth } from '../agentSize'
import {
  askInAgent,
  forgetRequests,
  setAgentOpen,
  setAgentSettings,
  setDraft,
  setPointAt,
  useAgentChanges,
  useTellAgent,
} from '../agentStore'

vi.mock('../../../components/modals/GeneralSettingsDialog', () => ({
  default: ({ section }: { section?: string }) => <p>Settings from {section ?? 'the top'}</p>,
}))

const ANSWER: AgentAnswer = {
  state: 'working',
  text: '',
  problem: null,
  steps: [],
  photos: [],
  photo_count: 0,
  question: null,
  open: null,
  files: [],
  sources: [],
  pictures: [],
  changed: 0,
  left: 0,
  outcome: [],
  changes: 0,
  undo: 'none',
  new_projects: [],
  kept: 0,
}
const PLACE: AgentPlace = {
  page: null,
  section: null,
  project_id: null,
  photo_id: null,
  point_at: [],
  theme: null,
}
const turn = (changes: Partial<AgentTurn> = {}): AgentTurn => ({
  ...ANSWER,
  id: 't1',
  request: 'Brighter, please',
  created_at: '2026-12-23T10:00:00Z',
  ...changes,
})

const AI = { company: 'Anthropic', enabled: true }

class Events {
  static last: Events
  static CLOSED = 2
  readyState = 1
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    Events.last = this
  }
  close() {
    this.readyState = 2
  }
  say(changes: Partial<AgentAnswer>) {
    return act(async () => {
      this.onmessage?.({ data: JSON.stringify({ ...ANSWER, ...changes }) })
      await new Promise((done) => setTimeout(done))
    })
  }
}

const changed = vi.fn()
function Page() {
  useTellAgent({ project_id: 'p1', photo_id: 'a1', label: 'forest.jpg' })
  useAgentChanges(changed)
  return <p data-testid="path">{useLocation().pathname}</p>
}

function Over() {
  useTellAgent({ photo_id: 'b2', label: 'slide.jpg' }, 'over')
  return null
}

function show(turns: AgentTurn[] = [], answers: Record<string, unknown> = {}, over = false) {
  const calls: [string, unknown][] = []
  vi.stubGlobal('EventSource', Events)
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '')
    // Asked for again after a few seconds. Without the AI, the assistant would disappear.
    if (path === '/v1/ai') return Response.json(AI)
    if (!init?.method) return Response.json({ turns })
    calls.push([
      `${init.method} ${path}`,
      typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    ])
    if (init.method === 'DELETE' || /:(stop|decide)$/.test(path))
      return new Response(null, { status: 204 })
    return Response.json(answers[path] ?? turn())
  })
  setAgentOpen(true)
  const client = new QueryClient()
  client.setQueryData(AI_KEY, AI)
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MemoryRouter>
          <Page />
          {over ? <Over /> : null}
          <AgentButton />
          <Agent />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
  return calls
}

describe('Assistant', () => {
  afterEach(() => {
    cleanup()
    setTexts({})
    act(() => setPointAt(null))
    act(() => forgetRequests())
    act(() => setAgentSettings(false))
    act(() => setAgentWidth(DEFAULT_WIDTH))
    vi.unstubAllGlobals()
    changed.mockClear()
  })

  it('continues after a limit only when asked to, and keeps the draft', async () => {
    const problem = 'The weekly limit is reached.'
    const outcome = ['2,400 photos were changed.', '3,600 photos are left.']
    const limit = { problem, resets_at: '2099-01-02T12:00:00Z' }
    const failed = { ...limit, state: 'failed', left: 3600, outcome } as const
    const calls = show([turn({ ...failed, id: 't0' }), turn(failed)])
    act(() => setDraft('Something else'))
    expect(await screen.findAllByText(/^The weekly limit is reached\. It ends on /)).toHaveLength(2)
    expect(calls).toEqual([])
    expect(screen.getAllByText(outcome.join(' '))).toHaveLength(2)
    // Only the last request can go on, and it does so in the same answer.
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(calls).toEqual([['POST /v1/agent/turns/t1:continue', {}]])
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
    expect(screen.getByRole('textbox')).toHaveProperty('value', 'Something else')
  })

  it.each([
    ['stopped', 0],
    // The question was not answered in time.
    ['done', 6000],
  ] as const)('offers to go on after it was %s with %i photos left', async (state, left) => {
    const outcome = ['No photos were changed.']
    const calls = show([turn({ state, left, outcome })], {
      '/v1/agent/turns/t1:continue': turn({ state, left }),
    })
    expect(await screen.findByText(outcome[0])).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(calls).toHaveLength(1))
  })

  it('does not offer to go on once everything is done or taken back', async () => {
    show([turn({ state: 'done', text: 'Done.' })])
    expect(await screen.findByText('Done.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
    cleanup()
    show([turn({ state: 'stopped', undo: 'done' })])
    expect(await screen.findByText('Stopped.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  })

  it('lets the user choose which stars count', async () => {
    const calls = show([turn()])
    await screen.findByText('Thinking…')
    const sentences = ['Adjust 6,000 photos?', 'You gave 4 stars or more to 300 of them yourself.']
    const text = sentences.join(' ')
    const button = 'All 6,000'
    const choices = [{ id: 'own', label: 'Only my 300' }]
    await Events.last.say({
      question: { id: 'q1', sentences, button, choices, photos: [], photo_count: 6000 },
    })
    const names = within(screen.getByRole('group', { name: text })).getAllByRole('button')
    expect(names.map(({ textContent }) => textContent)).toEqual(['All 6,000', 'Only my 300', 'No'])
    fireEvent.click(screen.getByRole('button', { name: 'Only my 300' }))
    expect(calls).toEqual([
      ['POST /v1/agent/turns/t1:decide', { question_id: 'q1', agreed: true, choice: 'own' }],
    ])
  })

  it('says who receives the photos and sends what the user sees', async () => {
    const calls = show()
    expect(await screen.findByText(/go to Anthropic/)).toBeTruthy()
    expect(screen.getByText('About: forest.jpg')).toBeTruthy()
    const field = screen.getByLabelText('Your request')
    fireEvent.change(field, { target: { value: 'Brighter, please' } })
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })
    expect(calls).toHaveLength(0)
    fireEvent.keyDown(field, { key: 'Enter' })
    await screen.findByRole('button', { name: 'Stop' })
    expect(calls).toEqual([
      [
        'POST /v1/agent/turns',
        {
          id: expect.any(String),
          text: 'Brighter, please',
          context: { project_id: 'p1', photo_id: 'a1' },
          pictures: [],
        },
      ],
    ])
  })

  it('shows a request at once, and keeps it if it does not arrive', async () => {
    show()
    const field = await screen.findByLabelText('Your request')
    const online = fetch
    let fail: (reason: Error) => void = () => undefined
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Promise((_, reject) => (fail = reject)) : online(url, init)
    )
    fireEvent.change(field, { target: { value: 'Darker, please' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(await screen.findByText('Darker, please')).toBeInTheDocument()
    expect(screen.getByText('Sending…')).toBeInTheDocument()
    expect(field).toHaveProperty('value', '')

    act(() => fail(new TypeError('Failed to fetch')))
    expect(await screen.findByText(/^Not sent\. No connection/)).toBeInTheDocument()
    // Closing the chat does not lose it.
    act(() => setAgentOpen(false))
    act(() => setAgentOpen(true))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(screen.queryByText(/^Not sent/)).toBeNull()
    expect(screen.getByLabelText('Your request')).toHaveProperty('value', 'Darker, please')

    fireEvent.keyDown(screen.getByLabelText('Your request'), { key: 'Enter' })
    await screen.findByText('Sending…')
    act(() => fail(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', online)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await screen.findByRole('button', { name: 'Stop' })
    expect(screen.queryByText(/^Not sent/)).toBeNull()
  })

  it('sends a request again with the same id, so that it is not done twice', async () => {
    const calls = show()
    const field = await screen.findByLabelText('Your request')
    const online = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const response = await online(url, init)
      if (init?.method !== 'POST') return response
      throw new TypeError('Failed to fetch')
    })
    fireEvent.change(field, { target: { value: 'Create a project' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    const again = await screen.findByRole('button', { name: 'Try again' })
    vi.stubGlobal('fetch', online)
    fireEvent.click(again)
    await screen.findByRole('button', { name: 'Stop' })
    const [first, second] = calls.map(([, body]) => body as { id: string })
    expect(first.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(second).toEqual(first)
  })

  it('finds a request that had arrived although its answer got lost', async () => {
    const turns: AgentTurn[] = []
    show(turns)
    const field = await screen.findByLabelText('Your request')
    const online = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return online(url, init)
      const { id, text } = JSON.parse(init.body as string) as { id: string; text: string }
      turns.push(turn({ id, request: text }))
      throw new TypeError('Failed to fetch')
    })
    fireEvent.change(field, { target: { value: 'Create a project' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(screen.getAllByText('Create a project')).toHaveLength(1)
    expect(screen.queryByText(/^Not sent/)).toBeNull()
  })

  it('opens the settings at the part that the answer is about', async () => {
    show([turn({ state: 'done', open: { ...PLACE, page: 'settings', section: 'photos' } })])
    fireEvent.click(await screen.findByRole('button', { name: 'Open settings' }))
    expect(await screen.findByText('Settings from photos')).toBeInTheDocument()
    act(() => setAgentSettings(false))
    act(() => setAgentSettings(true))
    expect(await screen.findByText('Settings from the top')).toBeInTheDocument()
  })

  it('sends example pictures, also without any words', async () => {
    URL.createObjectURL = () => 'blob:preview'
    URL.revokeObjectURL = () => undefined
    const calls = show([], { '/v1/agent/pictures': { id: 'e1' } })
    await screen.findByText(/go to Anthropic/)
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    const files = [1, 2, 3, 4, 5].map((n) => new File(['x'], `${n}.jpg`, { type: 'image/jpeg' }))
    fireEvent.change(screen.getByTestId('agent-files'), { target: { files } })
    expect(await screen.findByText('Up to 4 pictures fit into a request.')).toBeTruthy()
    for (const n of [4, 3, 2])
      fireEvent.click(screen.getByRole('button', { name: `Remove example ${n}` }))
    await waitFor(() => expect(send.disabled).toBe(false))
    fireEvent.click(send)
    await waitFor(() => expect(screen.queryByLabelText('Attached pictures')).toBeNull())
    expect(calls.at(-1)).toEqual([
      'POST /v1/agent/turns',
      {
        id: expect.any(String),
        text: 'Give my photo the look of this picture',
        context: { project_id: 'p1', photo_id: 'a1' },
        pictures: ['e1'],
      },
    ])
  })

  it('keeps an unfinished request and names checked sources', async () => {
    const url = 'https://en.wikipedia.org/wiki/F-number'
    const sources = [{ title: 'Exposure', urls: [url] }]
    show([turn({ state: 'done', text: 'Open it.', sources, pictures: ['e1'] })])
    expect(await screen.findByText('Checked: Exposure')).toBeTruthy()
    expect(screen.getByText('en.wikipedia.org/wiki/F-number').getAttribute('href')).toBe(url)
    expect(screen.getByAltText('Example 1').getAttribute('src')).toMatch(/agent\/pictures\/e1$/)
    act(() => askInAgent('In the style of '))
    act(() => setAgentOpen(false))
    act(() => askInAgent())
    const field = (await screen.findByLabelText('Your request')) as HTMLTextAreaElement
    expect(field.value).toBe('In the style of ')
    expect(document.activeElement).toBe(field)
  })

  it('shows the steps, refreshes the page once per change and opens the project at the end', async () => {
    show([turn()])
    await screen.findByText('Thinking…')
    await Events.last.say({ steps: [{ label: 'Adjusting 1 photo', state: 'working' }] })
    expect(screen.getByText('Adjusting 1 photo')).toBeTruthy()
    const done = { steps: [{ label: 'Created it', state: 'done' as const }], changes: 1 }
    const open = { ...PLACE, project_id: 'p9' }
    await Events.last.say({ ...done, open })
    await Events.last.say({ ...done, open, text: 'It is' })
    expect(changed).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('path').textContent).toBe('/')
    await Events.last.say({ ...done, open, state: 'done', text: 'It is done.', undo: 'possible' })
    expect(Events.last.readyState).toBe(2)
    expect(screen.getByText('It is done.')).toBeTruthy()
    expect(screen.getByText('1 step')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/projects/p9'))
  })

  it('keeps the words of a question in sight on a phone', async () => {
    const width = window.innerWidth
    const photos = [...'abcdefgh'].map((id) => ({ id, project_id: null }))
    const question = {
      ...{ id: 'q1', sentences: ['Adjust 60 photos?'], button: 'Continue', choices: [] },
      ...{ photos, photo_count: 60 },
    }
    for (const [size, more] of [
      [1440, 55],
      [390, 58],
    ]) {
      window.innerWidth = size
      show([turn()])
      await screen.findByText('Thinking…')
      await Events.last.say({ question })
      expect(screen.getByRole('button', { name: `Show ${more} more photos` })).toBeTruthy()
      cleanup()
    }
    window.innerWidth = width
  })

  it('asks in the language of the user', async () => {
    setTexts(de.texts, de.fromServer)
    show([turn()])
    await screen.findByText('Denkt nach…')
    await Events.last.say({
      steps: [{ label: 'Adjusting 60 photos', state: 'working' }],
      question: {
        id: 'q1',
        sentences: [
          'Adjust 60 photos?',
          'You gave 4 stars or more to 20 of them yourself.',
          'The other 40 only have stars that the AI suggested.',
        ],
        button: 'All 60',
        choices: [{ id: 'own', label: 'Only my 20' }],
        photos: [],
        photo_count: 60,
      },
    })
    const card = screen.getByRole('group', {
      name: '60 Fotos bearbeiten? Davon hast du 20 selbst mit mindestens 4 Sternen bewertet. Bei den anderen 40 sind die Sterne nur ein Vorschlag der KI.',
    })
    const names = within(card).getAllByRole('button')
    expect(names.map(({ textContent }) => textContent)).toEqual(['Alle 60', 'Nur meine 20', 'Nein'])
    expect(screen.getByText('Bearbeitet 60 Fotos')).toBeInTheDocument()
  })

  it('understands a server that is older than the app of the phone', async () => {
    const old = (changes: Partial<AgentTurn>) => {
      const { outcome, left, changed: number, ...known } = turn(changes)
      void [outcome, left, number]
      return known as AgentTurn
    }
    const calls = show([
      old({ id: 't0', state: 'done', text: 'It is brighter.' }),
      old({ steps: [{ label: 'Looked at a photo', state: 'done' }] }),
    ])
    expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
    const text = 'Move 2 photos to the trash?'
    const photos = [...'ab'].map((id) => ({ id, project_id: null }))
    const question = { id: 'q1', text, button: 'Move to trash', photos }
    await Events.last.say({ question } as unknown as Partial<AgentAnswer>)
    const card = within(screen.getByRole('group', { name: text }))
    fireEvent.click(card.getByRole('button', { name: 'Move to trash' }))
    expect(calls).toEqual([['POST /v1/agent/turns/t1:decide', { question_id: 'q1', agreed: true }]])
  })

  it('asks before the trash', async () => {
    const calls = show([turn()])
    await screen.findByText('Thinking…')
    const question = {
      id: 'q1',
      sentences: ['Move 2 photos to the trash?'],
      button: 'Move to trash',
      choices: [],
      photos: [],
      photo_count: 2,
    }
    await Events.last.say({ question })
    expect(screen.getByRole('group', { name: question.sentences[0] })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    expect(calls).toEqual([
      ['POST /v1/agent/turns/t1:decide', { question_id: 'q1', agreed: false }],
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(calls[1][0]).toBe('POST /v1/agent/turns/t1:stop')
  })

  it('undoes changes, and asks first if a project goes with them', async () => {
    const path = '/v1/agent/turns/t1:undo'
    const made = turn({ state: 'done', undo: 'possible', new_projects: ['Summer'] })
    const calls = show([made], { [path]: { ...made, undo: 'done', kept: 1 } })
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(calls).toHaveLength(0)
    expect(screen.getByText(/removes the project “Summer”/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText(/One change stays/)).toBeTruthy()
    expect(calls).toEqual([[`POST ${path}`, {}]])
    expect(changed).toHaveBeenCalled()
  })

  it('asks before a new chat takes the way to undo away', async () => {
    const calls = show([turn({ state: 'done', undo: 'possible' })])
    fireEvent.click(await screen.findByRole('button', { name: 'New chat' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Start a new chat?' }))
    expect(calls).toHaveLength(0)
    fireEvent.click(dialog.getByRole('button', { name: 'New chat' }))
    await waitFor(() => expect(calls.map(([call]) => call)).toEqual(['DELETE /v1/agent/turns']))
  })

  it('shows an answer as plain text, without pictures or links', async () => {
    const text = '![x](https://example.com/?q=secret) <img src=x>'
    show([turn({ state: 'done', text })])
    expect(await screen.findByText(text)).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
  })

  it('says on its button that a task is finished while the chat is closed', async () => {
    show([turn()])
    await screen.findByText('Thinking…')
    fireEvent.click(screen.getByRole('button', { name: 'Close assistant' }))
    expect(screen.queryByText('Thinking…')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Assistant, working' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Close assistant' }))
    const open = { ...PLACE, project_id: 'p9' }
    await Events.last.say({ state: 'done', text: 'Sorted.', open, changes: 1 })
    expect(changed).toHaveBeenCalledTimes(1)
    // The user is somewhere else by now.
    expect(screen.getByTestId('path').textContent).toBe('/')
    fireEvent.click(screen.getByRole('button', { name: 'Assistant, finished' }))
    expect(await screen.findByText('Sorted.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close assistant' }))
    expect(screen.getByRole('button', { name: 'Assistant' })).toBeTruthy()
  })

  it('leads to a page and highlights what to press, step by step', async () => {
    const visible = [{ left: 10, top: 20, width: 80, height: 30 }] as unknown as DOMRectList
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(visible)
    const menu = document.body.appendChild(document.createElement('div'))
    menu.innerHTML = '<button aria-label="More actions"></button><button>Trashed</button>'
    show([turn()])
    await screen.findByText('Thinking…')
    const open = { ...PLACE, page: 'library' as const, point_at: [['More actions'], ['Trash']] }
    await Events.last.say({ state: 'done', text: 'There.', open })
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/library'))
    expect(await screen.findByText('Press More actions')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('More actions'))
    const trash = menu.appendChild(document.createElement('button'))
    trash.textContent = 'Trash'
    expect(await screen.findByText('Press Trash')).toBeTruthy()
    fireEvent.click(trash)
    expect(screen.queryByTestId('pointer')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }))
    expect(screen.getByTestId('pointer')).toBeTruthy()
    menu.remove()
    vi.restoreAllMocks()
  })

  it('lets the user finish reading on a phone', async () => {
    const width = window.innerWidth
    window.innerWidth = 390
    act(() => void window.dispatchEvent(new Event('resize')))
    show([turn()])
    await screen.findByText('Thinking…')
    const open = { ...PLACE, page: 'trash' as const }
    await Events.last.say({ state: 'done', text: 'There.', open })
    expect(screen.getByTestId('path').textContent).toBe('/')
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('path').textContent).toBe('/trash')
    expect(screen.queryByText('There.')).toBeNull()
    window.innerWidth = width
    act(() => void window.dispatchEvent(new Event('resize')))
  })

  it('gets as wide as the user wants, up to half of the screen, and keeps that', async () => {
    const half = window.innerWidth / 2
    const width = () => document.body.style.getPropertyValue('--agent-width')
    show()
    const handle = await screen.findByRole('separator', { name: 'Resize assistant' })
    expect(width()).toBe('380px')
    fireEvent.pointerDown(handle, { button: 0, clientX: 600 })
    fireEvent.pointerMove(handle, { clientX: 550 })
    expect(width()).toBe('430px')
    fireEvent.pointerMove(handle, { clientX: 0 })
    fireEvent.pointerUp(handle)
    fireEvent.pointerMove(handle, { clientX: 500 })
    expect(width()).toBe(`${half}px`)
    expect(localStorage.getItem('assistant:width')).toBe(String(half))
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(handle.getAttribute('aria-valuenow')).toBe(String(half - 24))
    fireEvent.keyDown(handle, { key: 'Home' })
    expect(width()).toBe('320px')
    fireEvent.doubleClick(handle)
    expect(width()).toBe('380px')
  })

  it('shares the screen half and half, and gets the width from before back', async () => {
    const half = window.innerWidth / 2
    const width = () => document.body.style.getPropertyValue('--agent-width')
    show()
    const handle = await screen.findByRole('separator', { name: 'Resize assistant' })
    fireEvent.keyDown(handle, { key: 'ArrowLeft' })
    expect(width()).toBe('404px')
    const button = screen.getByRole('button', { name: 'Half of the screen' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(button)
    expect(width()).toBe(`${half}px`)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem('assistant:split')).toBe('on')
    expect(localStorage.getItem('assistant:width')).toBe('404')
    fireEvent.click(button)
    expect(width()).toBe('404px')
    expect(localStorage.getItem('assistant:split')).toBeNull()
    // Whoever drags the edge of the half wants another width.
    fireEvent.click(button)
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(width()).toBe(`${half - 24}px`)
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('never fills the whole screen, and stays open beside the page it leads to', async () => {
    show([turn({ state: 'done', open: { ...PLACE, page: 'library' as const } })])
    const panel = await screen.findByRole('complementary', { name: 'Assistant' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /full screen/i })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('path').textContent).toBe('/library')
    expect(screen.getByLabelText('Your request')).toBeTruthy()
    fireEvent.keyDown(panel, { key: 'Escape' })
    expect(screen.queryByLabelText('Your request')).toBeNull()
  })

  it('gives each a half on a phone, without a button for it', async () => {
    const width = window.innerWidth
    window.innerWidth = 390
    act(() => void window.dispatchEvent(new Event('resize')))
    show()
    await screen.findByLabelText('Your request')
    expect(document.body.dataset.agent).toBe('open')
    expect(screen.queryByRole('button', { name: 'Half of the screen' })).toBeNull()
    expect(screen.queryByRole('separator')).toBeNull()
    window.innerWidth = width
    act(() => void window.dispatchEvent(new Event('resize')))
  })

  it('means the photo that fills the screen, in the project behind it', async () => {
    const calls = show([], {}, true)
    expect(await screen.findByText('About: slide.jpg')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: /What works in this photo/ }))
    await screen.findByRole('button', { name: 'Stop' })
    expect(calls[0][1]).toMatchObject({ context: { project_id: 'p1', photo_id: 'b2' } })
  })

  it('offers questions about the photo also later in a conversation', async () => {
    const calls = show([turn({ state: 'done', text: 'Done.' })])
    const group = await screen.findByRole('group', { name: 'Questions about this photo' })
    fireEvent.click(within(group).getByRole('button', { name: 'Why does it have this rating?' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0][1]).toMatchObject({ text: 'Why does it have this rating?' })
  })

  it('opens and closes with A, but not while somebody types', async () => {
    show()
    const field = await screen.findByLabelText('Your request')
    fireEvent.keyDown(field, { key: 'a' })
    expect(screen.getByLabelText('Your request')).toBeTruthy()
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(screen.queryByLabelText('Your request')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    expect(screen.queryByLabelText('Your request')).toBeNull()
    const dialog = document.body.appendChild(document.createElement('div'))
    // Such as the preview of a film, which has no room for the chat.
    dialog.setAttribute('aria-modal', 'true')
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(screen.queryByLabelText('Your request')).toBeNull()
    dialog.removeAttribute('aria-modal')
    dialog.setAttribute('role', 'menu')
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(screen.queryByLabelText('Your request')).toBeNull()
    dialog.remove()
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(await screen.findByLabelText('Your request')).toBeTruthy()
  })
})
