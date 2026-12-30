import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModalShell from '../../../components/modals/ModalShell'
import SettingsDialog from '../../../components/modals/SettingsDialog'
import SectionNav from '../../../components/SectionNav'
import { goBackOnPage } from '../../../shared/back'
import { ThemeProvider } from '../../../shared/theme'
import { AI_KEY } from '../../ai/useAi'
import Agent, { AgentButton } from '../Agent'
import { DialogAgentButton } from '../OpenAgentButton'
import '../AgentPanel'
import {
  forgetRequests,
  isAgentOpen,
  setAgentOpen,
  setAgentSettings,
  setDraft,
} from '../agentStore'
import AskAssistant from '../AskAssistant'

vi.mock('../../../components/modals/GeneralSettingsDialog', () => ({
  default: ({ section, onClose }: { section?: string; onClose: () => void }) => (
    <ModalShell title="Settings" onClose={onClose}>
      Settings from {section ?? 'the top'}
    </ModalShell>
  ),
}))

const AI = { company: 'Anthropic', enabled: true }
const PLACE = {
  page: null,
  section: null,
  project_id: null,
  photo_id: null,
  point_at: [],
  theme: null,
}
const TURN = {
  id: 't1',
  request: 'Help',
  created_at: '2026-12-27T10:00:00Z',
  state: 'done',
  text: 'Done.',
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
const CHAT = {
  id: 'c1',
  title: 'Help',
  project_id: null,
  project_title: null,
  archived: false,
  created_at: '2026-12-27T10:00:00Z',
  updated_at: '2026-12-27T10:00:00Z',
}
const TOKEN = 'FlyV1 fm2_lJPECAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

let followed: { onmessage?: (event: { data: string }) => void }
class Events {
  static CLOSED = 2
  readyState = 1
  constructor() {
    followed = this as typeof followed
  }
  close() {}
}

function Form({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  const [token, setToken] = useState('')
  const parts = [
    { id: 'one', label: 'General' },
    { id: 'two', label: 'Sharing' },
  ]
  return (
    <ModalShell
      title="Connect"
      onClose={onClose}
      onPrimary={() => setAsking(true)}
      primaryLabel="Remove"
      nav={<SectionNav label="Parts" sections={parts} first="two" />}
    >
      <label>
        Token
        <input type="password" value={token} onChange={({ target }) => setToken(target.value)} />
      </label>
      <p role="alert">
        Fly.io does not accept {token || 'this token'}. <button type="button">Try again</button>
      </p>
      <AskAssistant about={`Not accepted: ${token}`} />
      {asking ? (
        <ModalShell
          title="Remove it?"
          danger
          onClose={() => setAsking(false)}
          onPrimary={() => undefined}
          primaryLabel="Remove for good"
        >
          Sure?
        </ModalShell>
      ) : null}
    </ModalShell>
  )
}

const Path = () => <p data-testid="path">{useLocation().pathname}</p>

function show(shown: 'form' | 'settings' = 'form', turns: object[] = []) {
  const asked: { text: string; context: Record<string, unknown> }[] = []
  vi.stubGlobal('EventSource', Events)
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/v1/ai')) return Response.json(AI)
    if (url.endsWith('/v1/agent/chats')) {
      const working = turns.length ? { chat_id: 'c1', turn_id: 't1' } : null
      return Response.json({ chats: turns.length ? [CHAT] : [], working })
    }
    if (!init?.method) return Response.json({ turns, earlier: 0 })
    asked.push(JSON.parse(init.body as string) as (typeof asked)[number])
    return Response.json({ ...TURN, id: 't2', state: 'working', text: '' })
  })
  const client = new QueryClient()
  client.setQueryData(AI_KEY, AI)
  function Page() {
    const [open, setOpen] = useState(true)
    if (!open) return <p>Closed</p>
    if (shown === 'settings') return <SettingsDialog onClose={() => setOpen(false)} />
    return <Form onClose={() => setOpen(false)} />
  }
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MemoryRouter>
          <Path />
          <Page />
          <Agent />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
  return asked
}

const finish = (answer: object) =>
  act(async () => {
    followed.onmessage?.({ data: JSON.stringify({ ...TURN, ...answer }) })
    await new Promise((done) => setTimeout(done))
  })
const request = () => screen.findByLabelText('Your request')
const dialog = () => screen.getByRole('dialog', { name: 'Connect' })

