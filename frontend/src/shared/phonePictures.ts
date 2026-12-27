import { useCallback, useSyncExternalStore } from 'react'
import { loadFile } from './api/files'

/** Pictures that the app makes from the photos of the phone, see `LibraryPictures`. */
const idOf = (src: string | null | undefined) =>
  src?.match(/\/_phone\/library\/([^/?]+)/)?.[1] ?? null

/** Photos that the phone cannot read. An ID stands for one content, so this never changes. */
const unreadable = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/**
 * After an error of an `<img>`, which does not say why. A photo that is only out of reach, for
 * example after a card was taken out, is not damaged.
 */
export async function pictureFailed(src: string): Promise<void> {
  const id = idOf(src)
  if (!id || unreadable.has(id)) return
  const answer = await loadFile(src).catch(() => null)
  if (answer?.status !== 415) return
  unreadable.add(id)
  listeners.forEach((listener) => listener())
}

/** Whether the phone has tried to read this photo in vain. False for pictures of a server. */
export function useUnreadable(src: string | null | undefined): boolean {
  const id = idOf(src)
  const read = useCallback(() => id !== null && unreadable.has(id), [id])
  return useSyncExternalStore(subscribe, read)
}
