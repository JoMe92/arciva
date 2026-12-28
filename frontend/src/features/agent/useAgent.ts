import { useCallback, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  askAgent,
  changeChat,
  continueTurn,
  deleteChat,
  followTurn,
  forgetTurns,
  getChats,
  getTurns,
  undoTurn,
  type AgentAnswer,
  type AgentChat,
  type AgentChats,
  type AgentPlace,
  type AgentTurn,
  type AgentTurns,
} from '../../shared/api/agent'
import type { RequestError } from '../../shared/api/request'
import { expectChanges } from '../../shared/hooks/useChanges'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { topDialog, useTopDialog } from '../../shared/openDialogs'
import { useTheme } from '../../shared/theme'
import {
  agentChangedSomething,
  agentChat,
  chatHasBegun,
  isAgentOpen,
  setAgentChat,
  setAgentNews,
  dropUnsent,
  hasUnsent,
  putUnsent,
  replaceAgentChat,
  setAgentSettings,
  setPointAt,
  useAgentChat,
  useUnsent,
  type Unsent,
} from './agentStore'

const CHATS = ['agent-chats']
/** The only chat of a server from before there were several. */
const ONLY = 'only'
const turnsOf = (chat: string) => ['agent-turns', chat]
const NO_TURNS: AgentTurns = { turns: [], earlier: 0 }
type Working = NonNullable<AgentChats['working']>

/**
 * Everything a page shows about photos and projects. The lists of the library can have
 * thousands of photos, and bring in those that changed by themselves.
 */
const SHOWN = /^(agent-photo|ai-suggestions|asset-|imagehub-(?!assets)|looks$|project|trash$)/

const PATHS = {
  projects: '/',
  library: '/library',
  archive: '/archive',
  trash: '/trash',
  similar: '/similar',
  people: '/people',
}

/** The settings open over a dialog, or are led to a part. All else would close it. */
export const leavesDialog = ({ page, project_id, photo_id }: AgentPlace) =>
  Boolean(project_id || photo_id || (page && page !== 'settings'))

/** The dialog that has to be closed before the chat can lead to a page, so that nothing the user
 *  has entered there gets lost. */
export const useDialogInTheWay = () => useTopDialog()?.title

/** Leads the user to a page and highlights there what to press. */
export function useOpenPlace() {
  const navigate = useNavigate()
  const { setPreference } = useTheme()
  return useCallback(
    ({ page, section, project_id, photo_id, point_at, theme }: AgentPlace) => {
      if (theme) setPreference(theme)
      if (theme && !page && !project_id && !photo_id) return
      setAgentSettings(page === 'settings', section ?? undefined)
      if (project_id) {
        const workspace = { panel: 'photos', photoOpen: Boolean(photo_id) }
        const state = { workspace, photo: photo_id ?? undefined }
        void navigate(`/projects/${project_id}`, { state })
      } else if (photo_id) void navigate('/library', { state: { photo: photo_id } })
      else if (page && page !== 'settings') void navigate(PATHS[page])
      setPointAt(point_at.length ? point_at : null)
    },
    [navigate, setPreference]
  )
}

const putTurn = (client: QueryClient, chat: string, id: string, next: Partial<AgentTurn>) =>
  client.setQueryData<AgentTurns>(
    turnsOf(chat),
    (old) =>
      old && {
        ...old,
        turns: old.turns.map((turn) => (turn.id === id ? { ...turn, ...next } : turn)),
      }
  )
const setWorking = (client: QueryClient, working: Working | null) =>
  client.setQueryData<AgentChats>(CHATS, (old) => old && { ...old, working })

