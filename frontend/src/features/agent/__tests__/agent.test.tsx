import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import de from '../../../locales/de'
import type { AgentAnswer, AgentChat, AgentPlace, AgentTurn } from '../../../shared/api/agent'
import { setTexts } from '../../../shared/i18n'
import { ThemeProvider } from '../../../shared/theme'
import { AI_KEY } from '../../ai/useAi'
import Agent, { AgentButton } from '../Agent'
// Loaded before the first test, which would else wait for it longer than it may.
import '../AgentPanel'
import { DEFAULT_WIDTH, setAgentWidth } from '../agentSize'
import {
  agentChat,
  askInAgent,
  forgetRequests,
  setAgentChat,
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
  old: false,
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
  chat_id: 'c1',
  request: 'Brighter, please',
  created_at: '2026-12-23T10:00:00Z',
  ...changes,
})
const chat = (changes: Partial<AgentChat> = {}): AgentChat => ({
  id: 'c1',
  title: 'Brighter, please',
  project_id: null,
  project_title: null,
  archived: false,
  created_at: '2026-12-23T10:00:00Z',
  updated_at: '2026-12-23T10:00:00Z',
  ...changes,
})

/** What the server keeps. A test can change it. */
let server: {
  chats: AgentChat[]
  turns: Record<string, AgentTurn[]>
  /** A version from before there were several chats. */
  single: boolean
  earlier: number
  read?: (path: string) => Promise<Response> | undefined
}
const PROJECTS = [
  { id: 'p1', title: 'Forest' },
  { id: 'p2', title: 'Sea' },
]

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

/** Shows the chat of an account whose only chat has these requests. */
function show(turns: AgentTurn[] = [], answers: Record<string, unknown> = {}, over = false) {
  server = { chats: turns.length ? [chat()] : [], turns: { c1: turns }, single: false, earlier: 0 }
  return open(answers, over)
}

