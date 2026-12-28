import { useCallback, useEffect, useRef, useState } from 'react'
import { addPicture, pictureUrl } from '../../shared/api/agent'
import { t } from '../../shared/i18n'

export const MAX_PICTURES = 4

export type Picture = {
  key: number
  /** Shows it before it has arrived. */
  preview: string
  /** Missing until it has arrived. */
  id?: string
}

/**
 * Example pictures for the next request. They are sent as soon as they are chosen, for the
 * chat they are meant for, which keeps them.
 */
export function usePictures(chat: string | null = null) {
  const [pictures, setPictures] = useState<Picture[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const nextKey = useRef(0)
  const previews = useRef(new Set<string>())

  useEffect(() => {
    const urls = previews.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const drop = useCallback(
    (key: number) => setPictures((old) => old.filter((picture) => picture.key !== key)),
    []
  )

  const add = (files: Iterable<File>) => {
    const wanted = [...files].filter(
      ({ type, name }) => type.startsWith('image/') || /\.(hei[cf]|avif)$/i.test(name)
    )
    const chosen = wanted.slice(0, MAX_PICTURES - pictures.length)
    setProblem(
      chosen.length < wanted.length
        ? t('Up to {MAX_PICTURES} pictures fit into a request.', { MAX_PICTURES })
        : null
    )
    for (const file of chosen) {
      const key = nextKey.current++
      const preview = URL.createObjectURL(file)
      previews.current.add(preview)
      setPictures((old) => [...old, { key, preview }])
      addPicture(file, chat).then(
        ({ id }) =>
          setPictures((old) => old.map((entry) => (entry.key === key ? { ...entry, id } : entry))),
        (error: Error) => {
          drop(key)
          setProblem(error.message)
        }
      )
    }
  }

  const clear = useCallback(() => setPictures([]), [])
  /** Those of a request that comes back to be changed. */
  const restore = (ids: string[]) =>
    setPictures(ids.map((id) => ({ key: nextKey.current++, preview: pictureUrl(id), id })))
  return { pictures, problem, add, drop, clear, restore }
}
