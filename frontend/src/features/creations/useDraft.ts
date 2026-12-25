import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  fetchCreation,
  saveCreation,
  type Creation,
  type CreationAsset,
  type CreationDocument,
} from '../../shared/api/creations'
import type { RequestError } from '../../shared/api/request'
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

export type SaveState = 'saved' | 'saving' | 'conflict' | 'failed'

/** Drafts that are still being saved after their page was left. */
const leaving = new Map<string, Promise<unknown>>()

/** Opens a draft, after what this device has changed in it before. */
export async function openDraft(id: string): Promise<Creation> {
  await leaving.get(id)
  return fetchCreation(id)
}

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
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [problem, setProblem] = useState<string | null>(null)

  const latest = useRef(state.now)
  const saved = useRef(state.now)
  const revision = useRef(creation.revision)
  const running = useRef<Promise<boolean> | null>(null)
  const conflict = useRef(false)

  /** Whether everything is on the server afterwards. */
  const save = useCallback((): Promise<boolean> => {
    if (running.current) return running.current
    const work = async () => {
      while (latest.current !== saved.current) {
        if (conflict.current) return false
        // A title that is empty while it is written must not stop the rest.
        const content = latest.current
        const sent = { ...content, title: content.title.trim() || t('Untitled') }
        setSaveState('saving')
        try {
          let answer: Creation
          try {
            answer = await saveCreation(id, { ...sent, revision: revision.current })
          } catch (error) {
            if ((error as RequestError).status !== 409) throw error
            // Perhaps it was this device, and only the answer got lost.
            answer = await fetchCreation(id)
            if (answer.title !== sent.title || !sameContent(answer.document, sent.document)) {
              conflict.current = true
              setSaveState('conflict')
              return false
            }
          }
          revision.current = answer.revision
          saved.current = content
          setPhotos(answer.photos)
          setMissing(answer.missing)
        } catch (error) {
          setProblem(error instanceof Error ? error.message : t('Please try again.'))
          setSaveState('failed')
          return false
        }
      }
      setSaveState('saved')
      return true
    }
    running.current = work().finally(() => {
      running.current = null
    })
    return running.current
  }, [id])

  useEffect(() => {
    latest.current = state.now
    if (state.now === saved.current) return
    const timer = setTimeout(() => void save(), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [state.now, save])

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') void save()
    }
    const online = () => void save()
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('online', online)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('online', online)
      const last = save()
      leaving.set(id, last)
      void last.finally(() => {
        if (leaving.get(id) === last) leaving.delete(id)
      })
    }
  }, [id, save])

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
