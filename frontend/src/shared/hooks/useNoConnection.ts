import { useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'
import { isNative } from '../native'

const subscribe = (listener: () => void) => onlineManager.subscribe(listener)

/**
 * Whether questions to the server wait for the network, see `queryClient.ts`. Never in the app for
 * phones, which answers them itself.
 */
export const useNoConnection = () =>
  useSyncExternalStore(subscribe, () => !isNative() && !onlineManager.isOnline())
