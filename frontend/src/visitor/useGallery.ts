import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../shared/i18n'
import { ask, Refused, type Comment, type Gallery, type Photo, type Shape } from './api'

const POLL_MS = 3000

/** The server does not know what was picked for a download only. */
const withPicks = (loaded: Gallery, now: Gallery | null): Gallery => {
  if (loaded.selection || !now) return loaded
  const picked = new Set(now.photos.filter(({ chosen }) => chosen).map(({ number }) => number))
  return {
    ...loaded,
    photos: loaded.photos.map((photo) => ({ ...photo, chosen: picked.has(photo.number) })),
  }
}

type Patch = Partial<Pick<Photo, 'chosen' | 'stars'>>
type Mark =
  { number: number; version: number; patch: Patch } | { numbers: number[]; chosen: boolean }

function applyMark(gallery: Gallery, mark: Mark): Gallery {
  const numbers = new Set('numbers' in mark ? mark.numbers : [mark.number])
  const patch = 'patch' in mark ? mark.patch : { chosen: mark.chosen }
  return {
    ...gallery,
    photos: gallery.photos.map((photo) =>
      numbers.has(photo.number) ? { ...photo, ...patch } : photo
    ),
  }
}

/** The gallery of a link, and everything a visitor can do with it. */
export function useGallery(token: string) {
  const [saved, setSaved] = useState<Gallery | null>(null)
  const [failure, setFailure] = useState<Refused | null>(null)
  const [pending, setPending] = useState<Mark[]>([])
  const [saveError, setSaveError] = useState<Refused | null>(null)
  // A refusal rolls back only that request. A lost reply leaves the result unknown until retry.
  const refused = saveError && saveError.status >= 400 && saveError.status < 500
  const visible = refused ? pending.slice(1) : pending
  const gallery = saved && visible.reduce(applyMark, saved)
  const unsaved = pending.length > 0
  /** What waits for the name of the visitor. */
  const waiting = useRef<((named: boolean) => void) | null>(null)
  const [asksName, setAsksName] = useState(false)

  const load = useCallback(
    () =>
      ask<Gallery>(token).then(
        (loaded) => {
          setSaved((now) => withPicks(loaded, now))
          setFailure(null)
        },
        (reason: Refused) => setFailure(reason)
      ),
    [token]
  )
  useEffect(() => {
    void load()
  }, [load])

  /** Grows with each change, so that an answer from before it is not shown. */
  const changes = useRef(0)
  const waits = gallery?.complete === false && !unsaved && !asksName
  useEffect(() => {
    if (!waits) return
    let loading = false
    const timer = window.setInterval(() => {
      if (loading) return
      loading = true
      const before = changes.current
      // If this fails, the next one tries again.
      ask<Gallery>(token)
        .then(
          (loaded) => changes.current === before && setSaved((now) => withPicks(loaded, now)),
          () => undefined
        )
        .finally(() => {
          loading = false
        })
    }, POLL_MS)
    return () => {
      window.clearInterval(timer)
      changes.current++
    }
  }, [token, waits])

  const introduced = !!gallery?.me?.name
  /** False if the visitor did not want to say a name. */
  const named = () =>
    introduced
      ? Promise.resolve(true)
      : new Promise<boolean>((resolve) => {
          waiting.current = resolve
          setAsksName(true)
        })
  const answerName = async (name: string | null) => {
    if (name !== null) {
      await ask(token, '/me', 'PUT', { name })
      // A choice without a name now belongs to this visitor, or to one who was faster.
      if (gallery?.me) await load()
      else setSaved((now) => now && { ...now, me: { name, sent: false } })
    }
    setAsksName(false)
    waiting.current?.(name !== null)
    waiting.current = null
  }

  /** What is only for a download stays in this window. */
  const pick = (numbers: number[], chosen: boolean) =>
    setSaved((now) => now && applyMark(now, { numbers, chosen }))

  // Both PUTs write the selection. Only one may be on its way, including during a retry.
  const next = saveError ? undefined : pending[0]
  // The single-photo endpoint replaces both fields. Fill in the other from the last confirmation.
  const single = next && 'number' in next ? next : null
  const photo = single && saved?.photos.find((item) => item.number === single.number)
  const chosen = !!saved?.selection && (single?.patch.chosen ?? photo?.chosen)
  const stars = single?.patch.stars ?? photo?.stars
  useEffect(() => {
    if (!next) return
    const request =
      'number' in next
        ? ask(token, `/marks/${next.number}`, 'PUT', { chosen, stars, version: next.version })
        : ask(token, '/marks', 'PUT', next)
    request.then(
      () => {
        setSaved((now) => now && applyMark(now, next))
        setPending((queue) => queue.slice(1))
      },
      (reason: Refused) => setSaveError(reason)
    )
  }, [token, next, chosen, stars])

  const save = (change: Mark) => {
    changes.current++
    setPending((queue) => [...queue, change])
  }
  const mark = async (photo: Photo, patch: Patch) => {
    if (!gallery?.selection && patch.chosen !== undefined) return pick([photo.number], patch.chosen)
    if (!introduced && !(await named())) return
    // Keep the version that was on screen, even after a name prompt or a retry.
    save({ number: photo.number, version: photo.version, patch })
  }

  /** Many photos in one request. Resolves to those that changed. */
  const choose = async (numbers: number[], chosen: boolean): Promise<number[]> => {
    if (gallery?.selection && !introduced && !(await named())) return []
    const requested = new Set(numbers)
    const changing = (gallery?.photos ?? [])
      .filter((photo) => requested.has(photo.number) && photo.chosen !== chosen)
      .map(({ number }) => number)
    if (!changing.length) return []
    if (gallery?.selection) save({ numbers: changing, chosen })
    else pick(changing, chosen)
    return changing
  }

  /** True if the comment has arrived. */
  const comment = async (photo: Photo | null, text: string, shape: Shape | null) => {
    if (!(await named())) return false
    const added = await ask<Comment>(token, '/comments', 'POST', {
      number: photo?.number ?? null,
      version: photo?.version,
      text,
      shape,
    })
    changes.current++
    setSaved((now) => now && { ...now, comments: [...now.comments, added] })
    return true
  }
  const takeBack = async (comment: Comment) => {
    await ask(token, `/comments/${comment.id}`, 'DELETE')
    changes.current++
    setSaved(
      (now) => now && { ...now, comments: now.comments.filter(({ id }) => id !== comment.id) }
    )
  }
  const send = async (message: string) => {
    if (unsaved) throw new Error(t('Wait for your changes to be saved before sending.'))
    await ask(token, '/send', 'POST', { message })
    changes.current++
    setSaved(
      (now) =>
        now && {
          ...now,
          me: now.me && { ...now.me, sent: true, sent_at: new Date().toISOString() },
        }
    )
  }

  return {
    token,
    gallery,
    failure,
    unsaved,
    saveError,
    retry: () => setSaveError(null),
    asksName,
    load,
    named,
    answerName,
    mark,
    choose,
    comment,
    takeBack,
    send,
  }
}

export type Visit = ReturnType<typeof useGallery>