/** The chats, and the requests of the one that is shown. */
const useChat = (enabled: boolean) => {
  const client = useQueryClient()
  const shown = useAgentChat()
  const list = useQuery({ queryKey: CHATS, queryFn: getChats, staleTime: Infinity, enabled })
  const single = list.data?.single ?? false
  const chats = list.data?.chats
  const id = single ? ONLY : shown.id
  // A chat that this device remembers may be gone, or belong to another account.
  const known = single || shown.fresh || Boolean(chats?.some((chat) => chat.id === id))
  const begun = shown.fresh && Boolean(chats?.some((chat) => chat.id === id))
  useEffect(() => {
    // Its first request had arrived, although the answer to it got lost.
    if (begun) return chatHasBegun(id)
    // The chat and its button both look. The first one has decided already.
    if (!chats || known || agentChat().id !== id) return
    replaceAgentChat(list.data?.working?.chat_id ?? chats.find(({ archived }) => !archived)?.id)
  }, [chats, known, begun, id, list.data?.working])
  const query = useQuery({
    queryKey: turnsOf(id),
    queryFn: () => {
      if (single) return getTurns()
      const fresh = () => agentChat().id === id && agentChat().fresh
      // One that has just begun has nothing on the server, unless a request is on its way.
      if (fresh() && !hasUnsent(id)) return NO_TURNS
      return getTurns(id).catch((error: RequestError) => {
        if (error.status !== 404) throw error
        if (fresh()) return NO_TURNS
        // Another device has deleted it.
        void client.invalidateQueries({ queryKey: CHATS })
        throw error
      })
    },
    staleTime: Infinity,
    enabled: enabled && Boolean(list.data) && known,
  })
  const refreshPages = useCallback(() => {
    void client.invalidateQueries({ predicate: ({ queryKey }) => SHOWN.test(String(queryKey[0])) })
    expectChanges()
    agentChangedSomething()
  }, [client])
  const turns = query.data?.turns
  const here = turns?.find((turn) => turn.state === 'working')?.id
  // An earlier server does not say where it works, and it is news before the list is.
  const working: Working | null =
    list.data?.working ?? (here ? { chat_id: id, turn_id: here } : null)
  return {
    client,
    id,
    single,
    chats,
    turns,
    earlier: query.data?.earlier ?? 0,
    working,
    loadError: list.error ?? query.error,
    refreshPages,
  }
}

/** Follows the answer, also while the chat is closed or shows another chat. */
export function useFollowAgent(open: boolean) {
  const { client, working, refreshPages } = useChat(open)
  const openPlace = useOpenPlace()
  const { compact } = useCompactLayout()
  const latest = useRef({ openPlace, compact })
  useEffect(() => {
    latest.current = { openPlace, compact }
  }, [openPlace, compact])
  const chat = working?.chat_id
  const turn = working?.turn_id
  useEffect(() => {
    if (!chat || !turn) return
    let seen = 0
    setAgentNews('working')
    const onAnswer = (answer: AgentAnswer) => {
      putTurn(client, chat, turn, answer)
      if (answer.changes > seen) {
        seen = answer.changes
        refreshPages()
      }
      if (answer.state === 'working') return
      setWorking(client, null)
      setAgentNews(isAgentOpen() ? null : 'finished')
      // Whoever reads another chat meanwhile stays where they are.
      const watched = isAgentOpen() && (chat === ONLY || agentChat().id === chat)
      const place = answer.state === 'done' && watched && answer.open
      // Not before the end, so nobody loses the page they are on while it works. A phone has
      // too little room above the chat to follow the way, so the user decides when to go.
      if (!place || (latest.current.compact && isGuide(place))) return
      if (!topDialog() || !(leavesDialog(place) || topDialog()?.question))
        latest.current.openPlace(place)
    }
    const end = followTurn(turn, onAnswer, () => {
      void client.invalidateQueries({ queryKey: CHATS })
      void client.invalidateQueries({ queryKey: turnsOf(chat) })
    })
    return () => {
      end()
      const still =
        client.getQueryData<AgentChats>(CHATS)?.working ??
        client.getQueryData<AgentTurns>(turnsOf(chat))?.turns.some((t) => t.state === 'working')
      if (still) setAgentNews(null)
    }
  }, [client, refreshPages, chat, turn])
}

/** Something to look at, rather than what the answer was about. */
export const isGuide = ({ page, point_at }: AgentPlace) => Boolean(page || point_at.length)