function open(answers: Record<string, unknown> = {}, over = false) {
  const calls: [string, unknown][] = []
  vi.stubGlobal('EventSource', Events)
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const [path] = url.replace(/^https?:\/\/[^/]+/, '').split('?')
    const [, asked] = /^\/v1\/agent\/chats\/([^/]+)/.exec(path) ?? []
    // Asked for again after a few seconds. Without the AI, the assistant would disappear.
    if (path === '/v1/ai') return Response.json(AI)
    const read = !init?.method && server.read?.(path)
    if (read) return read
    if (path === '/v1/projects') return Response.json(PROJECTS)
    if (!init?.method) {
      if (path === '/v1/agent/turns') return Response.json({ turns: server.turns.c1 ?? [] })
      if (server.single) return Response.json({ detail: 'Not Found' }, { status: 404 })
      if (!asked) {
        const at = Object.values(server.turns)
          .flat()
          .find(({ state }) => state === 'working')
        const working = at ? { chat_id: at.chat_id, turn_id: at.id } : null
        return Response.json({ chats: server.chats, working })
      }
      if (!server.chats.some(({ id }) => id === asked))
        return Response.json({ detail: 'There is no such chat.' }, { status: 404 })
      return Response.json({ turns: server.turns[asked] ?? [], earlier: server.earlier })
    }
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push([`${init.method} ${path}`, body])
    if (init.method === 'DELETE') {
      server.chats = server.chats.filter(({ id }) => id !== asked)
      return new Response(null, { status: 204 })
    }
    if (/:(stop|decide)$/.test(path)) return new Response(null, { status: 204 })
    if (init.method === 'PATCH') {
      const { project_id, ...change } = body as Partial<AgentChat>
      const project = PROJECTS.find(({ id }) => id === project_id)
      const place =
        project_id === undefined ? {} : { project_id, project_title: project?.title ?? null }
      server.chats = server.chats.map((old) =>
        old.id === asked ? { ...old, ...change, ...place } : old
      )
      return Response.json(server.chats.find(({ id }) => id === asked))
    }
    if (path in answers) return Response.json(answers[path])
    if (path !== '/v1/agent/turns') return Response.json(turn())
    const {
      id,
      chat_id = 'c1',
      text,
      context,
    } = body as {
      id: string
      chat_id?: string
      text: string
      context: { project_id?: string }
    }
    const made = turn({ id, chat_id, request: text })
    server.turns[chat_id] = [...(server.turns[chat_id] ?? []), made]
    if (!server.chats.some((known) => known.id === chat_id))
      server.chats.unshift(
        chat({ id: chat_id, title: text, project_id: context.project_id ?? null })
      )
    return Response.json(made)
  })
  setAgentOpen(true)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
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
          chat_id: expect.any(String),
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
    const lost: { id: string }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return online(url, init)
      lost.push(JSON.parse(init.body as string) as { id: string })
      throw new TypeError('Failed to fetch')
    })
    fireEvent.change(field, { target: { value: 'Create a project' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    const again = await screen.findByRole('button', { name: 'Try again' })
    vi.stubGlobal('fetch', online)
    fireEvent.click(again)
    await screen.findByRole('button', { name: 'Stop' })
    expect(lost[0].id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    // Into the same chat as well.
    expect(calls).toEqual([['POST /v1/agent/turns', lost[0]]])
  })

  it('finds a request that had arrived although its answer got lost', async () => {
    show()
    const field = await screen.findByLabelText('Your request')
    const online = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      // The server does what it is asked to, and begins the chat with it.
      const response = await online(url, init)
      if (init?.method !== 'POST') return response
      throw new TypeError('Failed to fetch')
    })
    fireEvent.change(field, { target: { value: 'Create a project' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()
    // Once as the request. The chat has its name from it as well.
    expect(screen.getAllByText('Create a project', { selector: 'p' })).toHaveLength(1)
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
    const remove = screen.getByRole('button', { name: 'Remove example 4' })
    expect(remove).toHaveAttribute('title', 'Remove example 4')
    expect(remove).toHaveClass('icon-button')
    for (const n of [4, 3, 2])
      fireEvent.click(screen.getByRole('button', { name: `Remove example ${n}` }))
    await waitFor(() => expect(send.disabled).toBe(false))
    fireEvent.click(send)
    await waitFor(() => expect(screen.queryByLabelText('Attached pictures')).toBeNull())
    expect(calls.at(-1)).toEqual([
      'POST /v1/agent/turns',
      {
        id: expect.any(String),
        chat_id: expect.any(String),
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
      const { outcome, left, changed: number, chat_id, old: tooOld, ...known } = turn(changes)
      void [outcome, left, number, chat_id, tooOld]
      return known as AgentTurn
    }
    const turns = [
      old({ id: 't0', state: 'done', text: 'It is brighter.' }),
      old({ steps: [{ label: 'Looked at a photo', state: 'done' }] }),
    ]
    server = { chats: [], turns: { c1: turns }, single: true, earlier: 0 }
    const calls = open()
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
    const opener = screen.getByRole('button', { name: 'Assistant, working', expanded: false })
    expect(opener).toHaveClass('btn', 'btn--secondary', 'btn--compact')
    fireEvent.click(opener)
    expect(opener).toHaveAttribute('aria-expanded', 'true')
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
    expect(button).toHaveClass('icon-button')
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

  describe('with several chats', () => {
    const DONE = turn({ state: 'done', text: 'It is brighter.' })
    const chats = () => fireEvent.click(screen.getByRole('button', { name: /^Chats/ }))
    const choose = (title: string, action: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Actions for ${title}` }))
      fireEvent.click(screen.getByRole('menuitem', { name: action }))
    }

    it('begins a new chat and keeps the one before', async () => {
      const calls = show([DONE])
      expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
      expect(await screen.findByText(/go to Anthropic/)).toBeInTheDocument()
      expect(screen.queryByText('It is brighter.')).toBeNull()
      // Nothing is new about a chat without a request.
      expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull()
      expect(calls).toEqual([])
      const field = screen.getByLabelText('Your request')
      fireEvent.change(field, { target: { value: 'Sort my photos' } })
      fireEvent.keyDown(field, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Stop' })
      const [[route, body]] = calls as [string, { chat_id: string }][]
      expect(route).toBe('POST /v1/agent/turns')
      expect(body.chat_id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
      // Both are in the list, the one that was used last first.
      chats()
      const titles = screen
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.font-semibold')?.textContent)
      expect(titles).toEqual(['Sort my photos', 'Brighter, please'])
      expect(screen.getByText('Working…')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /^Brighter, please/ }))
      expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
      expect(calls).toHaveLength(1)
    })

    it('keeps what is written with its chat', async () => {
      show([DONE])
      const field = (await screen.findByLabelText('Your request')) as HTMLTextAreaElement
      fireEvent.change(field, { target: { value: 'And the others' } })
      fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
      expect(field.value).toBe('')
      fireEvent.change(field, { target: { value: 'Something new' } })
      chats()
      fireEvent.click(await screen.findByRole('button', { name: /^Brighter, please/ }))
      expect(field.value).toBe('And the others')
    })

    it('opens the chat that was used last, also on a device that knows none', async () => {
      server = {
        chats: [chat({ id: 'c2', title: 'Sort my photos' }), chat()],
        turns: {
          c1: [DONE],
          c2: [turn({ id: 't2', chat_id: 'c2', state: 'done', text: 'Sorted.' })],
        },
        single: false,
        earlier: 0,
      }
      open()
      expect(await screen.findByText('Sorted.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Chats (Sort my photos)' })).toBeInTheDocument()
      cleanup()
      // This device was in the other one.
      act(() => setAgentChat('c1'))
      open()
      expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
      cleanup()
      // One that was deleted elsewhere, or belongs to another account.
      act(() => setAgentChat('gone'))
      open()
      expect(await screen.findByText('Sorted.')).toBeInTheDocument()
    })

    it('puts a question the page has prepared where it can be sent', async () => {
      server = {
        chats: [chat({ archived: true })],
        turns: { c1: [turn({ state: 'done', text: 'Done.' })] },
        single: false,
        earlier: 0,
      }
      act(() => setAgentChat('c1'))
      act(() => askInAgent('What does this mean?'))
      open()
      await waitFor(() => expect(agentChat().id).not.toBe('c1'))
      expect(screen.getByLabelText('Your request')).toHaveValue('What does this mean?')
      // Also while the list of the chats is in its place.
      fireEvent.click(screen.getByRole('button', { name: 'Chats' }))
      expect(screen.queryByRole('textbox')).toBeNull()
      act(() => askInAgent('And this?'))
      expect(screen.getByRole('textbox')).toHaveValue('What does this mean?\n\nAnd this?')
    })

    it('lists the chats of the open project first, and those in the archive apart', async () => {
      server = {
        chats: [
          chat({ id: 'c4', title: 'Beach', project_id: 'p2', project_title: 'Sea' }),
          chat({ id: 'c3', title: 'Anything' }),
          chat({ id: 'c2', title: 'Old one', archived: true }),
          chat({ title: 'Trees', project_id: 'p1', project_title: 'Forest' }),
        ],
        turns: { c1: [DONE] },
        single: false,
        earlier: 0,
      }
      const calls = open()
      await screen.findByLabelText('Your request')
      chats()
      const titles = () =>
        screen
          .getAllByRole('list')
          // The entry of the archive is a list without a name.
          .filter((list) => list.getAttribute('aria-label'))
          .map((list) => [
            list.getAttribute('aria-label'),
            ...within(list)
              .getAllByRole('listitem')
              .map((row) => row.querySelector('.font-semibold')?.textContent),
          ])
      expect(titles()).toEqual([
        ['In this project', 'Trees'],
        ['Sea', 'Beach'],
        ['Without a project', 'Anything'],
      ])
      choose('Anything', 'Archive')
      await waitFor(() => expect(titles()).toHaveLength(2))
      expect(calls).toEqual([['PATCH /v1/agent/chats/c3', { archived: true }]])
      fireEvent.click(screen.getByRole('button', { name: /^Archived chats/ }))
      expect(screen.getByRole('button', { name: /^Old one/ })).toBeInTheDocument()
      // It can be read there, and goes on once it is back.
      fireEvent.click(screen.getByRole('button', { name: /^Anything/ }))
      expect(await screen.findByText('This chat is in the archive.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Unarchive' }))
      await waitFor(() => expect(screen.queryByText('This chat is in the archive.')).toBeNull())
      expect(calls[1]).toEqual(['PATCH /v1/agent/chats/c3', { archived: false }])
    })

    it('shows the archive instead of suggesting a first request when every chat is archived', async () => {
      show([DONE])
      await screen.findByText('It is brighter.')
      chats()
      choose('Brighter, please', 'Archive')
      const row = await screen.findByRole('button', { name: /^Archived chats/ })
      expect(screen.queryByText(/^No chats yet/)).toBeNull()
      expect(screen.getByText('All chats are in the archive.')).toBeVisible()
      fireEvent.click(row)
      expect(screen.getByRole('button', { name: /^Brighter, please/ })).toBeVisible()
    })

    it('waits for move destinations and retries a failed project list in place', async () => {
      const calls = show([DONE])
      await screen.findByText('It is brighter.')
      let reply!: (response: Response) => void
      const pending = new Promise<Response>((resolve) => {
        reply = resolve
      })
      server.read = (path) => (path === '/v1/projects' ? pending : undefined)
      chats()
      choose('Brighter, please', 'Move to a project…')
      const move = within(screen.getByRole('dialog', { name: 'Project of the chat' }))
      expect(move.getByText('Loading the projects…')).toBeVisible()
      expect(move.getByRole('button', { name: 'Save' })).toBeDisabled()
      reply(Response.json({ detail: 'Unavailable.' }, { status: 503 }))
      const retry = await move.findByRole('button', { name: 'Try again' })
      expect(move.getByRole('alert')).toHaveTextContent('Could not load the projects.')
      expect(move.getByRole('button', { name: 'Save' })).toBeDisabled()
      expect(calls).toEqual([])
      server.read = undefined
      fireEvent.click(retry)
      await move.findByRole('option', { name: 'Sea' })
      expect(move.getByRole('combobox')).toHaveValue('')
      fireEvent.change(move.getByLabelText('Project'), { target: { value: 'p2' } })
      fireEvent.click(move.getByRole('button', { name: 'Save' }))
      await screen.findByRole('list', { name: 'Sea' })
      expect(calls).toEqual([['PATCH /v1/agent/chats/c1', { project_id: 'p2' }]])
    })

    it.each(['/v1/agent/chats', '/v1/agent/chats/c1/turns'])(
      'keeps a failed read of %s distinct from an empty chat and offers a retry',
      async (missing) => {
        let reply!: (response: Response) => void
        const pending = new Promise<Response>((resolve) => {
          reply = resolve
        })
        const list = missing === '/v1/agent/chats'
        server = {
          chats: [chat()],
          turns: { c1: [DONE] },
          single: false,
          earlier: 0,
          read: (path) => (path === missing ? pending : undefined),
        }
        const calls = open()
        await screen.findByLabelText('Your request')
        if (list) chats()
        await screen.findByText(list ? 'Loading the chats…' : 'Loading the conversation…')
        expect(screen.queryByText(/^No chats yet/)).toBeNull()
        reply(Response.json({ detail: 'Unavailable.' }, { status: 503 }))
        const retry = await screen.findByRole('button', { name: 'Try again' })
        expect(screen.getByRole('alert')).toHaveTextContent(
          list ? 'Could not load the chats.' : 'Could not load the conversation.'
        )
        server.read = undefined
        fireEvent.click(retry)
        if (list) fireEvent.click(await screen.findByRole('button', { name: /^Brighter, please/ }))
        expect(await screen.findByText('It is brighter.')).toBeVisible()
        expect(calls).toEqual([])
      }
    )

    it('renames a chat and puts it into a project', async () => {
      const calls = show([DONE])
      await screen.findByText('It is brighter.')
      chats()
      choose('Brighter, please', 'Rename…')
      const rename = within(screen.getByRole('dialog', { name: 'Rename chat' }))
      // It belongs to the chat, so it covers it, and the assistant does not hear of it.
      expect(document.querySelector('[data-assistant]')).toHaveAttribute(
        'data-assistant',
        'covered'
      )
      expect(screen.queryByText(/^About: Rename chat/)).toBeNull()
      fireEvent.change(rename.getByLabelText('Name'), { target: { value: ' Evening light ' } })
      fireEvent.click(rename.getByRole('button', { name: 'Rename' }))
      expect(await screen.findByRole('button', { name: /^Evening light/ })).toBeInTheDocument()
      choose('Evening light', 'Move to a project…')
      const move = within(await screen.findByRole('dialog', { name: 'Project of the chat' }))
      await move.findByRole('option', { name: 'Sea' })
      fireEvent.change(move.getByLabelText('Project'), { target: { value: 'p2' } })
      fireEvent.click(move.getByRole('button', { name: 'Save' }))
      expect(await screen.findByRole('list', { name: 'Sea' })).toBeInTheDocument()
      expect(calls).toEqual([
        ['PATCH /v1/agent/chats/c1', { title: 'Evening light' }],
        ['PATCH /v1/agent/chats/c1', { project_id: 'p2' }],
      ])
    })

    it('deletes a chat only after saying what stays', async () => {
      const calls = show([DONE])
      await screen.findByText('It is brighter.')
      chats()
      choose('Brighter, please', 'Delete…')
      const dialog = within(screen.getByRole('dialog', { name: 'Delete chat' }))
      expect(
        dialog.getByText(/changed in your photos stays, and can then no longer be undone/)
      ).toBeInTheDocument()
      expect(calls).toEqual([])
      fireEvent.click(dialog.getByRole('button', { name: 'Delete' }))
      expect(await screen.findByText(/^No chats yet/)).toBeInTheDocument()
      expect(calls).toEqual([['DELETE /v1/agent/chats/c1', undefined]])
      // Whoever goes on writes into a new one.
      fireEvent.click(screen.getByRole('button', { name: 'Chats' }))
      expect(await screen.findByText(/go to Anthropic/)).toBeInTheDocument()
    })

    it('says in which chat it works, and takes no second request meanwhile', async () => {
      server = {
        chats: [chat(), chat({ id: 'c2', title: 'Sort my photos' })],
        turns: { c1: [DONE], c2: [turn({ id: 't2', chat_id: 'c2', request: 'Sort my photos' })] },
        single: false,
        earlier: 0,
      }
      act(() => setAgentChat('c1'))
      const calls = open()
      // Whoever opens the assistant while it works sees that first.
      expect(await screen.findByText('Thinking…')).toBeInTheDocument()
      chats()
      fireEvent.click(screen.getByRole('button', { name: /^Brighter, please/ }))
      expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
      expect(screen.getByText('The assistant is working in another chat.')).toBeInTheDocument()
      const field = screen.getByLabelText('Your request')
      fireEvent.change(field, { target: { value: 'And darker' } })
      fireEvent.keyDown(field, { key: 'Enter' })
      expect(calls).toEqual([])
      expect(field).toHaveProperty('value', 'And darker')
      fireEvent.click(screen.getByRole('button', { name: 'Go to that chat' }))
      expect(await screen.findByText('Thinking…')).toBeInTheDocument()
      // The other chat does not follow where the answer leads.
      chats()
      fireEvent.click(screen.getByRole('button', { name: /^Brighter, please/ }))
      const place = { ...PLACE, project_id: 'p9' }
      await Events.last.say({ state: 'done', text: 'Sorted.', open: place })
      expect(screen.getByTestId('path').textContent).toBe('/')
      expect(screen.queryByText('The assistant is working in another chat.')).toBeNull()
    })

    it('says how many earlier requests a long chat leaves out, and what is too old', async () => {
      server = {
        chats: [chat()],
        turns: { c1: [turn({ state: 'stopped', left: 5, undo: 'expired', old: true })] },
        single: false,
        earlier: 12,
      }
      open()
      expect(await screen.findByText('12 earlier requests are not shown.')).toBeInTheDocument()
      expect(screen.getByText('This answer is too old to be undone.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('says that a new chat deletes the old one on a server that keeps only one', async () => {
      server = { chats: [], turns: { c1: [DONE] }, single: true, earlier: 0 }
      const calls = open()
      expect(await screen.findByText('It is brighter.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Chats/ })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
      const dialog = within(screen.getByRole('dialog', { name: 'Start a new chat?' }))
      expect(dialog.getByText(/a new chat deletes this one/)).toBeInTheDocument()
      expect(calls).toEqual([])
      fireEvent.click(dialog.getByRole('button', { name: 'Delete and start anew' }))
      expect(await screen.findByText(/go to Anthropic/)).toBeInTheDocument()
      expect(calls).toEqual([['DELETE /v1/agent/turns', undefined]])
      const field = screen.getByLabelText('Your request')
      fireEvent.change(field, { target: { value: 'Brighter, please' } })
      fireEvent.keyDown(field, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Stop' })
      expect(calls[1][1]).not.toHaveProperty('chat_id')
    })

    it('is all there in German', async () => {
      setTexts(de.texts, de.fromServer)
      show([DONE])
      await screen.findByText('It is brighter.')
      fireEvent.click(screen.getByRole('button', { name: 'Chats (Brighter, please)' }))
      fireEvent.click(screen.getByRole('button', { name: 'Aktionen für Brighter, please' }))
      const names = screen.getAllByRole('menuitem').map(({ textContent }) => textContent)
      expect(names).toEqual([
        'Umbenennen…',
        'In ein Projekt verschieben…',
        'Archivieren',
        'Löschen…',
      ])
    })
  })
})
