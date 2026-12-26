import { useCallback, useEffect, useRef, useState } from 'react'
import { ask, Refused, type Comment, type Gallery, type Photo, type Shape } from './api'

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
          setGallery(loaded)
          setFailure(null)
        },
        (reason: Refused) => setFailure(reason)
      ),
    [token]
  )
  useEffect(() => {
    void load()
  }, [load])

  const introduced = !!gallery?.me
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
      setGallery((now) => now && { ...now, me: { name, sent: false } })
    }
    setAsksName(false)
    waiting.current?.(name !== null)
    waiting.current = null
  }

  /** Shows it at once, and takes it back if the host does not accept it. */
  const mark = async (photo: Photo, patch: Partial<Pick<Photo, 'chosen' | 'stars'>>) => {
    if (!(await named())) return
    const next = { ...photo, ...patch }
    const put = (value: Photo) =>
      setGallery(
        (now) =>
          now && {
            ...now,
            photos: now.photos.map((other) => (other.number === photo.number ? value : other)),
          }
      )
    setNotice(null)
    put(next)
    try {
      await ask(token, `/marks/${photo.number}`, 'PUT', {
        chosen: next.chosen,
        stars: next.stars,
      })
    } catch (reason) {
      put(photo)
      setNotice((reason as Error).message)
    }
  }

  /** True if the comment has arrived. */
  const comment = async (number: number | null, text: string, shape: Shape | null) => {
    if (!(await named())) return false
    const added = await ask<Comment>(token, '/comments', 'POST', { number, text, shape })
    setGallery((now) => now && { ...now, comments: [...now.comments, added] })
    return true
  }
  const takeBack = async (comment: Comment) => {
    await ask(token, `/comments/${comment.id}`, 'DELETE')
    setGallery(
      (now) => now && { ...now, comments: now.comments.filter(({ id }) => id !== comment.id) }
    )
  }
  const send = async (message: string) => {
    await ask(token, '/send', 'POST', { message })
    setGallery((now) => now && { ...now, me: now.me && { ...now.me, sent: true } })
  }

  return {
    token,
    gallery,
    failure,
    notice,
    asksName,
    load,
    named,
    answerName,
    mark,
    comment,
    takeBack,
    send,
  }
}

export type Visit = ReturnType<typeof useGallery>
