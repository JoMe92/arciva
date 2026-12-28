import { useCallback, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  askAgent,
  continueTurn,
  followTurn,
  forgetTurns,
  getTurns,
  undoTurn,
  type AgentAnswer,
  type AgentPlace,
  type AgentTurn,
} from '../../shared/api/agent'
import { expectChanges } from '../../shared/hooks/useChanges'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { topDialog, useTopDialog } from '../../shared/openDialogs'
import { useTheme } from '../../shared/theme'
import { isAgentFull } from './agentSize'
import {
  agentChangedSomething,
  isAgentOpen,
  setAgentNews,
  dropUnsent,
  putUnsent,
  setAgentSettings,
  setPointAt,
  useUnsent,
  type Unsent,
} from './agentStore'

const KEY = ['agent-turns']
type Chat = { turns: AgentTurn[] }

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

const useChat = (enabled: boolean) => {
  const client = useQueryClient()
  const query = useQuery({ queryKey: KEY, queryFn: getTurns, staleTime: Infinity, enabled })
  const put = useCallback(
    (id: string, next: Partial<AgentTurn>) =>
      client.setQueryData<Chat>(
        KEY,
        (old) =>
          old && { turns: old.turns.map((turn) => (turn.id === id ? { ...turn, ...next } : turn)) }
      ),
    [client]
  )
  const refreshPages = useCallback(() => {
    void client.invalidateQueries({ predicate: ({ queryKey }) => SHOWN.test(String(queryKey[0])) })
    expectChanges()
    agentChangedSomething()
  }, [client])
  const turns = query.data?.turns
  const working = turns?.find((turn) => turn.state === 'working')?.id
  return { client, turns, working, loadError: query.error, put, refreshPages }
}

/** Follows the answer, also while the chat is closed. */
export function useFollowAgent(open: boolean) {
  const { client, working, put, refreshPages } = useChat(open)
  const openPlace = useOpenPlace()
  const { compact } = useCompactLayout()
  const latest = useRef({ openPlace, compact })
  useEffect(() => {
    latest.current = { openPlace, compact }
  }, [openPlace, compact])
  useEffect(() => {
    if (!working) return
    let seen = 0
    setAgentNews('working')
    const onAnswer = (answer: AgentAnswer) => {
      put(working, answer)
      if (answer.changes > seen) {
        seen = answer.changes
        refreshPages()
      }
      if (answer.state === 'working') return
      setAgentNews(isAgentOpen() ? null : 'finished')
      const place = answer.state === 'done' && isAgentOpen() && answer.open
      // Not before the end, so nobody loses the page they are on while it works. On a phone
      // and in full screen the chat covers what is highlighted, so the user decides when to go.
      const covered = latest.current.compact || isAgentFull()
      if (!place || (covered && isGuide(place))) return
      if (!topDialog() || !(leavesDialog(place) || topDialog()?.question))
        latest.current.openPlace(place)
    }
    const end = followTurn(
      working,
      onAnswer,
      () => void client.invalidateQueries({ queryKey: KEY })
    )
    return () => {
      end()
      if (!client.getQueryData<Chat>(KEY)?.turns.some(({ state }) => state === 'working')) return
      setAgentNews(null)
    }
  }, [client, put, refreshPages, working])
}

/** Something to look at, rather than what the answer was about. */
export const isGuide = ({ page, point_at }: AgentPlace) => Boolean(page || point_at.length)

export function useAgent() {
  const { client, turns, working, loadError, put, refreshPages } = useChat(true)

  const ask = useMutation({
    mutationFn: ({ id, text, context, pictures }: Unsent) => askAgent(id, text, context, pictures),
    // The user sees it at once, as in every chat, and learns there if it did not arrive.
    onMutate: (request) => putUnsent({ ...request, problem: null }),
    onSuccess: (turn, request) => {
      client.setQueryData<Chat>(KEY, (old) => ({
        turns: [...(old?.turns ?? []).filter(({ id }) => id !== turn.id), turn],
      }))
      dropUnsent(({ id }) => id === request.id)
      // It had arrived before, and nobody followed what it did.
      if (turn.state !== 'working') refreshPages()
    },
    onError: (error, request) => {
      putUnsent({ ...request, problem: error.message })
      // Maybe only the answer got lost, and the server is at work.
      void client.invalidateQueries({ queryKey: KEY })
    },
  })
  const undo = useMutation({
    mutationFn: undoTurn,
    onSuccess: (turn) => {
      put(turn.id, turn)
      refreshPages()
    },
  })
  const goOn = useMutation({
    mutationFn: continueTurn,
    onSuccess: (turn) => put(turn.id, turn),
    // Another device may have done it already.
    onError: () => void client.invalidateQueries({ queryKey: KEY }),
  })
  const forget = useMutation({
    mutationFn: forgetTurns,
    onSuccess: () => {
      client.setQueryData<Chat>(KEY, { turns: [] })
      dropUnsent(({ problem }) => problem !== null)
    },
  })
  const unsent = useUnsent().filter(({ id }) => !turns?.some((turn) => turn.id === id))
  const sending = unsent.some(({ problem }) => problem === null)
  return { turns, loadError, working, ask: ask.mutate, unsent, sending, undo, goOn, forget }
}
