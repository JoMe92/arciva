import { QueryClient } from '@tanstack/react-query'
import { isNative } from './native'

/**
 * In a browser, questions wait while the device has no network. The app for phones answers them
 * itself then, so there they always go out.
 */
export function createQueryClient() {
  const networkMode = isNative() ? 'always' : 'online'
  return new QueryClient({
    defaultOptions: { queries: { networkMode }, mutations: { networkMode } },
  })
}
