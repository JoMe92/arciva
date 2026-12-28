import { withPermission } from '../mobileData'
import { requireBase } from './base'
import { errorFrom, request, type RequestError } from './request'
import { send } from './send'

export type AgentPhoto = { id: string; project_id: string | null }

export type SettingsSection = 'general' | 'account' | 'ai' | 'photos' | 'sharing' | 'server'

/** Where to lead the user. A project or a photo has a page of its own. */
export type AgentPlace = {
  page: 'projects' | 'library' | 'people' | 'archive' | 'trash' | 'similar' | 'settings' | null
  /** The part of the settings, if it is about one. */
  section: SettingsSection | null
  project_id: string | null
  photo_id: string | null
  /** What to press there, one after the other, each with the names a control can have. */
  point_at: string[][]
  theme: 'light' | 'dark' | 'system' | null
}

export type AgentQuestion = {
  id: string
  /** Whole sentences, for `fromServer`. */
  sentences: string[]
  button: string
  /** Other ways to say yes, such as only a part of the photos. */
  choices: { id: string; label: string }[]
  /** The first ones. */
  photos: AgentPhoto[]
  photo_count: number
}

export type AgentAnswer = {
  state: 'working' | 'done' | 'stopped' | 'failed'
  text: string
  /** Why there is no answer. */
  problem: string | null
  /** When the limit of the plan ends, if that is the problem and known. */
  resets_at?: string | null
  steps: { label: string; state: 'working' | 'done' | 'failed' | 'declined' }[]
  photos: AgentPhoto[]
  /** With those that are not in the list. */
  photo_count: number
  /** Something only the user decides. */
  question: AgentQuestion | null
  open: AgentPlace | null
  files: { url: string; name: string }[]
  /** Pages that what it said about photography was checked against. */
  sources: { title: string; urls: string[] }[]
  /** Example pictures the user attached to the request. */
  pictures: string[]
  /** Photos that were changed, and those that "Continue" goes on with. */
  changed: number
  left: number
  /** What became of the photos, said by the application and not by the assistant. */
  outcome: string[]
  /** Counts up whenever photos or projects were changed. */
  changes: number
  /** "expired": too old, and what was needed to take it back is gone. */
  undo: 'none' | 'possible' | 'done' | 'expired'
  /** Taking it back removes these new projects. */
  new_projects: string[]
  /** After it was taken back: what somebody has changed again since. */
  kept: number
  /** Too old to go on with. */
  old: boolean
}

export type AgentTurn = AgentAnswer & {
  id: string
  /** Null from a server that knows one chat only. */
  chat_id: string | null
  request: string
  created_at: string
}

export type AgentChat = {
  id: string
  title: string
  /** Where the list shows the chat. Its requests are about the page that is open. */
  project_id: string | null
  project_title: string | null
  archived: boolean
  created_at: string
  /** When the last request was asked. */
  updated_at: string
}

export type AgentChats = {
  chats: AgentChat[]
  /** The request the assistant works on. An account has one at a time. */
  working: { chat_id: string; turn_id: string } | null
  /** The server is an earlier version, with one chat that "New chat" deletes. */
  single: boolean
}

export type AgentTurns = {
  turns: AgentTurn[]
  /** Older requests of the chat that are not in the list. */
  earlier: number
}

/** What the user sees while asking. */
export type AgentContext = {
  project_id?: string
  photo_id?: string
  selected?: string[]
  /** The dialog over the page, its part, and the failure it shows. Never what is in its fields. */
  dialog?: string
  part?: string
  failure?: string
}

const path = '/v1/agent/turns'
const post = <T>(url: string, body: unknown = {}) =>
  request<T>(url, { method: 'POST', body: JSON.stringify(body) })

/** The phone apps bring this page along, so the server can be an earlier version. */
type FromServer<T extends AgentAnswer> = Omit<
  T,
  'question' | 'left' | 'outcome' | 'old' | 'chat_id'
