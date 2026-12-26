import { useCallback, useState } from 'react'
import { rememberedSource, rememberSource, type SourceFilter } from '../sourceFilter'
import { useServerCan } from './useServerCan'

/** The choice about phone photos, which the library, the map and the like share. */
export function useSourceFilter() {
  const can = useServerCan('photo-source')
  const [source, setSource] = useState(rememberedSource)
  const choose = useCallback((next: SourceFilter) => {
    rememberSource(next)
    setSource(next)
  }, [])
  return { can: can === true, source: can === false ? undefined : source, choose }
}
