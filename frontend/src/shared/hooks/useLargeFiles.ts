import { useEffect, useRef, useState } from 'react'
import { sizeOfFile } from '../api/files'
import { mayCost, permission, type Permission } from '../mobileData'

/**
 * For films and music, which the browser loads by itself. With mobile data, they are `held` until
 * the user asks for them with `load`. Pass the addresses of all that belong together.
 */
export function useLargeFiles(urls: readonly string[]) {
  const key = urls.join('\n')
  const [shown, setShown] = useState(() => ({ key, held: urls.length > 0 && mayCost() }))
  const [asking, setAsking] = useState(false)
  if (shown.key !== key) setShown({ key, held: urls.length > 0 && mayCost() })
  const allowed = useRef<Permission | null>(null)
  useEffect(
    () => () => {
      allowed.current?.end()
      allowed.current = null
    },
    [key]
  )

  /** Resolves to whether they may be loaded now. */
  const load = async (): Promise<boolean> => {
    setAsking(true)
    try {
      const sizes = await Promise.all(urls.map(sizeOfFile))
      const bytes = sizes.reduce<number | null>(
        (sum, size) => (sum === null || size === null ? null : sum + size),
        0
      )
      const answer = await permission(bytes, urls)
      if (!answer) return false
      allowed.current?.end()
      allowed.current = answer
      setShown({ key, held: false })
      return true
    } catch (error) {
      console.error(error)
      return false
    } finally {
      setAsking(false)
    }
  }
  /** After an error. True if the reason is that Wi-Fi has ended meanwhile. */
  const holdAgain = () => {
    if (allowed.current?.reason || !mayCost()) return false
    setShown({ key, held: true })
    return true
  }
  return { held: shown.held, asking, load, holdAgain }
}
