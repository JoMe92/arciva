import { useCallback, useState } from 'react'
import { needsKinds, rememberedSource, rememberSource, type SourceFilter } from '../sourceFilter'
import { useServerCan } from './useServerCan'

/** Without what the server does not know. The page must not name it then either. */
export function useKnownSource(source: SourceFilter) {
  const canSource = useServerCan('photo-source')
  const canKinds = useServerCan('photo-kinds')
  return canSource === false || (canKinds === false && needsKinds(source)) ? undefined : source
}

/** The choice about phone photos, which the library, the map and the like share. */
export function useSourceFilter() {
  const can = useServerCan('photo-source')
  const [source, setSource] = useState(rememberedSource)
  const choose = useCallback((next: SourceFilter) => {
    rememberSource(next)
    setSource(next)
  }, [])
  return { can: can === true, source: useKnownSource(source), choose }
}
