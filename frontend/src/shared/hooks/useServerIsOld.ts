import { useEffect, useSyncExternalStore } from 'react'
import { requireBase } from '../api/base'
import { askKeepsNewEdits, isServerOld, subscribeOldServer } from '../api/oldServer'
import { send } from '../api/send'

/**
 * Whether the server is older than this app, and would lose a part of what some tools save. False
 * until it has said so. Then it changes as soon as the server was updated and is asked again.
 */
export function useServerIsOld(): boolean {
  useEffect(() => {
    // On a phone without a server, its library answers.
    askKeepsNewEdits(() =>
      send(requireBase('/v1/features'), { credentials: 'include', cache: 'no-store' })
    ).catch(() => undefined)
  }, [])
  return useSyncExternalStore(subscribeOldServer, isServerOld)
}