export function useAgent() {
  const { client, id, single, chats, turns, earlier, working, loadError, refreshPages } =
    useChat(true)
  /** The list says at once what the server will say, so that nothing jumps. */
  const noteAsked = (turn: AgentTurn, request: Unsent) => {
    const chat = request.chat
    client.setQueryData<AgentChats>(CHATS, (old) => {
      if (!old || old.single) return old
      const now = new Date().toISOString()
      const known = old.chats.find((entry) => entry.id === chat)
      const first: AgentChat = known
        ? { ...known, updated_at: now }
        : {
            id: chat,
            title: request.text.replace(/\s+/g, ' ').slice(0, 60),
            project_id: request.context.project_id ?? null,
            project_title: null,
            archived: false,
            created_at: now,
            updated_at: now,
          }
      return {
        ...old,
        chats: [first, ...old.chats.filter((entry) => entry.id !== chat)],
        working: turn.state === 'working' ? { chat_id: chat, turn_id: turn.id } : old.working,
      }
    })
    chatHasBegun(chat)
    // For the title and the project as the server has them.
    if (!single) void client.invalidateQueries({ queryKey: CHATS })
  }

  const ask = useMutation({
    mutationFn: ({ id: request, chat, text, context: seen, pictures }: Unsent) =>
      askAgent(request, chat === ONLY ? null : chat, text, seen, pictures),
    // The user sees it at once, as in every chat, and learns there if it did not arrive.
    onMutate: (request) => putUnsent({ ...request, problem: null }),
    onSuccess: (turn, request) => {
      client.setQueryData<AgentTurns>(turnsOf(request.chat), (old) => ({
        earlier: old?.earlier ?? 0,
        turns: [...(old?.turns ?? []).filter((known) => known.id !== turn.id), turn],
      }))
      noteAsked(turn, request)
      dropUnsent((unsent) => unsent.id === request.id)
      // It had arrived before, and nobody followed what it did.
      if (turn.state !== 'working') refreshPages()
    },
    onError: (error, request) => {
      putUnsent({ ...request, problem: error.message })
      // Maybe only the answer got lost, and the server is at work.
      void client.invalidateQueries({ queryKey: CHATS })
      void client.invalidateQueries({ queryKey: turnsOf(request.chat) })
    },
  })
  const undo = useMutation({
    mutationFn: undoTurn,
    onSuccess: (turn) => {
      putTurn(client, id, turn.id, turn)
      refreshPages()
    },
  })
  const goOn = useMutation({
    mutationFn: continueTurn,
    onSuccess: (turn) => {
      putTurn(client, id, turn.id, turn)
      if (turn.state === 'working') setWorking(client, { chat_id: id, turn_id: turn.id })
    },
    // Another device may have done it already.
    onError: () => {
      void client.invalidateQueries({ queryKey: CHATS })
      void client.invalidateQueries({ queryKey: turnsOf(id) })
    },
  })
  const change = useMutation({
    mutationFn: ({ chat, ...next }: { chat: string } & Parameters<typeof changeChat>[1]) =>
      changeChat(chat, next),
    onSuccess: (changed) =>
      client.setQueryData<AgentChats>(
        CHATS,
        (old) =>
          old && {
            ...old,
            chats: old.chats.map((chat) => (chat.id === changed.id ? changed : chat)),
          }
      ),
    // Another device may have deleted it.
    onError: () => void client.invalidateQueries({ queryKey: CHATS }),
  })
  const remove = useMutation({
    mutationFn: deleteChat,
    onSuccess: (_, gone) => {
      const left = client.setQueryData<AgentChats>(
        CHATS,
        (old) => old && { ...old, chats: old.chats.filter((chat) => chat.id !== gone) }
      )
      client.removeQueries({ queryKey: turnsOf(gone) })
      dropUnsent((unsent) => unsent.chat === gone)
      // The next one in the list, or a new one.
      if (agentChat().id === gone) setAgentChat(left?.chats.find((chat) => !chat.archived)?.id)
    },
    onError: () => void client.invalidateQueries({ queryKey: CHATS }),
  })
  /** Only a server with one chat: a new chat deletes it there. */
  const forget = useMutation({
    mutationFn: forgetTurns,
    onSuccess: () => {
      client.setQueryData<AgentTurns>(turnsOf(ONLY), NO_TURNS)
      dropUnsent(({ problem }) => problem !== null)
    },
  })
  const unsent = useUnsent().filter(
    ({ id: request, chat }) => chat === id && !turns?.some((turn) => turn.id === request)
  )
  const sending = unsent.some(({ problem }) => problem === null)
  return {
    /** The chat that is shown. */
    chat: id,
    /** False for a server from before there were several. */
    several: !single,
    chats,
    turns,
    earlier,
    loadError,
    /** The request of this chat that is being worked on. */
    working: working?.chat_id === id ? working.turn_id : undefined,
    /** The chat in which the assistant works, if that is another one. */
    workingIn: working && working.chat_id !== id ? working.chat_id : undefined,
    ask: ask.mutate,
    unsent,
    sending,
    undo,
    goOn,
    change,
    remove,
    forget,
  }
}
