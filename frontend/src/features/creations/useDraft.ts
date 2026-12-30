import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  fetchCreation,
  saveCreation,
  type Creation,
  type CreationAsset,
  type CreationDocument,
} from '../../shared/api/creations'
import type { RequestError } from '../../shared/api/request'
import { NO_CONNECTION } from '../../shared/api/send'
import { useNoConnection } from '../../shared/hooks/useNoConnection'
import { sameContent } from './document'
import { t } from '../../shared/i18n'

type Content = { title: string; document: CreationDocument }
type State = {
  now: Content
  past: Content[]
  future: Content[]
  /** Changes with the same name are one step for undo. */
  step: string | null
}
type Action =
  { type: 'change'; content: Content; step: string | null } | { type: 'undo' } | { type: 'redo' }

const MAX_STEPS = 100
const SAVE_AFTER_MS = 1000

export function reduce(state: State, action: Action): State {
  const { now, past, future } = state
  if (action.type === 'undo') {
    const before = past.at(-1)
    if (!before) return state
    return { now: before, past: past.slice(0, -1), future: [now, ...future], step: null }
  }
  if (action.type === 'redo') {
    if (!future.length) return state
    return { now: future[0], past: [...past, now], future: future.slice(1), step: null }
  }
  const same = action.step !== null && action.step === state.step
  return {
    now: action.content,
    past: same ? past : [...past, now].slice(-MAX_STEPS),
    future: [],
    step: action.step,
  }
}

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'failed'

/** The content of an open draft, with undo. It saves itself. */
export function useDraft(creation: Creation) {
  const { id } = creation
  const [state, dispatch] = useReducer(reduce, {
    now: { title: creation.title, document: creation.document },
    past: [],
    future: [],
    step: null,
  })
  const [photos, setPhotos] = useState<CreationAsset[]>(creation.photos)
  const [missing, setMissing] = useState<string[]>(creation.missing)
  const [saved, setSaved] = useState(state.now)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [failure, setFailure] = useState<{ content: Content; message: string } | null>(null)
  const offline = useNoConnection()
  const problem = offline ? NO_CONNECTION : failure?.content === state.now ? failure.message : null
  // Only the request waits. Undo can return to the confirmed version during that time.
  const idle = state.now === saved ? 'saved' : problem !== null ? 'failed' : 'unsaved'
  const saveState: SaveState = conflict ? 'conflict' : saving ? 'saving' : idle

  const latest = useRef(state.now)
  const revision = useRef(creation.revision)
  const running = useRef<Promise<boolean> | null>(null)

  /** Whether everything is on the server afterwards. */
  const save = useCallback((): Promise<boolean> => {
    if (running.current) return running.current
    if (conflict) return Promise.resolve(false)
    if (latest.current === saved) return Promise.resolve(true)
    const work = async () => {
      setSaving(true)
      setFailure(null)
      let confirmed = saved
      while (latest.current !== confirmed) {
        // A title that is empty while it is written must not stop the rest.
        const content = latest.current
        const sent = { ...content, title: content.title.trim() || t('Untitled') }
        try {
          let answer: Creation
          try {
            answer = await saveCreation(id, { ...sent, revision: revision.current })
          } catch (error) {
            if ((error as RequestError).status !== 409) throw error
            // Perhaps it was this device, and only the answer got lost.
            answer = await fetchCreation(id)
            if (answer.title !== sent.title || !sameContent(answer.document, sent.document)) {
              setConflict(true)
              return false
            }
          }
          revision.current = answer.revision
          confirmed = content
          setSaved(content)
          setPhotos(answer.photos)
          setMissing(answer.missing)
        } catch (error) {
          setFailure({
            content: latest.current,
            message: error instanceof Error ? error.message : t('Please try again.'),
          })
          return false
        }
      }
      return true
    }
    running.current = work().finally(() => {
      running.current = null
      setSaving(false)
    })
    return running.current
  }, [id, saved, conflict])

  useEffect(() => {
    latest.current = state.now
    if (saveState !== 'unsaved') return
    const timer = setTimeout(() => void save(), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [state.now, saveState, save])

  useEffect(() => {
    if (saveState === 'saved') return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    const hidden = () => {
      if (document.visibilityState === 'hidden' && saveState === 'unsaved') void save()
    }
    const online = () => void save()
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('online', online)
    }
  }, [saveState, save])

  const change = useCallback((content: Partial<Content>, step: string | null = null) => {
    const next = { ...latest.current, ...content }
    // Several changes can come before the next picture.
    latest.current = next
    dispatch({ type: 'change', content: next, step })
  }, [])

  /** Photos that were just added, until the server tells more about them. */
  const addPhotos = useCallback(
    (added: CreationAsset[]) =>
      setPhotos((before) => [
        ...before,
        ...added.filter(({ id }) => !before.some((photo) => photo.id === id)),
      ]),
    []
  )

  return {
    ...state.now,
    photos,
    missing,
    change,
    addPhotos,
    save,
    saveState,
    problem,
    undo: state.past.length ? () => dispatch({ type: 'undo' }) : undefined,
    redo: state.future.length ? () => dispatch({ type: 'redo' }) : undefined,
  }
}