> & {
  left?: number
  outcome?: string[]
  old?: boolean
  chat_id?: string | null
  question:
    | (Omit<AgentQuestion, 'sentences' | 'choices' | 'photo_count'> & {
        text: string
        sentences?: string[]
        choices?: AgentQuestion['choices']
        photo_count?: number
      })
    | null
}
const complete = <T extends AgentAnswer>({ question, ...answer }: FromServer<T>) =>
  ({
    left: 0,
    outcome: [],
    old: false,
    ...answer,
    question: question && {
      sentences: [question.text],
      choices: [],
      photo_count: question.photos.length,
      ...question,
    },
  }) as unknown as T
const whole = (from: FromServer<AgentTurn>): AgentTurn => {
  const turn = complete<AgentTurn>(from)
  return { ...turn, chat_id: turn.chat_id ?? null }
}
const turnFrom = (answer: Promise<FromServer<AgentTurn>>) => answer.then(whole)

const chatsPath = '/v1/agent/chats'

/** All chats of the account, with those in the archive, the one used last first. */
export const getChats = (): Promise<AgentChats> =>
  request<Partial<AgentChats>>(chatsPath).then(
    ({ chats = [], working = null }) => ({ chats, working, single: false }),
    (error: RequestError) => {
      // A server from before there were several chats.
      if (error.status !== 404) throw error
      return { chats: [], working: null, single: true }
    }
  )
/** The requests of a chat. Without one: of the only chat of an earlier server. */
export const getTurns = (chat?: string): Promise<AgentTurns> =>
  request<{ turns: FromServer<AgentTurn>[]; earlier?: number }>(
    chat ? `${chatsPath}/${chat}/turns` : path
  ).then(({ turns, earlier = 0 }) => ({
    turns: turns.map(whole),
    earlier,
  }))
/** Renames a chat, puts it into a project or the archive, or takes it out again. */
export const changeChat = (
  id: string,
  change: { title?: string; project_id?: string | null; archived?: boolean }
) => request<AgentChat>(`${chatsPath}/${id}`, { method: 'PATCH', body: JSON.stringify(change) })
/** Deletes a chat with its requests. What it changed stays. */
export const deleteChat = (id: string) => request<void>(`${chatsPath}/${id}`, { method: 'DELETE' })
/**
 * Sent again with the same id, a request that had arrived is not done twice. A chat begins
 * with its first request, so the page chooses its id as well.
 */
export const askAgent = (
  id: string,
  chat: string | null,
  text: string,
  context: AgentContext,
  pictures: string[]
) =>
  turnFrom(post(path, { id, chat_id: chat ?? undefined, text, context, pictures })).then(
    (turn) => ({ ...turn, chat_id: turn.chat_id ?? chat })
  )
export const pictureUrl = (id: string) => requireBase(`/v1/agent/pictures/${id}`)
/** Sends an example picture for a chat. It stays out of the library, and goes with the chat. */
export async function addPicture(file: File, chat?: string | null): Promise<{ id: string }> {
  const path = '/v1/agent/pictures'
  const response = await withPermission(file.size, path, () =>
    send(requireBase(chat ? `${path}?chat_id=${chat}` : path), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    })
  )
  if (!response.ok) throw await errorFrom(response)
  return response.json() as Promise<{ id: string }>
}
/** Only for a server with one chat: deletes it. The changes stay. */
export const forgetTurns = () => request<void>(path, { method: 'DELETE' })
export const stopTurn = (id: string) => post<void>(`${path}/${id}:stop`)
export const undoTurn = (id: string) => turnFrom(post(`${path}/${id}:undo`))
/** Goes on with an answer that was interrupted. What is done is not done again. */
export const continueTurn = (id: string) => turnFrom(post(`${path}/${id}:continue`))
export const decide = (id: string, questionId: string, agreed: boolean, choice?: string) =>
  post<void>(`${path}/${id}:decide`, { question_id: questionId, agreed, choice })

/** Reports the whole answer after every change. Returns how to end it. */
export function followTurn(
  id: string,
  onAnswer: (answer: AgentAnswer) => void,
  onLost: () => void
): () => void {
  const source = new EventSource(requireBase(`${path}/${id}/events`), { withCredentials: true })
  source.onmessage = ({ data }) => {
    const answer = complete<AgentAnswer>(JSON.parse(data as string) as FromServer<AgentAnswer>)
    // Otherwise the browser would connect again.
    if (answer.state !== 'working') source.close()
    onAnswer(answer)
  }
  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) onLost()
  }
  return () => source.close()
}
