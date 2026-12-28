import { lazy, useEffect, useState, type ComponentType } from 'react'
import { serverAnswers, untilServerAnswers } from '../shared/api/server'

/**
 * A page or a dialog whose code is loaded when it is needed. If the server cannot be reached then,
 * `Waiting` stands in its place, and the real one follows by itself.
 */
export function lazyFile<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  Waiting: ComponentType<Props>
) {
  function Later(props: Props) {
    const [file, setFile] = useState<{ default: ComponentType<Props> } | null>(null)
    const [error, setError] = useState<{ reason: unknown } | null>(null)
    useEffect(() => {
      const control = new AbortController()
      const { signal } = control
      untilServerAnswers(signal)
        .then(() => (signal.aborted ? null : load()))
        .then((loaded) => {
          if (!signal.aborted) setFile(loaded)
        })
        .catch((reason: unknown) => {
          if (!signal.aborted) setError({ reason })
        })
      return () => control.abort()
    }, [])
    if (error) throw error.reason
    return file ? <file.default {...props} /> : <Waiting {...props} />
  }
  return lazy<ComponentType<Props>>(() =>
    load().catch(async (reason: unknown) => {
      if (await serverAnswers()) throw reason
      return { default: Later }
    })
  )
}