describe('the assistant beside a dialog', () => {
  // A computer with a mouse.
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('fine'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  })
  afterEach(() => {
    cleanup()
    act(() => {
      setAgentOpen(false)
      setAgentSettings(false)
      forgetRequests()
    })
    vi.unstubAllGlobals()
  })

  it('reserves space without offering setup over photos or dialogs when the AI status is off', () => {
    const client = new QueryClient()
    client.setQueryData(AI_KEY, { installed: true, enabled: false })
    const { container } = render(
      <QueryClientProvider client={client}>
        <AgentButton compact onPhoto />
        <DialogAgentButton />
      </QueryClientProvider>
    )
    expect(container.querySelector('button, [tabindex]')).toBeNull()
    expect(container.children[0]).toHaveClass('invisible', 'icon-button', 'icon-button--photo')
    expect(container.children[1]).toHaveClass('invisible', 'btn--compact')
  })

  it('opens from its header, and what was entered stays', async () => {
    show()
    const token = screen.getByLabelText('Token')
    fireEvent.change(token, { target: { value: TOKEN } })
    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    const button = await screen.findByRole('button', { name: 'Assistant' })
    button.focus()
    fireEvent.click(button)
    expect(await request()).toHaveFocus()
    // Otherwise a screen reader would not find the chat.
    expect(dialog()).toHaveAttribute('aria-modal', 'false')
    expect(await screen.findByText('About: Connect, Sharing')).toBeTruthy()
    fireEvent.keyDown(await request(), { key: 'Escape' })
    expect(isAgentOpen()).toBe(false)
    expect(token).toHaveValue(TOKEN)
    expect(button).toHaveFocus()
  })

  it('closes with Escape only what has the focus', async () => {
    show()
    act(() => setAgentOpen(true))
    await request()
    screen.getByLabelText('Token').focus()
    fireEvent.keyDown(screen.getByLabelText('Token'), { key: 'Escape' })
    expect(await screen.findByText('Closed')).toBeTruthy()
    expect(isAgentOpen()).toBe(true)
  })

  it('leads "back" of a phone to the one that is used', async () => {
    show()
    act(() => setAgentOpen(true))
    ;(await request()).focus()
    // Nothing has a size here, so each of them seems to be on top.
    document.elementFromPoint = () => document.activeElement
    act(() => void goBackOnPage())
    expect(isAgentOpen()).toBe(false)
    expect(dialog()).toBeTruthy()
  })

  it('has Tab lead from one to the other', async () => {
    show()
    act(() => setAgentOpen(true))
    const field = await request()
    fireEvent.change(field, { target: { value: 'Hello' } })
    const chat = screen.getByRole('dialog', { name: 'Assistant' })
    const last = screen.getByRole('button', { name: 'Send' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(dialog()).toContainElement(document.activeElement as HTMLElement)
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
    const end = screen.getByRole('button', { name: 'Remove' })
    end.focus()
    fireEvent.keyDown(end, { key: 'Tab' })
    expect(chat).toContainElement(document.activeElement as HTMLElement)
  })

  it('opens with A, but waits for the answer to a question', async () => {
    show()
    await screen.findByRole('button', { name: 'Assistant' })
    fireEvent.keyDown(screen.getByLabelText('Token'), { key: 'a' })
    expect(isAgentOpen()).toBe(false)
    fireEvent.keyDown(dialog(), { key: 'a' })
    expect(isAgentOpen()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    const question = screen.getByRole('dialog', { name: 'Remove it?' })
    expect(question).toHaveFocus()
    expect(question).toHaveAttribute('aria-modal', 'true')
    fireEvent.keyDown(question, { key: 'a' })
    expect(isAgentOpen()).toBe(true)
    // It has no button for the chat, and Tab stays inside.
    expect(question.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    const last = screen.getByRole('button', { name: 'Remove for good' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(question).toContainElement(document.activeElement as HTMLElement)
  })

  it('says what is open and what went wrong, but never a token', async () => {
    const asked = show()
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: TOKEN } })
    act(() => setAgentOpen(true))
    fireEvent.change(await request(), { target: { value: 'Why?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(asked[0].context).toEqual({
      dialog: 'Connect',
      part: 'Sharing',
      failure: 'Fly.io does not accept ….',
    })
    expect(JSON.stringify(asked)).not.toContain('fm2_')
  })

  it('prepares a question about a failure, and keeps what was begun', async () => {
    const asked = show()
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: TOKEN } })
    act(() => setDraft('My own words'))
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the assistant' }))
    const field = await request()
    expect(field).toHaveValue(
      'My own words\n\nArciva says: “Not accepted: …” What does this mean, and what can I do?'
    )
    expect(field).toHaveFocus()
    expect(asked).toHaveLength(0)
  })

  it('does not leave the page while a dialog is open', async () => {
    show('form', [{ ...TURN, state: 'working' }])
    act(() => setAgentOpen(true))
    await screen.findByRole('button', { name: 'Stop' })
    const place = { ...PLACE, page: 'library' }
    await finish({ open: place })
    expect(screen.getByTestId('path')).toHaveTextContent('/')
    expect(screen.getByRole('button', { name: 'Open' })).toBeDisabled()
    expect(screen.getByText('To go there, close “Connect” first.')).toBeTruthy()
    fireEvent.keyDown(dialog(), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('path')).toHaveTextContent('/library')
  })

  it('leads to a part of the settings that are open, instead of opening them twice', async () => {
    show('settings', [{ ...TURN, state: 'working' }])
    await screen.findByText('Settings from the top')
    act(() => setAgentOpen(true))
    await screen.findByRole('button', { name: 'Stop' })
    const place = { ...PLACE, page: 'settings', section: 'sharing' }
    await finish({ open: place })
    expect(screen.getByText('Settings from sharing')).toBeTruthy()
    expect(screen.getAllByRole('dialog', { name: 'Settings' })).toHaveLength(1)
  })

  it('opens the settings over another dialog, which stays', async () => {
    show()
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: TOKEN } })
    act(() => setAgentSettings(true, 'sharing'))
    const settings = await screen.findByRole('dialog', { name: 'Settings' })
    fireEvent.keyDown(settings, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
    expect(screen.getByLabelText('Token')).toHaveValue(TOKEN)
  })
})
