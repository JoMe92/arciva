import { useCallback, useEffect, useRef, useState } from 'react'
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

/** The gallery of a link, and everything a visitor can do with it. */
export function useGallery(token: string) {
  const [gallery, setGallery] = useState<Gallery | null>(null)
  const [failure, setFailure] = useState<Refused | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** What waits for the name of the visitor. */
  const waiting = useRef<((named: boolean) => void) | null>(null)
  const [asksName, setAsksName] = useState(false)

  const load = useCallback(
    () =>
      ask<Gallery>(token).then(
        (loaded) => {
          setGallery((now) => withPicks(loaded, now))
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
  const lastWrite = useRef<Promise<void> | null>(null)
  const [saving, setSaving] = useState(false)
  // Two quick taps must reach the server in order, before a selection can be sent.
  const saveMarks = async (path: string, value: unknown) => {
    const write = () => ask(token, path, 'PUT', value)
    const previous = lastWrite.current
    const pending = previous ? previous.then(write, write) : write()
    lastWrite.current = pending
    setSaving(true)
    try {
      await pending
    } finally {
      if (lastWrite.current === pending) {
        lastWrite.current = null
        setSaving(false)
      }
    }
  }

  const waits = gallery?.complete === false
  useEffect(() => {
    if (!waits) return
    const timer = window.setInterval(() => {
      if (lastWrite.current) return
      const before = changes.current
      // If this fails, the next one tries again.
      ask<Gallery>(token).then(
        (loaded) => changes.current === before && setGallery((now) => withPicks(loaded, now)),
        () => undefined
      )
    }, POLL_MS)
    return () => window.clearInterval(timer)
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
      else setGallery((now) => now && { ...now, me: { name, sent: false } })
    }
    setAsksName(false)
    waiting.current?.(name !== null)
    waiting.current = null
  }

  /** What is only for a download stays in this window. */
  const pick = (numbers: ReadonlySet<number>, chosen: boolean) =>
    setGallery(
      (now) =>
        now && {
          ...now,
          photos: now.photos.map((photo) =>
            numbers.has(photo.number) ? { ...photo, chosen } : photo
          ),
        }
    )

  /** Shows it at once, and takes it back if the host does not accept it. */
  const mark = async (photo: Photo, patch: Partial<Pick<Photo, 'chosen' | 'stars'>>) => {
    if (!gallery?.selection && patch.chosen !== undefined)
      return pick(new Set([photo.number]), patch.chosen)
    if (!(await named())) return
    const next = { ...photo, ...patch }
    const put = (value: Photo, undo = false) =>
      setGallery(
        (now) =>
          now && {
            ...now,
            photos: now.photos.map((other) =>
              other.number === photo.number && (!undo || other === next) ? value : other
            ),
          }
      )
    setNotice(null)
    changes.current++
    put(next)
    try {
      await saveMarks(`/marks/${photo.number}`, {
        version: photo.version,
        chosen: !!gallery?.selection && next.chosen,
        stars: next.stars,
      })
    } catch (reason) {
      put(photo, true)
      setNotice((reason as Error).message)
    } finally {
      changes.current++
    }
  }

  /** Many photos in one request. Resolves to those that changed. */
  const choose = async (numbers: number[], chosen: boolean): Promise<number[]> => {
    if (gallery?.selection && !(await named())) return []
    const requested = new Set(numbers)
    const changing = (gallery?.photos ?? [])
      .filter((photo) => requested.has(photo.number) && photo.chosen !== chosen)
      .map(({ number }) => number)
    if (!changing.length) return []
    const affected = new Set(changing)
    if (!gallery?.selection) {
      pick(affected, chosen)
      return changing
    }
    setNotice(null)
    changes.current++
    pick(affected, chosen)
    try {
      await saveMarks('/marks', { numbers: changing, chosen })
      return changing
    } catch (reason) {
      pick(affected, !chosen)
      setNotice((reason as Error).message)
      return []
    } finally {
      changes.current++
    }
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
    setGallery((now) => now && { ...now, comments: [...now.comments, added] })
    return true
  }
  const takeBack = async (comment: Comment) => {
    await ask(token, `/comments/${comment.id}`, 'DELETE')
    changes.current++
    setGallery(
      (now) => now && { ...now, comments: now.comments.filter(({ id }) => id !== comment.id) }
    )
  }
  const send = async (message: string) => {
    await ask(token, '/send', 'POST', { message })
    changes.current++
    setGallery(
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
    notice,
    saving,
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
